import { exec, home } from "herdr";

export async function handleLink({ link, source }) {
  const result = await exec("/usr/bin/env", [
    `HC_TERMINAL_ID=${source.terminal}`,
    `${home()}/scripts/mux-pane-browser`,
    link.url,
  ]);
  if (result.code !== 0) throw new Error(result.stderr || "mux-pane-browser failed");
  return "handled";
}
