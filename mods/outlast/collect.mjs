#!/usr/bin/env node
// Outlast for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// Reads what the coding agents leave on this computer, and prints JSON.
//   node collect.mjs limits [--online]   each agent's plan limits
//   node collect.mjs history [--days N]  tokens and cost per hour, agent and model; per day from a month back
// Without --online nothing here uses the network. With it, Claude, Codex and Antigravity are
// asked through their own CLIs, which sign in by themselves: no token is read here.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { execFile, spawn } from "node:child_process";
import { VERSION, costOf } from "./prices.mjs";

const HOME = os.homedir();
const at = (...p) => path.join(HOME, ...p);
export const STATE = process.env.OUTLAST_STATE || at(".local", "state", "herdr-outlast");
const HOUR = 3_600_000;
const WINDOWS = process.platform === "win32";

// An app started from the Dock has a short PATH. Windows may spell its name "Path".
const PATH = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
const { APPDATA = at("AppData", "Roaming"), LOCALAPPDATA = at("AppData", "Local") } = process.env;
const FOLDERS = [...(process.env[PATH] ?? "").split(path.delimiter), at(".local", "bin"),
  ...(WINDOWS ? [path.join(APPDATA, "npm"), path.join(LOCALAPPDATA, "agy", "bin")] : ["/opt/homebrew/bin", "/usr/local/bin"])].filter(Boolean);
const ENV = { ...process.env, [PATH]: FOLDERS.join(path.delimiter) };

// Starts one of the agents' CLIs. npm installs them on Windows as .cmd scripts, which only a
// shell can start. `args` are always this file's own, so quotes around each are enough.
function start(command, args, cwd) {
  const options = { cwd, env: ENV, stdio: ["pipe", "pipe", "ignore"], windowsHide: true };
  if (!WINDOWS) return spawn(command, args, options);
  const file = FOLDERS.flatMap((d) => [".exe", ".cmd"].map((x) => path.join(d, command + x))).find((f) => fs.existsSync(f));
  if (!file?.endsWith(".cmd")) return spawn(file ?? command, args, options);
  return spawn([file, ...args].map((a) => `"${a}"`).join(" "), { ...options, shell: true });
}
// On Windows, killing the shell would leave the CLI it started running.
function end(child) {
  if (WINDOWS && child.pid && child.exitCode === null) execFile("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }, () => {});
  else child.kill();
}

const json = (text) => { try { return JSON.parse(text); } catch { return null; } };
const readJson = (file) => { try { return json(fs.readFileSync(file, "utf8")); } catch { return null; } };
const clamp = (n) => Math.round(Math.max(0, Math.min(100, n)));

function files(dir, wanted) {
  try {
    return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && wanted(e.name)).map((e) => path.join(e.parentPath, e.name));
  } catch { return []; }
}

// ---- Limits: { windows: [{ name, group, used, resets }], unlimited, resets, at }

const span = (minutes) => (minutes >= 40_000 ? "Month" : minutes >= 10_000 ? "Week" : minutes >= 1440 ? `${Math.round(minutes / 1440)}d` : `${Math.round(minutes / 60)}h`);

// → what the command printed, as JSON, or null.
const run = (command, args, cwd) => new Promise((resolve) => {
  const child = start(command, args, cwd);
  const timer = setTimeout(() => end(child), 20_000);
  const done = (value) => { clearTimeout(timer); resolve(value); };
  let out = "";
  child.stdout.setEncoding("utf8").on("data", (text) => { out += text; });
  child.stdin.on("error", () => {}).end();
  child.on("error", () => done(null)).on("close", () => done(json(out)));
});

// How far a time zone is from UTC at a time, in ms.
function offset(zone, time) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric",
    day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(time).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(time / 60_000) * 60_000;
}

// "Dec 27 at 9am (America/New_York)" or, for today, "2:30pm (UTC)" → the next time it is that.
function resetTime(text, now = Date.now()) {
  const m = /(?:([A-Z][a-z]{2}) (\d+)(?:,? \d{4})?,? (?:at )?)?(\d+)(?::(\d+))?(am|pm) \((.+?)\)/.exec(text);
  if (!m) return null;
  try {
    const here = new Date(now + offset(m[6], now)); // its UTC fields are the zone's own
    const month = m[1] ? "JanFebMarAprMayJunJulAugSepOctNovDec".indexOf(m[1]) / 3 : here.getUTCMonth();
    const at = new Date(Date.UTC(here.getUTCFullYear(), month, m[2] ? Number(m[2]) : here.getUTCDate(), (Number(m[3]) % 12) + (m[5] === "pm" ? 12 : 0), Number(m[4] ?? 0)));
    if (at < here - 24 * HOUR) at.setUTCFullYear(at.getUTCFullYear() + 1);
    else if (at < here && !m[1]) at.setUTCDate(at.getUTCDate() + 1);
    return at.getTime() - offset(m[6], at.getTime() - offset(m[6], at.getTime()));
  } catch { return null; } // a zone this Node doesn't know
}

