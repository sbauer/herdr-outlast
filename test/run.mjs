// Runs the collector and the installer against stand-in CLIs and session files, in a new home.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = path.join(import.meta.dirname, ".."), win = process.platform === "win32";
// A space in the path, as in many Windows user names.
const home = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "usage-bar-")), "a user"), bin = path.join(home, "bin");
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const lines = (...rows) => rows.map((r) => JSON.stringify(r)).join(win ? "\r\n" : "\n");

function cli(name, code) {
  write(path.join(bin, `${name}.cjs`), code);
  // As npm installs them.
  if (win) write(path.join(bin, `${name}.cmd`), `@ECHO off\r\n"${process.execPath}" "%~dp0\\${name}.cjs" %*\r\n`);
  else { write(path.join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${path.join(bin, name)}.cjs" "$@"\n`); fs.chmodSync(path.join(bin, name), 0o755); }
}
const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH");
const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: path.join(home, "Roaming"), LOCALAPPDATA: path.join(home, "Local"),
  [pathKey]: bin + path.delimiter + (win ? process.env[pathKey] : "/usr/bin:/bin") };
for (const k of ["USAGE_BAR_STATE", "COPILOT_CACHE_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "HERDR_APP_HOME"]) delete env[k];
const node = (...args) => execFileSync(process.execPath, args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const collect = (...args) => JSON.parse(node(path.join(root, "mods", "usage-bar", "collect.mjs"), ...args));

const now = new Date(), stamp = now.toISOString(), soon = Math.floor(now / 1000) + 9000;

// Limits
cli("claude", `const a = process.argv.slice(2);
if (a.length !== 8 || a[1] !== "/usage" || a[6] !== "") { console.error(a); process.exit(1); }
console.log(JSON.stringify({ result: "Hello\\n\\nCurrent session: 21% used \\u00b7 resets 4:30pm (America/New_York)\\nCurrent week (all models): 43% used \\u00b7 day 4 of 7 \\u00b7 resets Jul 27 at 9am (America/New_York)" }));`);
cli("codex", `require("fs").writeFileSync(${JSON.stringify(path.join(home, "codex.pid"))}, String(process.pid));
require("readline").createInterface({ input: process.stdin }).on("line", (l) => { const m = JSON.parse(l);
  if (m.id === 1) console.log(JSON.stringify({ id: 1, result: {} }));
  if (m.id === 2) console.log(JSON.stringify({ id: 2, result: { rateLimits: { primary: { usedPercent: 5, windowDurationMins: 300, resetsAt: ${soon} }, secondary: { usedPercent: 7, windowDurationMins: 10080, resetsAt: ${soon} } } } })); });
setInterval(() => {}, 1000);`);
cli("agy", `console.log(JSON.stringify({ command: { data: { groups: [{ name: "Gemini Models", buckets: [{ window: "weekly", remaining_fraction: 0.28, reset_time: ${JSON.stringify(stamp)} }] }] } } }));`);
const cache = win ? path.join(env.LOCALAPPDATA, "copilot") : process.platform === "darwin" ? path.join(home, "Library", "Caches", "copilot") : path.join(home, ".cache", "copilot");
write(path.join(cache, "copilot-user-cache.json"), `// a note\n${JSON.stringify({ x: { retrievedAt: stamp, response: { login: "me", quota_reset_date_utc: stamp, quota_snapshots: { premium_interactions: { percent_remaining: 60, entitlement: 300, has_quota: true } } } } })}`);

const { agents, used } = collect("limits", "--online");
assert.deepEqual(agents.claude?.windows.map((w) => [w.name, w.used]), [["Week", 43], ["5h", 21]]);
const week = new Date(agents.claude.windows[0].resets);
assert.deepEqual([week.getUTCMonth(), week.getUTCDate(), week.getUTCHours()], [6, 27, 13], "9am in New York in summer is 13:00 UTC");
assert.ok(agents.claude.windows[1].resets > now && agents.claude.windows[1].resets - now <= 25 * 3_600_000);
assert.deepEqual(agents.codex?.windows.map((w) => [w.name, w.used]), [["Week", 7], ["5h", 5]]);
assert.deepEqual(agents.agy?.windows.map((w) => [w.group, w.name, w.used]), [["Gemini", "Week", 72]]);
assert.deepEqual(agents.copilot?.windows.map((w) => [w.name, w.used]), [["Month", 40]]);
assert.deepEqual(used, []);
await new Promise((r) => setTimeout(r, 2000));
assert.throws(() => process.kill(Number(fs.readFileSync(path.join(home, "codex.pid"), "utf8")), 0), "Codex was left running");
console.log("ok limits");

// History
const answer = { type: "assistant", timestamp: stamp, uuid: "u", message: { id: "m1", model: "claude-opus-5-6", usage: { input_tokens: 1_000_000, output_tokens: 100_000 } } };
write(path.join(home, ".claude", "projects", "p", "a.jsonl"), lines(answer, answer));
write(path.join(home, ".claude", "projects", "p", "fork.jsonl"), lines(answer));
write(path.join(home, ".codex", "sessions", "2026", "r.jsonl"), lines({ type: "token_usage_record", timestamp: stamp, payload: { model: "gpt-6.1-terra", usage: { input_tokens: 200_000, cached_input_tokens: 100_000, output_tokens: 10_000 } } }));
write(path.join(home, ".copilot", "session-state", "s", "events.jsonl"), lines({ type: "session.usage_record", timestamp: stamp, data: { usage: { model: "gpt-6.3-astra", inputTokens: 100, outputTokens: 10, cacheReadTokens: 50, copilotUsage: { totalNanoAiu: 2.5e11 } } } }));
write(path.join(home, ".gemini", "antigravity-cli", "brain", "c", "transcript.jsonl"), lines({ created_at: stamp, model: "gemini-4-neon-high", input_tokens: 1000, cache_read_tokens: 0, output_tokens: 1000 }));
const { DatabaseSync } = await import("node:sqlite");
fs.mkdirSync(path.join(home, ".local", "share", "opencode"), { recursive: true });
const db = new DatabaseSync(path.join(home, ".local", "share", "opencode", "opencode.db"));
db.exec("create table message (id text, data text)");
db.prepare("insert into message values (?, ?)").run("o1", JSON.stringify({ role: "assistant", modelID: "x", cost: 0.5, time: { created: +now }, tokens: { input: 5, output: 5, cache: {} } }));
db.close();
for (const time of ["first", "saved"]) {
  const { rows, problems } = collect("history", "--days", "2");
  assert.deepEqual(problems, []);
  const cost = Object.fromEntries(rows.map((r) => [r.agent, Number(r.cost.toFixed(4))]));
  assert.deepEqual(cost, { claude: 6, codex: 0.155, copilot: 2.5, agy: 0.018, opencode: 0.5 }, time);
}
assert.equal(collect("limits").used.length, 5);
console.log("ok history");

// Installer
const app = path.join(home, ".config", "herdr-app"), layout = (name) => path.join(app, "layouts", `${name}.json`);
cli("herdr-app", `const fs = require("fs"), a = process.argv.slice(2), dir = ${JSON.stringify(path.join(app, "layouts"))};
if (a[0] === "check") process.exit(fs.existsSync(a[1] + "/main.js") ? 0 : 1);
if (a[1] === "layout.clone") fs.copyFileSync(dir + "/" + a[3] + ".json", dir + "/" + a[5] + ".json");`);
const install = () => node(path.join(root, "install.mjs"));
const row = JSON.stringify({ id: "root", type: "row", children: [{ id: "side" }, { id: "work" }] });
write(layout("main"), row);
write(layout("mine"), row);
write(path.join(app, "installed.json"), '{"layout:main":{}}');
write(path.join(app, "shared.json"), '{"layout":"main"}');
install();
const made = JSON.parse(fs.readFileSync(layout("main-usage"), "utf8"));
assert.deepEqual([made.type, made.children.map((c) => c.id)], ["column", ["usage-bar-body", "usage-bar"]]);
assert.equal(fs.readFileSync(layout("main"), "utf8"), row);
write(path.join(app, "shared.json"), '{"layout":"mine"}');
install();
assert.equal(fs.readFileSync(`${layout("mine")}.before-usage-bar`, "utf8"), row);
const once = fs.readFileSync(layout("mine"), "utf8");
install();
assert.equal(fs.readFileSync(layout("mine"), "utf8"), once);
assert.deepEqual(fs.readdirSync(path.join(app, "mods", "usage-bar")).sort(), fs.readdirSync(path.join(root, "mods", "usage-bar")).sort());
console.log("ok installer");
fs.rmSync(path.dirname(home), { recursive: true, force: true });
