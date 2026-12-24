// Outlast for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// The agents, their limits, and the settings. Everything shown comes through here.
import { image, svg } from "gpui-kit";
import { appHome, exec, notify, setShared, shared, theme } from "herdr";
import { paceOf, tell, track, when } from "./pace.js";

export const AGENTS = [
  { id: "claude", name: "Claude", icon: "icons/claude.svg", limits: true },
  { id: "codex", name: "Codex", icon: "icons/codex.svg", limits: true },
  { id: "copilot", name: "Copilot", icon: "icons/copilot.svg", tint: true, limits: true },
  { id: "opencode", name: "OpenCode", icon: "icons/opencode.svg", tint: true },
  { id: "agy", name: "Antigravity", icon: "icons/antigravity.svg", limits: true },
];
const agentOf = (id) => AGENTS.find((a) => a.id === id);

// A one-color icon takes the text color, or it would be black on a dark theme.
export function agentIcon(id, size) {
  const a = agentOf(id);
  return (a.tint ? svg(a.icon).text_color(theme().foreground) : image(a.icon)).w(size).h(size).flex_none();
}

// Shared values: herdr keeps them, and draws every mod again when one changes.
const USED = "outlast.used", HIDDEN = "outlast.hidden", ONLINE = "outlast.online", ALERTS = "outlast.alerts", LIMITS = "outlast.limits";
export const showsUsed = () => shared(USED) === true;
export const setShowsUsed = (on) => setShared(USED, on);
export const isShown = (id) => shared(HIDDEN)?.[id] !== true;
export const setShown = (id, on) => setShared(HIDDEN, { ...shared(HIDDEN), [id]: !on });
// The agents Settings lists: those with sessions on this computer or a limit to show.
export function usedAgents() {
  const { agents, used } = shared(LIMITS) ?? {};
  return AGENTS.filter((a) => a.limits && (!used || used.includes(a.id) || agents?.[a.id]));
}
export const isOnline = () => shared(ONLINE) !== false;
export function setOnline(on) {
  setShared(ONLINE, on);
  if (on) refresh();
}

export const isAlerting = () => shared(ALERTS) !== false;
export const setAlerting = (on) => setShared(ALERTS, on);

export async function collect(args, timeout) {
  const r = await exec("node", ["--disable-warning=ExperimentalWarning", `${appHome()}/mods/outlast/collect.mjs`, ...args], { timeout });
  if (r.code !== 0) throw new Error((r.stderr || "The collector failed").trim().split("\n")[0]);
  return JSON.parse(r.stdout);
}

// ---- Reading the limits. Only the bar reads, so a read never ends early with a closed popup.
const EVERY = 60_000, ONLINE_EVERY = 5 * 60_000;
let wanted = true, busy = false, lastRead = 0;
export const isBusy = () => wanted || busy;
export function refresh() { wanted = true; }
// On opening the popup: only if the reading isn't fresh.
export function freshen() { if (Date.now() - (shared(LIMITS)?.onlineAt ?? 0) > EVERY) wanted = true; }

// "Claude: 8% left", "Weekly limit, resets in 1d 4h". A click opens Usage details.
function alertFor(name, w, now) {
  const kind = { Week: "weekly", Month: "monthly" }[w.name] ?? w.name;
  const limit = `${w.group ? `${w.group} ${kind}` : kind[0].toUpperCase() + kind.slice(1)} limit`;
  return { title: w.used >= 100 ? `${name}: used up` : `${name}: ${figureText(100 - w.used)} ${showsUsed() ? "used" : "left"}`,
    body: `${limit}, resets in ${duration(w.resets - now)}`, level: w.used >= 100 ? "error" : "warning", timeout: 10_000,
    action: { name: "mod.open", args: { name: "outlast" } } };
}