// Claude Code's own /usage. It asks no model, so it costs no tokens, and starts none of your
// hooks or MCP servers.
async function claudeAsk() {
  const out = await run("claude", ["-p", "/usage", "--output-format", "json", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config"], os.tmpdir());
  const windows = [];
  for (const line of String(out?.result ?? "").split("\n")) {
    const m = /^Current (session|week)(?: \((.+?)\))?: (\d+)% used/.exec(line);
    if (m) windows.push({ name: m[1] === "week" ? "Week" : "5h", group: m[2] && m[2] !== "all models" ? m[2] : undefined, used: clamp(Number(m[3])), resets: resetTime(line) });
  }
  windows.sort((a, b) => (b.name === "Week") - (a.name === "Week"));
  return windows.length ? { windows, at: Date.now() } : null;
}

const codexWindow = (minutes, used, resets) => ({ name: span(minutes), used: clamp(used), resets: resets ? resets * 1000 : null });

function codexAsk() {
  return new Promise((resolve, reject) => {
    const child = start("codex", ["app-server"]);
    const finish = (fn, value) => { clearTimeout(timer); end(child); fn(value); };
    const timer = setTimeout(() => finish(reject, new Error("Codex did not answer")), 15_000);
    const say = (o) => child.stdin.write(`${JSON.stringify(o)}\n`);
    child.on("error", (e) => finish(reject, e));
    child.on("exit", () => finish(reject, new Error("Codex stopped")));
    child.stdin.on("error", () => {});
    readline.createInterface({ input: child.stdout }).on("line", (line) => {
      const m = json(line);
      if (m?.id === 1) { say({ method: "initialized" }); say({ id: 2, method: "account/rateLimits/read" }); }
      if (m?.id !== 2) return;
      const r = m.result?.rateLimits;
      if (!r) return finish(reject, new Error(m.error?.message ?? "Codex gave no limits"));
      const windows = [r.secondary, r.primary].filter(Boolean).map((w) => codexWindow(w.windowDurationMins, w.usedPercent, w.resetsAt));
      finish(resolve, windows.length ? { windows, at: Date.now() } : null);
    });
    say({ id: 1, method: "initialize", params: { clientInfo: { name: "outlast", title: "Outlast", version: "1" } } });
  });
}

// The limits Codex wrote with its last answer.
function codexSaved() {
  const recent = files(at(".codex", "sessions"), (n) => n.endsWith(".jsonl")).sort((a, b) => path.basename(b).localeCompare(path.basename(a))).slice(0, 10);
  let best = null;
  for (const file of recent) {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      if (!line.includes('"rate_limits"')) continue;
      const o = json(line), r = o?.payload?.rate_limits, when = Date.parse(o?.timestamp);
      if (!r || !(when > (best?.at ?? 0)) || (r.limit_id ?? "codex") !== "codex") continue;
      const windows = [r.secondary, r.primary].filter(Boolean).map((w) => codexWindow(w.window_minutes, w.used_percent, w.resets_at));
      if (windows.length) best = { windows, at: when };
    }
  }
  return best;
}

// Copilot CLI keeps its account's plan in a cache, after some comment lines.
function copilotLimits() {
  const parse = (file) => { try { return json(fs.readFileSync(file, "utf8").replace(/^\s*\/\/.*$/gm, "")); } catch { return null; } };
  const dir = process.env.COPILOT_CACHE_HOME || (WINDOWS ? path.join(LOCALAPPDATA, "copilot") : process.platform === "darwin" ? at("Library", "Caches", "copilot") : path.join(process.env.XDG_CACHE_HOME || at(".cache"), "copilot"));
  const login = parse(at(".copilot", "config.json"))?.lastLoggedInUser?.login;
  const entries = [];
  const walk = (o) => { if (!o || typeof o !== "object") return; if (o.response?.quota_snapshots) entries.push(o); else Object.values(o).forEach(walk); };
  walk(parse(path.join(dir, "copilot-user-cache.json")));
  const mine = entries.filter((e) => !login || e.response.login === login).sort((a, b) => Date.parse(b.retrievedAt) - Date.parse(a.retrievedAt))[0];
  const q = mine?.response.quota_snapshots.premium_interactions;
  if (!q) return null;
  const resets = Date.parse(mine.response.quota_reset_date_utc) || null, when = Date.parse(mine.retrievedAt);
  if (q.unlimited) return { windows: [], unlimited: true, resets, at: when };
  if (!q.has_quota && !q.entitlement) return null;
  return { windows: [{ name: "Month", used: clamp(100 - q.percent_remaining), resets }], at: when };
}

async function agyAsk() {
  const groups = (await run("agy", ["usage", "--json"]))?.command?.data?.groups;
  const windows = (groups ?? []).flatMap((g) => {
    const group = g.name.replace(/ models$/i, "").replace(" and ", "/");
    return g.buckets.map((b) => ({ group, name: b.window === "weekly" ? "Week" : b.window,
      used: clamp(100 - b.remaining_fraction * 100), resets: Date.parse(b.reset_time) || null }));
  });
  return windows.length ? { windows, at: Date.now() } : null;
}

async function limits(online) {
  const quiet = (job) => job.catch(() => null);
  const [claude, codex, agy] = online ? await Promise.all([quiet(claudeAsk()), quiet(codexAsk()), quiet(agyAsk())]) : [];
  const out = { claude, codex: codex ?? codexSaved(), copilot: copilotLimits(), agy };
  // used: the agents with sessions on this computer.
  return { agents: Object.fromEntries(Object.entries(out).filter(([, v]) => v)), used: Object.keys(AGENTS).filter((id) => AGENTS[id].files().length > 0) };
}

// ---- History: each reader gives add(time, model, tokens, cost) every request in a file

function* lines(file, mark) {
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.includes(mark)) continue;
    const o = json(line);
    if (o) yield o;
  }
}
const n = (v) => (Number.isFinite(v) ? v : 0);

