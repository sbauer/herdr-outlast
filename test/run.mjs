// Runs the collector and the installer against stand-in CLIs and session files, in a new home.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const root = path.join(import.meta.dirname, ".."), win = process.platform === "win32";
// A space in the path, as in many Windows user names.
const home = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "outlast-")), "a user"), bin = path.join(home, "bin");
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
for (const k of ["OUTLAST_STATE", "COPILOT_CACHE_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "HERDR_APP_HOME"]) delete env[k];
const node = (...args) => execFileSync(process.execPath, args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const collect = (...args) => JSON.parse(node(path.join(root, "mods", "outlast", "collect.mjs"), ...args));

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

// Pace
const { paceOf, tell, track, when } = await import(pathToFileURL(path.join(root, "mods", "outlast", "pace.js")));
const HOUR = 3_600_000, t0 = Date.UTC(2026, 11, 23, 21), weekly = (used, left, more) => ({ name: "Week", used, resets: t0 + left * HOUR, ...more });
const pace = (w, at = t0) => paceOf(w, at, t0);
const early = pace(weekly(62, 89));
assert.equal(early.state, "short");
assert.equal(Math.round((early.out - t0) / HOUR), 48);
assert.equal(Math.round(early.even), 47);
assert.deepEqual([pace(weekly(20, 84)).state, Math.round(pace(weekly(20, 84)).end)], ["fine", 40]);
assert.deepEqual([pace(weekly(0, 84)).state, pace(weekly(0, 84)).end], ["fine", 0]);
assert.equal(pace(weekly(50, 84)).state, "fine", "exactly even use lasts");
assert.equal(pace(weekly(9, 160)).state, "soon");
assert.equal(pace(weekly(100, 28)).state, "spent");
assert.deepEqual([pace(weekly(5, -1)), pace({ name: "Week", used: 5, resets: null }), pace({ name: "Other", used: 5, resets: t0 + HOUR })], [null, null, null]);
assert.equal(pace({ name: "5h", used: 60, resets: t0 + 3 * HOUR }).state, "short");
assert.equal(Math.round(pace({ name: "Month", used: 38, resets: Date.UTC(2027, 0, 1) }).even), 74);
// A reset before its time: measured again from there, kept by later readings, gone with the window.
const read = (used, hours, left = 100) => ({ at: t0 + hours * HOUR, windows: [weekly(used, left)] });
const fell = track(read(45, 0), read(0, 1)), later = track(fell, read(30, 21));
assert.deepEqual([fell.windows[0].from, later.windows[0].from], [{ at: t0 + HOUR, used: 0 }, { at: t0 + HOUR, used: 0 }]);
assert.equal(paceOf(fell.windows[0], fell.at, fell.at).state, "again");
assert.equal(Math.round((paceOf(later.windows[0], later.at, later.at).out - later.at) / HOUR), 47);
assert.equal(track(read(45, 0), read(43, 1)).windows[0].from, undefined, "a small fall is no reset");
assert.equal(track(later, read(2, 101, 268)).windows[0].from, undefined);
assert.equal(track(undefined, read(5, 0)).windows[0].from, undefined);
assert.deepEqual([when(t0 + 2 * HOUR, t0, (ms) => `${ms / HOUR}h`), when(new Date(2026, 11, 25, 12).getTime(), new Date(2026, 11, 23, 12).getTime()), when(new Date(2027, 0, 9, 12).getTime(), new Date(2026, 11, 23, 12).getTime())], ["in 2h", "Friday", "Jan 9"]);
// One alert per limit until it resets, on time or early.
const alerts = (agent) => tell(agent, 10, agent.at).found.length;
const low = track(read(80, 0), read(91, 1)), told = tell(low, 10, low.at).agent;
assert.deepEqual([alerts(read(89, 0)), alerts(low), alerts(told), alerts(track(told, read(99, 2)))], [0, 1, 0, 0]);
assert.equal(alerts(track(track(told, read(0, 3)), read(95, 4))), 1, "again after an early reset");
assert.equal(alerts(track(told, read(95, 101, 268))), 1, "again in the next window");
assert.equal(alerts({ at: t0, windows: [{ name: "Week", used: 95, resets: null }, weekly(95, -1)] }), 0);
console.log("ok pace");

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
// Older than a month: one row per local day. Kept after the agent deletes the session.
const past = (d, h) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - d, h), gone = path.join(home, ".claude", "projects", "p", "old.jsonl");
const call = (id, d, h) => ({ ...answer, timestamp: past(d, h).toISOString(), message: { ...answer.message, id } });
write(gone, lines(call("o1", 100, 9), call("o2", 100, 15), call("o3", 5, 9), call("o4", 5, 15)));
collect("history", "--days", "1");
fs.rmSync(gone);
const year = collect("history", "--days", "367").rows.filter((r) => r.agent === "claude").map((r) => [r.h, r.in]).sort((a, b) => a[0] - b[0]);
assert.equal(year.length, 4);
assert.deepEqual(year[0], [+past(100, 0), 2_000_000]);
// A second reading waits for the first, then finds what it saved.
const lock = new DatabaseSync(path.join(home, ".local", "state", "herdr-outlast", "history.lock"));
lock.exec("begin immediate");
const second = spawn(process.execPath, [path.join(root, "mods", "outlast", "collect.mjs"), "history", "--days", "367"], { env, stdio: ["ignore", "pipe", "ignore"] });
let printed = "";
second.stdout.on("data", (text) => { printed += text; });
const ended = new Promise((r) => second.on("close", r));
await new Promise((r) => setTimeout(r, 1500));
assert.deepEqual([second.exitCode, printed], [null, ""], "did not wait");
const store = path.join(home, ".local", "state", "herdr-outlast", "history.json"), kept = JSON.parse(fs.readFileSync(store, "utf8"));
kept.files.other = { stamp: "x", agent: "codex", rows: [[Math.floor(now / 3_600_000), "y", 7, 0, 0, 0, null]] };
fs.writeFileSync(store, JSON.stringify(kept));
lock.close();
assert.equal(await ended, 0);
assert.ok(JSON.parse(printed).rows.some((r) => r.model === "y" && r.in === 7), "missed what the first saved");
console.log("ok history");

// The year graph
const { dayAt, dayFrom, digest, placeOf, yearStarts } = await import(pathToFileURL(path.join(root, "mods", "outlast", "days.js")));
for (const today of [new Date(2026, 11, 23, 16), new Date(2026, 11, 26, 23), new Date(2026, 11, 27), new Date(2028, 1, 29, 12)]) {
  const starts = yearStarts(+today);
  assert.deepEqual([starts.length, starts.at(-1).toDateString()], [365, today.toDateString()]);
  assert.equal(new Set(starts.map((d) => d.toDateString())).size, 365);
  starts.forEach((d, i) => {
    const { column, row } = placeOf(starts, i);
    assert.equal(row, d.getDay());
    assert.ok(column < 53);
    assert.equal(dayAt(starts, column, row), i);
  });
  assert.deepEqual([dayAt(starts, -1, 6), dayAt(starts, 53, 0), dayAt(starts, 3, 7)], [null, null, null]);
}
assert.deepEqual([[null, "left"], [364, "up"], [364, "left"], [300, "right"], [300, "down"]].map(([i, key]) => dayFrom(i, key, 365)), [364, 363, 357, 307, 301]);
assert.deepEqual([[364, "down"], [360, "right"], [0, "up"], [6, "left"], [5, "r"]].map(([i, key]) => dayFrom(i, key, 365)), [364, 360, 0, 6, null], "at the ends, and other keys");
const some = digest([0, 0, 1, 0, 2, 3, 1000]);
assert.deepEqual(some.levels, [null, null, 1, 0, 2, 3, 4]);
assert.deepEqual([some.first, some.active], [2, 4]);
assert.deepEqual(digest([0, 0]), { first: -1, active: 0, levels: [null, null] });
assert.deepEqual(digest([0, 0, 0, 5], [0, 9, 0, 9]), { first: 1, active: 2, levels: [null, 0, 0, 4] }, "use with no known price");
console.log("ok year graph");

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
assert.deepEqual([made.type, made.children.map((c) => c.id)], ["column", ["outlast-body", "outlast"]]);
assert.equal(fs.readFileSync(layout("main"), "utf8"), row);
write(path.join(app, "shared.json"), '{"layout":"mine"}');
install();
assert.equal(fs.readFileSync(`${layout("mine")}.before-outlast`, "utf8"), row);
const once = fs.readFileSync(layout("mine"), "utf8");
install();
assert.equal(fs.readFileSync(layout("mine"), "utf8"), once);
assert.deepEqual(fs.readdirSync(path.join(app, "mods", "outlast")).sort(), fs.readdirSync(path.join(root, "mods", "outlast")).sort());
console.log("ok installer");
fs.rmSync(path.dirname(home), { recursive: true, force: true });
