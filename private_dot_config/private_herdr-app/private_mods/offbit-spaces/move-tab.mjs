import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

// hc connect speaks newline-delimited JSON-RPC. Keep the document off argv.
function request(method, params) {
  const result = spawnSync("hc", ["connect"], {
    input: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) + "\n",
    encoding: "utf8", maxBuffer: 2 * 1024 * 1024, timeout: 10000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0 || !result.stdout) throw new Error("Could not reach Herdr Core.");
  const reply = JSON.parse(result.stdout);
  if (reply.error?.data?.kind === "conflict") throw new Error("The layout changed. Drag the tab again.");
  if (reply.error) throw new Error(reply.error.message);
  return reply.result;
}

function terminals(node, ids) {
  if (node.content?.terminal) ids.add(node.content.terminal);
  for (const child of node.children ?? []) terminals(child, ids);
  for (const child of node.floating ?? []) terminals(child, ids);
}

export function moveTab({ id, space, target, machine }, rpc = request) {
  // The UI qualifies remote IDs. Each machine's document uses local IDs.
  const prefix = machine ? machine + "/" : "";
  const local = key => {
    if (!key.startsWith(prefix) || key.slice(prefix.length).includes("/")) throw new Error("Tabs must stay on the same machine.");
    return key.slice(prefix.length);
  };
  const [from, to, tabId] = [space, target, id].map(local);
  const doc = { name: "herdr-app", on: machine };
  const { value, version } = rpc("doc.get", doc);
  const source = value?.spaces.find(s => s.id === from);
  const dest = value?.spaces.find(s => s.id === to);
  const index = source?.tabs.findIndex(t => t.id === tabId) ?? -1;
  if (index < 0 || !dest || source === dest || dest.tabs.some(t => t.id === tabId)) {
    throw new Error("The tab or space changed. Drag the tab again.");
  }

  // Move the original tree intact. Closing or parking panes would discard splits.
  const [tab] = source.tabs.splice(index, 1);
  dest.tabs.push(tab);
  if (!source.tabs.length) value.spaces.splice(value.spaces.indexOf(source), 1);
  const ids = new Set();
  terminals(tab.root, ids);
  rpc("doc.set", { ...doc, value, version });

  // The layout is committed. A label failure must not undo another screen's edits.
  const failed = [];
  for (const terminal of ids) {
    try {
      rpc("terminal.label", { terminal: prefix + terminal, labels: { "herdr.space": to, "herdr.tab": tabId } });
    } catch { failed.push(prefix + terminal); }
  }
  return failed;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const failed = moveTab(JSON.parse(process.argv[2]));
    if (failed.length) console.log("Could not update terminal labels for " + failed.join(", "));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