const AGENTS = {
  claude: {
    files: () => files(at(".claude", "projects"), (f) => f.endsWith(".jsonl")),
    // An answer is written once per part, each time with the usage so far. Forked and resumed
    // sessions repeat old answers, so ids are kept to count each one once.
    read(file, add) {
      const answers = new Map();
      for (const o of lines(file, '"usage"')) {
        const m = o.message;
        if (o.type === "assistant" && m?.usage && m.model !== "<synthetic>") answers.set(m.id ?? o.uuid, o);
      }
      for (const [id, o] of answers) {
        const u = o.message.usage, model = o.message.model;
        const t = { in: n(u.input_tokens), out: n(u.output_tokens), cr: n(u.cache_read_input_tokens), cw: n(u.cache_creation_input_tokens),
          cw1h: n(u.cache_creation?.ephemeral_1h_input_tokens) };
        const cost = costOf(model, t);
        add(Date.parse(o.timestamp), model, t, cost === null ? null : cost * (u.speed === "fast" ? 2 : 1) + n(u.server_tool_use?.web_search_requests) * 0.01, id);
      }
    },
  },
  codex: {
    files: () => files(at(".codex", "sessions"), (f) => f.endsWith(".jsonl")),
    read(file, add) {
      for (const o of lines(file, '"token_usage_record"')) {
        const u = o.payload?.usage;
        if (o.type !== "token_usage_record" || !u) continue;
        const cr = n(u.cached_input_tokens), cw = n(u.cache_write_input_tokens);
        const t = { in: Math.max(0, n(u.input_tokens) - cr - cw), out: n(u.output_tokens), cr, cw };
        add(Date.parse(o.timestamp), o.payload.model, t, costOf(o.payload.model, t), o.payload.response_id);
      }
    },
  },
  copilot: {
    files: () => files(at(".copilot", "session-state"), (f) => f === "events.jsonl"),
    // Copilot writes each call's price, in billionths of an AI credit. A credit is one cent.
    read(file, add) {
      for (const o of lines(file, '"session.usage_record"')) {
        const u = o.data?.usage;
        if (o.type !== "session.usage_record" || !u) continue;
        const cr = n(u.cacheReadTokens), cw = n(u.cacheWriteTokens);
        const t = { in: Math.max(0, n(u.inputTokens) - cr - cw), out: n(u.outputTokens), cr, cw };
        const credits = u.copilotUsage?.totalNanoAiu;
        add(Date.parse(o.timestamp), u.model, t, Number.isFinite(credits) ? credits / 1e11 : costOf(u.model, t), u.accounting?.usageId);
      }
    },
  },
  agy: {
    files: () => files(at(".gemini", "antigravity-cli", "brain"), (f) => f === "transcript.jsonl"),
    read(file, add) {
      for (const o of lines(file, '"input_tokens"')) {
        if (!o.model) continue;
        const t = { in: n(o.input_tokens), out: n(o.output_tokens), cr: n(o.cache_read_tokens), cw: 0 };
        add(Date.parse(o.created_at), o.model, t, costOf(o.model, t));
      }
    },
  },
  opencode: {
    files: () => [path.join(process.env.XDG_DATA_HOME || at(".local", "share"), "opencode", "opencode.db")].filter((f) => fs.existsSync(f)),
    async read(file, add) {
      const { DatabaseSync } = await import("node:sqlite");
      const db = new DatabaseSync(file, { readOnly: true });
      try {
        for (const { id, data } of db.prepare("select id, data from message").iterate()) {
          const m = json(data), k = m?.tokens;
          if (m?.role !== "assistant" || !k) continue;
          const t = { in: n(k.input), out: n(k.output) + n(k.reasoning), cr: n(k.cache?.read), cw: n(k.cache?.write) };
          if (t.in + t.out + t.cr + t.cw) add(m.time?.created, m.modelID, t, m.cost > 0 ? m.cost : costOf(m.modelID, t), id);
        }
      } finally { db.close(); }
    },
  },
};

