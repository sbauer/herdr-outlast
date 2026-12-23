// Usage Bar for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// Whether a limit lasts until it resets, if you keep using it as you have so far.
const HOUR = 3_600_000, DAY = 24 * HOUR;
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ENOUGH = 0.1; // the share of a window to measure before saying anything
const DROP = 5; // points: a smaller fall is a correction, not a reset
const SAME = 5 * 60_000; // two readings of one reset time can differ a little

// When a window began, from its name: "Week", "Month", "5h", "3d".
function began(name, resets) {
  if (name === "Week") return resets - 7 * DAY;
  if (name === "Month") { const d = new Date(resets); d.setUTCMonth(d.getUTCMonth() - 1); return d.getTime(); }
  const m = /^(\d+)([hd])$/.exec(name);
  return m ? resets - m[1] * (m[2] === "h" ? HOUR : DAY) : null;
}

// An agent's new reading, with `from: { at, used }` on each window that was reset before its
// time: its use fell but its reset time stayed. The pace is measured from there. `told`, that its
// alert was sent, stays until either kind of reset.
export function track(old, agent) {
  const windows = agent.windows.map((w) => {
    const was = old?.windows.find((x) => x.name === w.name && x.group === w.group);
    if (!was || w.resets == null || !(Math.abs(w.resets - was.resets) < SAME)) return w;
    if (was.used - w.used >= DROP) return { ...w, from: { at: agent.at, used: w.used } };
    return { ...w, ...(was.from && { from: was.from }), ...(was.told && { told: true }) };
  });
  return { ...agent, windows };
}

// → { found, agent }: the windows with `low` percent or less left that no alert was sent for, and
// the agent with those marked `told`.
export function tell(agent, low, now) {
  const found = agent.windows.filter((w) => w.resets > now && 100 - w.used <= low && !w.told);
  return { found, agent: { ...agent, windows: agent.windows.map((w) => (found.includes(w) ? { ...w, told: true } : w)) } };
}

// A window read at `at` → null, or { state, even, out, end }.
// state: "short" runs out at `out`, before the reset. "fine" has `end` percent used at the reset.
//        "soon" and "again" (after an early reset) are too new to tell. "spent" is used up.
// even: the percent that would be used by now if it were to last exactly until the reset.
export function paceOf(w, at, now) {
  if (w.resets == null || w.resets <= now) return null;
  if (w.used >= 100) return { state: "spent" };
  const start = began(w.name, w.resets);
  if (start == null) return null;
  const from = w.from ?? { at: start, used: 0 }, passed = at - from.at;
  if (passed < ENOUGH * (w.resets - start)) return { state: w.from ? "again" : "soon" };
  const rate = (w.used - from.used) / passed;
  const even = from.used + (100 - from.used) * (now - from.at) / (w.resets - from.at);
  const out = at + (100 - w.used) / rate; // Infinity when nothing was used
  if (out < w.resets) return { state: "short", even, out: Math.max(out, now) };
  return { state: "fine", even, end: w.used + rate * (w.resets - at) };
}

// "in 2h 10m", "Friday", or "Jan 9" when that is a week or more away.
export function when(time, now, duration) {
  if (time - now < DAY) return `in ${duration(time - now)}`;
  const d = new Date(time);
  return time - now < 6 * DAY ? DAYS[d.getDay()] : `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
