// Account quota lookup. CLI authentication stays with Kiro. Never return credentials.
import { readFile } from "node:fs/promises";
import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const execFileAsync = promisify(execFile);
const ENDPOINTS = {
  Codex: "https://chatgpt.com/backend-api/wham/usage",
  Claude: "https://api.anthropic.com/api/oauth/usage",
  Kiro: "https://codewhisperer.us-east-1.amazonaws.com/",
};
const KIRO_ENDPOINTS = {
  "us-east-1": ENDPOINTS.Kiro,
  "eu-central-1": "https://q.eu-central-1.amazonaws.com/",
};

class UsageError extends Error {
  constructor(message, retryAfterMs = 0) {
    super(message);
    this.retryAfterMs = retryAfterMs;
  }
}

function number(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function iso(value) {
  if (typeof value !== "string" && number(value) === null) return null;
  const date = new Date(typeof value === "number" ? value * 1000 : value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function durationLabel(value, fallback) {
  const seconds = number(value?.limit_window_seconds);
  if (!seconds) return fallback;
  if (seconds === 18000) return "Session · 5 hours";
  if (seconds === 604800) return "Weekly · 7 days";
  return seconds % 86400 === 0 ? `${seconds / 86400} days` : `${seconds / 3600} hours`;
}

function codexWindows(data, now) {
  const windows = [];
  function add(label, value, scope) {
    const usedPercent = number(value?.used_percent);
    if (usedPercent === null) return;
    const delay = number(value.reset_after_seconds);
    const resetsAt = iso(value.reset_at) ?? (delay === null ? null : iso(now / 1000 + delay));
    windows.push({ label, scope, usedPercent, resetsAt });
  }
  function addLimits(limits, prefix = "") {
    const scope = prefix ? "additional" : "main";
    add(prefix + durationLabel(limits?.primary_window, "Primary"), limits?.primary_window, scope);
    add(prefix + durationLabel(limits?.secondary_window, "Secondary"), limits?.secondary_window, scope);
  }
  addLimits(data?.rate_limit);
  for (const extra of Array.isArray(data?.additional_rate_limits) ? data.additional_rate_limits : []) {
    const label = String(extra?.limit_name ?? extra?.metered_feature ?? "Additional").slice(0, 80);
    addLimits(extra?.rate_limit, `${label} · `);
  }
  add("Individual spend limit", data?.spend_control?.individual_limit, "additional");
  return windows;
}

function claudeWindows(data) {
  const limits = Array.isArray(data?.limits) ? data.limits : [];
  const windows = [];
  function add(label, scope, limit, legacy) {
    const usedPercent = number(limit?.percent) ?? number(legacy?.utilization);
    if (usedPercent === null) return;
    const resetsAt = iso(limit?.resets_at) ?? iso(legacy?.resets_at);
    windows.push({ label, scope, usedPercent, resetsAt });
  }
  const session = limits.find(limit => limit?.kind === "session" && limit?.scope == null);
  const weekly = limits.find(limit => limit?.kind === "weekly_all" && limit?.scope == null);
  // Only session inactivity removes a retained zero counter. Weekly limits can
  // report is_active=false alongside a valid percentage and reset date.
  if (session?.is_active !== false) add("Session · 5 hours", "main", session, data?.five_hour);
  add("Weekly · 7 days", "main", weekly, data?.seven_day);

  const seen = new Set();
  for (const limit of limits) {
    if (limit?.group !== "weekly" || limit.kind !== "weekly_scoped" || number(limit.percent) === null) continue;
    const model = limit.scope?.model;
    if (typeof model?.display_name !== "string") continue;
    const name = model.display_name.trim().replace(/\s+/g, " ").slice(0, 60);
    const id = (typeof model.id === "string" && model.id.trim()) || name;
    if (!name || seen.has(id)) continue;
    if (/^all[ _-]models$/i.test(name) || /(?:^|[ _-])all[ _-]models$/i.test(id)) continue;
    seen.add(id);
    add(`${name} · 7 days`, "additional", limit);
  }
  for (const [name, legacy] of [
    ["Sonnet", data?.seven_day_sonnet],
    ["Opus", data?.seven_day_opus],
    ["OAuth apps", data?.seven_day_oauth_apps],
  ]) {
    const label = `${name} · 7 days`;
    if (!windows.some(w => w.label === label)) add(label, "additional", null, legacy);
  }
  return windows;
}

export function parseUsage(provider, data, now = Date.now()) {
  if (provider === "Kiro") return parseKiroUsage(data);
  const windows = provider === "Codex" ? codexWindows(data, now) : claudeWindows(data);
  if (!windows.length) throw new UsageError("The API returned no supported usage windows.");
  // Whitelist fields; no raw response, account identifier or token is retained.
  const plan = provider === "Codex" && typeof data?.plan_type === "string"
    ? data.plan_type.replace(/_/g, " ").slice(0, 80) : null;
  return { provider, status: "ok", windows, ...(plan ? { plan } : {}) };
}

function kiroDate(value) {
  // CLI billing dates are calendar days in UTC. The direct API sends seconds.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return iso(value);
  const seconds = number(value);
  return seconds >= 1000000000 && seconds <= 4102444800 ? iso(seconds) : null;
}

async function kiroCliUsage(io) {
  // A custom database may belong to a different account than the default CLI.
  if (io.env.KIRO_DATA_DIR || !io.env.PATH) return null;
  const dirs = io.env.PATH.split(path.delimiter).filter(dir => path.isAbsolute(dir));
  dirs.push(path.join(io.home, ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin");
  const signal = AbortSignal.timeout(10_000);
  const child = spawn("kiro-cli", ["acp", "--agent-engine=v3", "--auth-method=cli", "--workspace-trust=untrusted"], {
    cwd: "/", env: { ...io.env, PATH: dirs.join(path.delimiter) },
    stdio: ["pipe", "pipe", "ignore"], signal, killSignal: "SIGKILL",
  });
  const lines = createInterface({ input: child.stdout, signal });
  child.once("error", () => lines.close());
  child.stdin.once("error", () => lines.close());
  const send = (id, method, params) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  try {
    send(1, "initialize", { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: "herdr-analytics", version: "1" } });
    let initialized = false;
    for await (const line of lines) {
      let reply;
      try { reply = JSON.parse(line); } catch { continue; }
      if (reply?.method || reply?.id !== (initialized ? 2 : 1)) continue;
      if (!initialized) {
        if (reply.result?.protocolVersion !== 1) return null;
        // CLI 3.11.1 implements this method but omits it from extensionMethods.
        // Probe only the typed account request. Never create a chat or send a prompt.
        initialized = true;
        send(2, "_kiro/account/getUsage", {});
        continue;
      }
      if (reply.error?.code === -32601) return null;
      if (!reply.result?.success) {
        throw new UsageError("Kiro CLI could not read usage. Check /usage in Kiro CLI, then retry.");
      }
      return parseKiroUsage(reply.result.data);
    }
    if (signal.aborted) throw new UsageError("Kiro CLI usage lookup timed out. Retry in Accounts.");
    return null;
  } finally {
    lines.close();
    child.stdin.end();
    child.kill();
  }
}

function parseKiroUsage(data) {
  const cli = Array.isArray(data?.usageBreakdowns);
  const list = cli ? data.usageBreakdowns : data?.usageBreakdownList;
  const credits = (Array.isArray(list) ? list : [])
    .filter((entry) => entry?.resourceType === "CREDIT");
  if (credits.length !== 1) throw new UsageError("Kiro returned no unambiguous credit balance.");
  const credit = credits[0];
  const limit = cli && credit.hasLimit === false ? 0 : number(cli ? credit.limit : credit.usageLimitWithPrecision);
  const total = number(cli ? credit.used : credit.currentUsageWithPrecision);
  const overage = number((cli ? credit.currentOverages : credit.currentOveragesWithPrecision) ?? 0);
  if (limit === null || total === null || overage === null || overage > total) {
    throw new UsageError("Kiro returned an invalid credit balance.");
  }
  const resetsAt = kiroDate(cli ? data.billingCycleReset : credit.nextDateReset ?? data.nextDateReset);
  const windows = [];
  const creditWindow = (label, used, allowance, scope, date = { resetsAt }) => ({
    label, scope, usedPercent: used / allowance * 100, ...date,
    usedCredits: used, limitCredits: allowance,
  });
  const bonuses = cli ? data.bonusCredits : credit.bonuses;
  const hasBonus = bonuses != null && (!Array.isArray(bonuses) || bonuses.length > 0);
  const planUsed = total - overage;
  let note = null;
  // ACP reports grants separately. The direct API folds bonus spending into currentUsage.
  if (hasBonus && (!cli || planUsed > limit)) note = "Monthly plan usage unavailable: Kiro combines plan and bonus credits in this response.";
  else if (limit === 0) note = "Kiro did not provide a positive monthly plan allowance.";
  else if (planUsed > limit) throw new UsageError("Kiro returned an inconsistent monthly credit balance.");
  else windows.push(creditWindow("Monthly credits", planUsed, limit, "main"));
  const overageStatus = data?.overageConfiguration?.overageStatus;
  const enabled = cli ? data.overagesEnabled === true : overageStatus === "ENABLED";
  const disabled = cli ? data.overagesEnabled === false : overageStatus === "DISABLED";
  const cap = number(credit.overageCapWithPrecision);
  if (enabled && cap > 0) {
    windows.push(creditWindow("Overage credits", overage, cap, "additional"));
  }
  for (const [title, grants] of [["Bonus credits", bonuses], ["Add-on credits", data.addOnCredits]]) {
    if (!Array.isArray(grants)) continue;
    for (const [i, bonus] of grants.entries()) {
      const used = number(cli ? bonus?.used : bonus?.currentUsageWithPrecision ?? bonus?.currentUsage);
      const allowance = number(cli ? bonus?.total ?? bonus?.limit : bonus?.usageLimitWithPrecision ?? bonus?.usageLimit);
      if (used === null || !(allowance > 0) || used > allowance) continue;
      const label = grants.length === 1 ? title : `${title} ${i + 1}`;
      windows.push(creditWindow(label, used, allowance, "additional", { expiresAt: kiroDate(bonus.expiresAt) }));
    }
  }
  let overageNote = disabled ? "Overage is disabled." : null;
  if (enabled && !(cap > 0)) {
    overageNote = overage > 0 ? `${overage.toFixed(2)} overage credits used. Allowance unavailable.`
      : "Overage is enabled. Allowance unavailable.";
  }
  return { provider: "Kiro", status: "ok", source: cli ? "kiro-cli" : "api", windows, note: [note, overageNote].filter(Boolean).join(" ") };
}

async function readKiroState(file) {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 250");
    const decode = (row) => {
      if (!row) return null;
      const value = JSON.parse(typeof row.value === "string" ? row.value : Buffer.from(row.value).toString("utf8"));
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Kiro state");
      return value;
    };
    return {
      token: decode(db.prepare("SELECT value FROM auth_kv WHERE key = ?").get("kirocli:odic:token")),
      profile: decode(db.prepare("SELECT value FROM state WHERE key = ?").get("api.codewhisperer.profile")),
    };
  } finally { db.close(); }
}

async function kiroCredentials(io) {
  const dataDir = io.env.KIRO_DATA_DIR || (io.platform === "darwin"
    ? path.join(io.home, "Library/Application Support/kiro-cli")
    : path.join(io.env.XDG_DATA_HOME || path.join(io.home, ".local/share"), "kiro-cli"));
  let state;
  try { state = await io.readKiroState(path.join(dataDir, "data.sqlite3")); }
  catch { throw new UsageError("Kiro CLI login could not be read. Open Kiro CLI and sign in."); }
  const token = state?.token;
  if (typeof token?.access_token !== "string" || !token.access_token.trim()) {
    throw new UsageError("No Kiro CLI login found. Open Kiro CLI and sign in.");
  }
  if (token.expires_at && Date.parse(token.expires_at) <= io.now()) {
    throw new UsageError("The cached Kiro access token has expired. Run /usage in Kiro CLI, then retry.");
  }
  let endpoint = ENDPOINTS.Kiro;
  const profileArn = state.profile?.arn;
  if (state.profile !== null) {
    const match = typeof profileArn === "string"
      ? /^arn:aws:codewhisperer:([a-z0-9-]+):[0-9]{12}:profile\/[^\s\x00-\x1f]+$/.exec(profileArn) : null;
    if (!match || !Object.hasOwn(KIRO_ENDPOINTS, match[1])) {
      throw new UsageError("Kiro CLI profile is invalid or uses an unsupported region.");
    }
    endpoint = KIRO_ENDPOINTS[match[1]];
  }
  return { token: token.access_token, endpoint, profileArn };
}

async function jsonFile(file, io) {
  try { return JSON.parse(await io.readFile(file, "utf8")); }
  catch (error) {
    if (error.code === "ENOENT") return null;
    throw new UsageError("The local credentials could not be read. Sign in again with the CLI.");
  }
}

async function credentials(provider, io) {
  if (provider === "Kiro") return kiroCredentials(io);
  if (provider === "Codex") {
    const data = await jsonFile(path.join(io.env.CODEX_HOME || path.join(io.home, ".codex"), "auth.json"), io);
    const tokens = data?.tokens;
    if (!tokens?.access_token) throw new UsageError("No Codex OAuth login found. Run codex login.");
    // JWT decoding is only an expiry hint, never signature verification.
    try {
      const claims = JSON.parse(Buffer.from(tokens.access_token.split(".")[1], "base64url"));
      if (number(claims.exp) !== null && claims.exp * 1000 <= io.now()) {
        throw new UsageError("Codex login has expired. Open Codex to renew it.");
      }
    } catch (error) { if (error instanceof UsageError) throw error; }
    return { token: tokens.access_token, accountId: tokens.account_id };
  }
  const configDir = io.env.CLAUDE_CONFIG_DIR || path.join(io.home, ".claude");
  let data = null;
  const defaultKeychain = io.platform === "darwin" && !io.env.CLAUDE_CONFIG_DIR;
  // A legacy file can remain after Claude moves its current login to Keychain.
  if (defaultKeychain) {
    try {
      const result = await io.execFile("/usr/bin/security", ["find-generic-password", "-s", "Claude Code-credentials", "-w"], { timeout: 5000, maxBuffer: 128 * 1024 });
      data = JSON.parse(result.stdout);
    } catch { /* Claude also uses a file when Keychain is unavailable. */ }
  }
  if (!data) data = await jsonFile(path.join(configDir, ".credentials.json"), io);
  if (!data && defaultKeychain) throw new UsageError("Claude login is unavailable in Keychain or its fallback file. Open Claude Code to sign in or allow Keychain access.");
  const oauth = data?.claudeAiOauth;
  if (!oauth?.accessToken) throw new UsageError("No Claude OAuth login found. Open Claude Code to sign in.");
  if (number(oauth.expiresAt) !== null && oauth.expiresAt <= io.now()) {
    throw new UsageError("Claude login has expired. Open Claude Code to renew it.");
  }
  return { token: oauth.accessToken };
}

async function fetchUsage(provider, auth, io) {
  const headers = { Authorization: `Bearer ${auth.token}`, Accept: "application/json", "User-Agent": "herdr-analytics" };
  if (provider === "Claude") headers["anthropic-beta"] = "oauth-2025-04-20";
  if (provider === "Codex" && auth.accountId) headers["ChatGPT-Account-Id"] = auth.accountId;
  if (provider === "Kiro") {
    headers["Content-Type"] = "application/x-amz-json-1.0";
    headers["X-Amz-Target"] = "AmazonCodeWhispererService.GetUsageLimits";
  }
  const response = await io.fetch(auth.endpoint ?? ENDPOINTS[provider], {
    method: provider === "Kiro" ? "POST" : "GET", headers, redirect: "error", signal: AbortSignal.timeout(10_000),
    ...(provider === "Kiro" ? { body: JSON.stringify(auth.profileArn ? { profileArn: auth.profileArn } : {}) } : {}),
  });
  if ([401, 403].includes(response.status)) throw new UsageError("Account access was denied. Renew the CLI login and check account permissions.");
  if (response.status === 429) {
    const retry = response.headers.get("retry-after");
    const seconds = Number(retry);
    const retryAfterMs = retry && Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retry) - io.now();
    throw new UsageError("The account API is rate limited. Waiting before retrying.", Number.isFinite(retryAfterMs) && retryAfterMs > 0 ? retryAfterMs : 5 * 60 * 1000);
  }
  if (!response.ok) throw new UsageError(`Account API unavailable (HTTP ${response.status}).`);
  return parseUsage(provider, await response.json(), io.now());
}

export async function collectAccounts(options = {}, dependencies = {}) {
  // Explicit opt-in also protects accidental direct invocation of the helper.
  if (options.localOnly !== false) return { version: 1, entries: [] };
  const io = {
    home: os.homedir(), env: process.env, platform: process.platform,
    readFile, readKiroState, execFile: execFileAsync, fetch: globalThis.fetch, now: Date.now,
    ...dependencies,
  };
  let retryAfterMs = 0;
  const entries = await Promise.all(Object.keys(ENDPOINTS).map(async (provider) => {
    try {
      if (provider === "Kiro") {
        const entry = await kiroCliUsage(io);
        if (entry) return entry;
      }
      return await fetchUsage(provider, await credentials(provider, io), io);
    }
    catch (error) {
      retryAfterMs = Math.max(retryAfterMs, error instanceof UsageError ? error.retryAfterMs : 0);
      return { provider, status: "error", message: error instanceof UsageError ? error.message : "Account lookup failed (network or invalid response)." };
    }
  }));
  return { version: 1, entries, retryAfterMs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const result = await collectAccounts({ localOnly: !process.argv.includes("--allow-network") });
  process.stdout.write(`${JSON.stringify(result)}\n`);
}