// One reading at a time, or the slower of two could save over what the other found. The system
// lets go of the lock when a process ends, however it ends.
async function alone(job) {
  const { DatabaseSync } = await import("node:sqlite");
  fs.mkdirSync(STATE, { recursive: true, mode: 0o700 });
  const lock = new DatabaseSync(path.join(STATE, "history.lock"));
  try {
    lock.exec("pragma busy_timeout = 100000");
    lock.exec("begin immediate");
    return await job();
  } finally { lock.close(); }
}

// What was read is kept per file, by the hour, so only changed files are read again and usage
// stays known after an agent deletes its old sessions.
async function history(days) {
  const store = path.join(STATE, "history.json"), old = readJson(store);
  const saved = old?.files ?? {}, next = {}, problems = [];
  const now = { ...saved };
  for (const [agent, a] of Object.entries(AGENTS)) {
    for (const file of a.files()) {
      const s = fs.statSync(file, { throwIfNoEntry: false });
      if (!s) continue;
      // OpenCode's newest messages may be only in the database's log.
      const wal = agent === "opencode" ? fs.statSync(`${file}-wal`, { throwIfNoEntry: false }) : null;
      const stamp = `${VERSION}|${s.size}|${s.mtimeMs}|${wal?.mtimeMs ?? ""}`;
      if (saved[file]?.stamp === stamp) continue;
      const calls = [];
      try {
        await a.read(file, (time, model, t, cost, id) => { if (time > 0) calls.push([Math.floor(time / HOUR), model, t.in, t.out, t.cr, t.cw, cost, id]); });
      } catch (e) { problems.push(`${agent}: ${e.message}`); continue; }
      next[file] = { stamp, agent, calls };
    }
  }
  // A call belongs to the first file it was seen in.
  const owner = new Map();
  for (const [file, f] of Object.entries(saved)) if (!next[file]) for (const id of f.ids ?? []) owner.set(id, file);
  for (const [file, f] of Object.entries(next)) {
    const rows = new Map(), ids = [];
    for (const [h, model, i, o, cr, cw, cost, id] of f.calls) {
      if (f.agent === "claude" && id) {
        if (owner.has(id)) continue;
        owner.set(id, file);
        ids.push(id);
      }
      const key = `${h}|${model}|${cost === null}`;
      const r = rows.get(key) ?? [h, model, 0, 0, 0, 0, cost === null ? null : 0];
      r[2] += i; r[3] += o; r[4] += cr; r[5] += cw;
      if (cost !== null) r[6] += cost;
      rows.set(key, r);
    }
    now[file] = { stamp: f.stamp, agent: f.agent, rows: [...rows.values()], ...(ids.length ? { ids } : {}) };
  }
  if (Object.keys(next).length) save(store, { files: now });
  const from = Math.floor(Date.now() / HOUR) - days * 24;
  // By the hour for a month, then by the local day, which keeps a year small.
  const month = Math.floor(Date.now() / HOUR) - 32 * 24, dayOf = new Map();
  const start = (h) => {
    if (h >= month) return h * HOUR;
    if (!dayOf.has(h)) dayOf.set(h, new Date(h * HOUR).setHours(0, 0, 0, 0));
    return dayOf.get(h);
  };
  const sums = new Map();
  for (const f of Object.values(now)) for (const [h, model, ...v] of f.rows) {
    if (h < from) continue;
    const time = start(h), key = `${time}|${f.agent}|${model}|${v[4] === null}`, r = sums.get(key);
    if (!r) sums.set(key, { h: time, agent: f.agent, model, in: v[0], out: v[1], cr: v[2], cw: v[3], cost: v[4] });
    else { r.in += v[0]; r.out += v[1]; r.cr += v[2]; r.cw += v[3]; if (r.cost !== null) r.cost += v[4]; }
  }
  return { rows: [...sums.values()], problems };
}

function save(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}`;
  fs.writeFileSync(temp, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(temp, file);
}

const [what, ...flags] = process.argv.slice(2);
if (what === "limits") console.log(JSON.stringify(await limits(flags.includes("--online"))));
else if (what === "history") console.log(JSON.stringify(await alone(() => history(Number(flags[flags.indexOf("--days") + 1]) || 8))));
else { console.error("Usage: collect.mjs limits [--online] | history [--days N]"); process.exitCode = 2; }
