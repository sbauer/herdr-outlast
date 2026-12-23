// Outlast for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// Tokens and cost over time, per agent, on this computer.
import { setShared, shared } from "herdr";
import { AGENTS, collect } from "./usage.js";
import { yearStarts } from "./days.js";
import { DAYS as WEEKDAYS, MONTHS } from "./pace.js";

const HOUR = 3_600_000;
// By the calendar: a day with a clock change is not 24 hours long.
const steps = (now, days, hours) => {
  const t = new Date(now), out = [];
  for (let d = days - 1; d >= 0; d--) for (let h = 0; h < 24; h += hours) {
    const at = new Date(t.getFullYear(), t.getMonth(), t.getDate() - d, h);
    if (at.getTime() <= now) out.push(at);
  }
  return out;
};

// starts: when each point of the chart begins, the last one still running.
export const SPANS = [
  { id: "24h", name: "24 hours", step: "hour", starts: (now) => Array.from({ length: 24 }, (_, i) => new Date((Math.floor(now / HOUR) - 23 + i) * HOUR)) },
  { id: "3d", name: "3 days", step: "part", starts: (now) => steps(now, 3, 6) },
  { id: "7d", name: "7 days", step: "day", starts: (now) => steps(now, 7, 24) },
  { id: "30d", name: "30 days", step: "day", starts: (now) => steps(now, 30, 24) },
];
// Always drawn under the chart.
export const YEAR = { id: "year", step: "day", starts: yearStarts };
const SPAN = "outlast.span";
export const currentSpan = () => SPANS.find((s) => s.id === shared(SPAN)) ?? SPANS[2];
export const setSpan = (id) => setShared(SPAN, id);

const DAYS = WEEKDAYS.map((d) => d.slice(0, 3));
const clock = (h) => `${h % 12 || 12} ${h % 24 < 12 ? "AM" : "PM"}`;
const date = (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;

// The words under the chart, null where there is no room for any.
export function axisLabels(span, starts) {
  const last = starts.length - 1;
  if (span.step === "hour") return starts.map((d, i) => (i === last ? "Now" : (last - i) % 4 === 0 ? clock(d.getHours()) : null));
  if (span.step === "part") return starts.map((d, i) => (d.getHours() ? null : last - i < 4 ? "Today" : DAYS[d.getDay()]));
  if (starts.length > 7) return starts.map((d, i) => (i === last ? "Today" : (last - i) % 5 === 0 ? date(d) : null));
  return starts.map((d, i) => (i === last ? "Today" : DAYS[d.getDay()]));
}
// The words for one point: "Mon, Dec 21" and, below a day, its hours.
export function pointTitle(span, d) {
  const hours = { hour: 1, part: 6 }[span.step];
  return `${DAYS[d.getDay()]}, ${date(d)}${hours ? `, ${clock(d.getHours())} \u2013 ${clock(d.getHours() + hours)}` : ""}`;
}

// → { starts: [Date], agents: [{ id, name, tokens: [], cost: [] or null, unpriced: [] }] }
// `cost` is null for an agent with no known price, and `unpriced` has the tokens that had none.
export function summarize(rows, starts) {
  const agents = new Map(), empty = () => Array(starts.length).fill(0);
  for (const r of rows) {
    const i = starts.findLastIndex((d) => d.getTime() <= r.h);
    if (i < 0) continue;
    if (!agents.has(r.agent)) agents.set(r.agent, { tokens: empty(), cost: empty(), unpriced: empty(), priced: false });
    const a = agents.get(r.agent), tokens = r.in + r.out + r.cr + r.cw;
    a.tokens[i] += tokens;
    if (r.cost !== null) { a.cost[i] += r.cost; a.priced = true; }
    else a.unpriced[i] += tokens;
  }
  return { starts, agents: AGENTS.filter((a) => agents.has(a.id)).map(({ id, name }) => {
    const { priced, ...a } = agents.get(id);
    return { id, name, ...a, cost: priced ? a.cost : null };
  }) };
}

// Rows for the whole year, so a change of span reads nothing again.
export async function readHistory() {
  const { rows } = await collect(["history", "--days", "367"], 120_000);
  return { rows, at: Date.now() };
}

// Agents delete old sessions, Claude Code after 30 days. Reading saves what is new, so the bar
// does it once a day for those who never open the details.
const SAVED = "outlast.savedAt", DAY = 24 * HOUR;
export function keepHistory(cx) {
  let tried = 0;
  return cx.timer.every(60_000, (cx) => {
    const now = Date.now();
    if (now - (shared(SAVED) ?? 0) < DAY || now - tried < HOUR) return;
    tried = now;
    cx.spawn(async () => {
      try {
        await collect(["history", "--days", "1"], 120_000);
        setShared(SAVED, now);
      } catch (e) { console.error(`outlast: ${e?.message ?? e}`); }
    });
  });
}