export function follow(cx) {
  busy = false;
  return cx.timer.every(1_000, (cx) => {
    const now = Date.now(), online = isOnline() && (wanted || now - (shared(LIMITS)?.onlineAt ?? 0) >= ONLINE_EVERY);
    if (busy || !(wanted || now - lastRead >= EVERY)) return;
    busy = true;
    wanted = false;
    lastRead = now;
    cx.spawn(async (cx) => {
      try {
        const { agents, used } = await collect(["limits", ...(online ? ["--online"] : [])], 40_000);
        const old = shared(LIMITS);
        // An agent that didn't answer keeps its last reading, and an older one never wins.
        const merged = { ...old?.agents };
        for (const [id, a] of Object.entries(agents)) if (!(merged[id]?.at > a.at)) merged[id] = track(merged[id], a);
        const alerts = [];
        if (isAlerting()) for (const { id, name } of AGENTS) {
          if (!merged[id] || !isShown(id)) continue;
          const { found, agent } = tell(merged[id], LOW, now);
          merged[id] = agent;
          alerts.push(...found.map((w) => alertFor(name, w, now)));
        }
        busy = false;
        setShared(LIMITS, { agents: merged, used, onlineAt: online ? now : old?.onlineAt ?? 0 });
        for (const alert of alerts) notify(alert);
      } catch (e) {
        console.error(`outlast: ${e?.message ?? e}`);
      }
      busy = false;
      cx.notify();
    });
  });
}

// ---- What to draw
export const figure = (left) => (left == null ? null : showsUsed() ? 100 - left : left);
export const figureText = (left) => (left == null ? "\u2014" : `${figure(left)}%`);
export const LOW = 10; // percent left
const OLD = 30 * 60_000; // a reading older than this is drawn dim

// "3d 23h", "1h 50m", "4m"
export function duration(ms) {
  const m = Math.max(0, Math.round(ms / 60_000)), h = Math.floor(m / 60), d = Math.floor(h / 24);
  const two = (a, x, b, y) => (b ? `${a}${x} ${b}${y}` : `${a}${x}`);
  return d ? two(d, "d", h % 24, "h") : h ? two(h, "h", m % 60, "m") : `${m}m`;
}

// What a window's pace comes to, in a sentence.
export function paceText(w, now) {
  const p = w.pace;
  if (!p) return null;
  if (p.state === "spent") return w.resets - now < 24 * 60 * 60_000 ? `Used up for another ${duration(w.resets - now)}` : `Used up until ${when(w.resets, now, duration)}`;
  if (p.state === "soon") return "Too soon to tell the pace";
  if (p.state === "again") return "Measuring the pace again since the reset";
  if (p.state === "short") return `At this pace, runs out ${when(p.out, now, duration)}, ${duration(w.resets - p.out)} before it resets`;
  return `At this pace, about ${figureText(Math.round(100 - p.end))} ${showsUsed() ? "used" : "left"} when it resets`;
}
// "runs out Fri", "runs out in 2h"
export const riskText = (risk, now) => `runs out ${when(risk.out, now, (ms) => duration(ms).split(" ")[0]).replace(/^(\w{3})\w*day$/, "$1")}`;

// → [{ id, name, left, resets, sub, risk, old ("Last updated 2h ago", or null), windows: [{ name, left, resets, pace }] }], the least left first.
// left, resets and sub are the tightest window's. A window past its reset has no reading.
// risk: { out, sub } of the window that runs out first before its reset, or null.
export function providers(now = Date.now()) {
  const agents = shared(LIMITS)?.agents ?? {};
  return AGENTS.filter((a) => a.limits && agents[a.id] && isShown(a.id)).map(({ id, name }) => {
    const a = agents[id];
    const windows = a.unlimited ? [{ name: "Unlimited plan", left: 100, resets: a.resets > now ? a.resets : null }]
      : a.windows.map((w) => {
        const over = w.resets != null && w.resets <= now;
        const pace = now - a.at > OLD ? null : paceOf(w, a.at, now);
        return { pace, name: w.group ? `${w.group} \u00b7 ${w.name}` : w.name, sub: w.group ?? "", left: over ? null : 100 - w.used, resets: over ? null : w.resets };
      });
    const tight = windows.reduce((x, y) => ((y.left ?? 101) < (x.left ?? 101) ? y : x));
    const risk = windows.filter((w) => w.pace?.state === "short").map((w) => ({ out: w.pace.out, sub: w.sub })).sort((x, y) => x.out - y.out)[0] ?? null;
    const old = !a.unlimited && now - a.at > OLD ? `Last updated ${duration(now - a.at)} ago` : null;
    return { id, name, old, risk, left: tight.left, resets: tight.resets, sub: tight.sub ?? "", windows };
  }).sort((a, b) => (a.left ?? 101) - (b.left ?? 101));
}
export const emptyText = () => (AGENTS.every((a) => !a.limits || !isShown(a.id)) ? "Limits hidden" : isBusy() ? "Reading limits\u2026" : "No usage reading yet");
