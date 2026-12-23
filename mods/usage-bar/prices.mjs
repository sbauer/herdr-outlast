// Usage Bar for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// API prices in dollars per million tokens: [input, cached input, output, cache write, 1h cache write].
// `long` holds the prices of a request with more input than `over`. From the vendors' price pages,
// 2026-12-23. After a change, raise VERSION so saved history is priced again.
export const VERSION = 1;

const openai = (input, cached, output, write) => ({ p: [input, cached, output, write, write], over: 272_000,
  long: [input * 2, cached * 2, output * 1.5, write * 2, write * 2] });
const claude = (input, cached, output) => ({ p: [input, cached, output, input * 1.25, input * 2] });
const gemini = (input, cached, output) => ({ p: [input, cached, output, input, input] });

const PRICES = {
  "claude-fable-5-2": claude(8, 0.2, 40),
  "claude-fable-5-1": claude(10, 0.25, 50),
  "claude-fable-5": claude(10, 1, 50),
  "claude-opus-5-6": claude(4, 0.2, 20),
  "claude-opus-5-5": claude(4, 0.2, 20),
  "claude-opus-5": claude(5, 0.5, 25),
  "claude-opus-4-8": claude(5, 0.5, 25),
  "claude-opus-4-7": claude(5, 0.5, 25),
  "claude-opus-4-6": claude(5, 0.5, 25),
  "claude-opus-4-5": claude(5, 0.5, 25),
  "claude-sonnet-5-6": claude(2, 0.1, 10),
  "claude-sonnet-5-5": claude(2, 0.1, 10),
  "claude-sonnet-5": claude(2, 0.2, 10),
  "claude-sonnet-4-6": claude(3, 0.3, 15),
  "claude-sonnet-4-5": claude(3, 0.3, 15),
  "claude-haiku-5-5": { ...claude(0.1, 0.01, 0.5), over: 100_000, long: claude(0.5, 0.05, 2.5).p },
  "claude-haiku-4-5": claude(1, 0.1, 5),
  "gpt-6.3-astra": openai(8, 0.4, 40, 10),
  "gpt-6.2-astra": openai(8, 0.4, 40, 10),
  "gpt-6-astra": openai(10, 1, 50, 12.5),
  "gpt-6.2-sol": openai(2, 0.1, 10, 2.5),
  "gpt-6.1-sol": openai(2, 0.1, 10, 2.5),
  "gpt-6-sol": openai(2, 0.2, 10, 2.5),
  "gpt-6.1-terra": openai(1, 0.05, 5, 1.25),
  "gpt-6-luna": openai(0.1, 0.01, 0.5, 0.125),
  "gpt-5.6-sol": openai(5, 0.5, 30, 6.25),
  "gpt-5.6-terra": openai(2, 0.2, 12, 2.5),
  "gpt-5.6-luna": openai(0.2, 0.02, 1.2, 0.25),
  "gpt-5.5": openai(5, 0.5, 30, 5),
  "gpt-5.4": openai(2.5, 0.25, 15, 2.5),
  // Codex's own reviewer has no public price. Taken as a small model's.
  "codex-auto-review": openai(0.2, 0.02, 1.2, 0.25),
  "gemini-4-carbon": gemini(4, 0.2, 20),
  "gemini-4-neon": gemini(3, 0.15, 15),
  "gemini-4-hydrogen": gemini(1.5, 0.075, 7.5),
  "gemini-helium": gemini(1.5, 0.075, 7.5),
};

// "claude-opus-5.5", "claude-haiku-4-5-20251001" and "gemini-4-neon-high" name models listed above.
export function priceOf(model) {
  let name = String(model ?? "").toLowerCase().replace(/^.*\//, "");
  if (name.startsWith("claude-")) name = name.replaceAll(".", "-").replace(/-20\d{6}$/, "");
  if (name.startsWith("gemini-")) name = name.replace(/-(none|low|medium|high|xhigh|max)$/, "").replace(/-tiered$/, "");
  return Object.hasOwn(PRICES, name) ? PRICES[name] : null;
}

// t: { in (not cached), out, cr (cached), cw, cw1h (the part of cw kept an hour) } of one request.
export function costOf(model, t) {
  const price = priceOf(model);
  if (!price) return null;
  const p = price.long && t.in + t.cr + t.cw > price.over ? price.long : price.p;
  const hour = t.cw1h ?? 0;
  return (t.in * p[0] + t.cr * p[1] + t.out * p[2] + (t.cw - hour) * p[3] + hour * p[4]) / 1e6;
}
