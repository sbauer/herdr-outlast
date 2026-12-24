// Outlast for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// A year of days in columns of weeks. It imports nothing, so the tests run it in Node.
const YEAR = 365;

// The last 365 days by the calendar, today included.
export function yearStarts(now) {
  const t = new Date(now);
  return Array.from({ length: YEAR }, (_, i) => new Date(t.getFullYear(), t.getMonth(), t.getDate() - (YEAR - 1 - i)));
}

// Where a day is drawn. Weeks start on Sunday, so the first column may start part way down.
export function placeOf(starts, i) {
  const at = starts[0].getDay() + i;
  return { column: Math.floor(at / 7), row: at % 7 };
}
// The day at a column and row, or null.
export function dayAt(starts, column, row) {
  const i = column * 7 + row - starts[0].getDay();
  return column >= 0 && row >= 0 && row < 7 && i >= 0 && i < starts.length ? i : null;
}

// The day an arrow key moves to, starting from today: up and down by a day, left and right by a
// week. It stays put at either end. Null for any other key.
export function dayFrom(i, key, count) {
  const by = { up: -1, down: 1, left: -7, right: 7 }[key];
  if (!by) return null;
  if (i === null) return count - 1;
  return i + by >= 0 && i + by < count ? i + by : i;
}

// Each day's level: null before the first day with any use, 0 for none, then 1 to 4 by quarter of
// your own active days, so one huge day doesn't wash out the rest.
// `used` says which days had any use, where a total can't: one with no known price.
export function digest(totals, used = totals) {
  const active = totals.filter((v) => v > 0).sort((a, b) => a - b), first = used.findIndex((v) => v > 0);
  const quarter = (q) => active[Math.floor(q * active.length)];
  const cuts = [quarter(0.25), quarter(0.5), quarter(0.75)];
  return { first, active: used.filter((v) => v > 0).length,
    levels: totals.map((v, i) => (first < 0 || i < first ? null : v > 0 ? 1 + cuts.filter((c) => v >= c).length : 0)) };
}
