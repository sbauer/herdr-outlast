// Outlast for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// The details dialog: Limits, Usage (tokens) and Cost, the last two over a span you pick.
import { div } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { closeOverlay, openOverlay, settings, theme } from "herdr";
import { agentIcon, duration, emptyText, figureText, isBusy, isShown, providers } from "./usage.js";
import { Page, glyph, segmented } from "./page.js";
import { Chart, LEAST, colorOf } from "./chart.js";
import { Calendar } from "./calendar.js";
import { SPANS, YEAR, axisLabels, currentSpan, pointTitle, readHistory, setSpan, summarize } from "./history.js";

const WIDTH = 760, HEIGHT = 540;
const TABS = [["limits", "Limits"], ["usage", "Usage"], ["cost", "Cost"]];

export function openDetails() {
  const zoom = Number(settings()?.zoom) || 1;
  const height = Math.min(HEIGHT, Math.floor((globalThis.window?.viewport_size?.().height ?? 900) / zoom * 0.9));
  openOverlay({ mod: "outlast", kind: "dialog", width: WIDTH, height, props: { role: "details", height } });
}

// 412M, 5.1M, 28K
export function tokens(v) {
  for (const [unit, name] of [[1e9, "B"], [1e6, "M"], [1e3, "K"]]) {
    if (v < unit * 0.9995) continue;
    const n = v / unit;
    return `${n < 9.95 ? Math.round(n * 10) / 10 : Math.round(n)}${name}`;
  }
  return String(Math.round(v));
}
const grouped = (n, places) => n.toFixed(places).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export const dollars = (v) => (v > 0 && v < 0.005 ? "<$0.01" : `$${v >= 1000 ? grouped(v, 0) : v.toFixed(2)}`);
const dollarTick = (v) => `$${v >= 1000 ? grouped(v, 0) : Number(v.toFixed(2))}`;
const sum = (list) => list.reduce((a, b) => a + b, 0);

let last = null; // the history as read before, shown until it is read again

export class Details extends Page {
  constructor(overlay, height, cx) {
    super(overlay, cx);
    this.height = height ?? HEIGHT;
    this.tab = "limits";
    this.charts = { usage: new Chart(), cost: new Chart() };
    this.cuts = new Map();
    this.years = { usage: new Calendar(), cost: new Calendar() };
    this.scroll = ScrollHandle.new();
    this.load(cx);
  }

  close() {
    super.close();
    this.scroll.release();
  }

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    this.error = null;
    cx.spawn(async (cx) => {
      try { last = await readHistory(); }
      catch (e) { this.error = String(e?.message ?? e).split("\n")[0]; }
      this.loading = false;
      cx.notify();
    });
  }

  refresh(cx) {
    super.refresh(cx);
    this.load(cx);
  }

  limits(t, now) {
    const list = providers(now);
    const el = v_flex().id("usage-tab-limits").flex_1().min_h(0).px(20).py(6).overflow_y_scroll();
    if (!list.length) return el.child(this.note(t, emptyText()));
    list.forEach((p, i) => {
      el.child(v_flex().id(`usage-limits-${p.id}`).flex_none().py(14).gap(10).when(Boolean(p.old), (d) => d.tooltip(p.old)).when(i > 0, (d) => d.border_t(1).border_color(t.border))
        .child(h_flex().gap(8).items_center().child(agentIcon(p.id, 16)).child(div().text_size(13.5).font_semibold().child(p.name)))
        .children(p.windows.map((r) => h_flex().gap(14).items_center().text_size(12.5)
          .child(div().w(130).flex_none().truncate().text_color(t.muted).child(r.name))
          .child(div().flex_1().min_w(0).child(this.meter(t, r.left, null, 8)))
          .child(div().w(42).flex_none().text_right().font_medium().text_color(p.old ? t.dim : t.foreground).child(figureText(r.left)))
          .child(div().w(112).flex_none().text_right().text_size(11.5).text_color(t.dim)
            .child(r.resets == null ? "" : `resets in ${duration(r.resets - now)}`)))));
    });
    return el;
  }

  note(t, text) {
    return div().flex_1().min_h(LEAST).flex().items_center().justify_center().text_size(12.5).text_color(t.dim).child(text);
  }

  // The history cut to a span, once per reading.
  cut(span) {
    const id = `${span.id}|${last.at}`, kept = this.cuts.get(id);
    if (kept) return kept;
    if (this.cuts.size > 10) this.cuts.clear();
    const data = { id, ...summarize(last.rows, span.starts(last.at)) };
    this.cuts.set(id, data);
    return data;
  }

  // One tab over time: the total, a line per agent, each agent's total, and under them a year of
  // days, which stays where it is when the span changes. In a short window it scrolls.
  history(t, kind) {
    const el = v_flex().id(`usage-tab-${kind}`).flex_1().min_h(0).px(20).pt(16).pb(28).gap(12).overflow_y_scroll().track_scroll(this.scroll);
    if (!last) return el.child(this.note(t, this.error ?? "Reading your usage\u2026"));
    const cost = kind === "cost", say = cost ? dollars : tokens, span = currentSpan(), data = this.cut(span), year = this.cut(YEAR);
    const shown = (list) => list.filter((a) => isShown(a.id) && sum(a.tokens) + sum(a.cost ?? []) > 0);
    const seriesOf = (list) => list.filter((a) => !cost || a.cost).map((a) => ({ id: a.id, name: a.name, values: cost ? a.cost : a.tokens }));
    const agents = shown(data.agents), series = seriesOf(agents), days = shown(year.agents);
    el.child(h_flex().flex_none().items_center().child(h_flex().flex_1().gap(8).items_baseline()
      .child(div().text_size(22).font_semibold().child(agents.length && !series.length ? "\u2014" : say(sum(series.flatMap((s) => s.values)))))
      .child(div().text_size(12).text_color(t.muted).child(cost ? "at API prices, not what your plan charges" : "tokens")))
      .child(segmented(t, "usage-span", SPANS.map((s) => [s.id, s.id]), span.id, setSpan)));
    el.child(!agents.length ? this.note(t, `Nothing ran in the last ${span.name}`) : !series.length ? this.note(t, "No known price for these models")
      : this.charts[kind].render(t, `${kind}-${data.id}`, { labels: axisLabels(span, data.starts), title: (i) => pointTitle(span, data.starts[i]), series, say, axis: cost ? dollarTick : tokens }));
    this.yearAt = agents.length ? 3 : 2; // the year's place among these children
    if (agents.length) el.child(h_flex().flex_none().flex_wrap().gap(20).text_size(12).children(agents.map((a) => {
      const values = cost ? a.cost : a.tokens;
      return h_flex().gap(7).items_center()
        .child(div().w(12).h(2).flex_none().bg(values ? colorOf(a.id) : t.border))
        .child(div().text_color(t.muted).child(a.name))
        .child(div().font_medium().text_color(values ? t.foreground : t.dim).child(values ? say(sum(values)) : "no known price"));
    })));
    const partial = cost && days.some((a) => a.cost) ? days.filter((a) => sum(a.unpriced) > 0).map((a) => a.name) : [];
    const perDay = (key) => year.starts.map((_, i) => sum(days.map((a) => a[key][i])));
    el.child(this.years[kind].render(t, { starts: year.starts, series: seriesOf(days), title: (i) => pointTitle(YEAR, year.starts[i]), say,
      used: perDay("tokens"), unpriced: cost ? perDay("unpriced") : [],
      without: partial.length ? `, without ${partial.join(" and ")} models with no known price` : "" }));
    if (this.error) el.child(div().flex_none().text_size(11).text_color(t.blocked).child(`Couldn't refresh: ${this.error}`));
    return el;
  }

  render() {
    const t = theme(), busy = isBusy() || this.loading;
    return v_flex().w_full().h(this.height).bg(t.popover).text_color(t.foreground).track_focus(this.focus)
      .on_key_down((e, cx) => {
        const tab = TABS[Number(e.key) - 1]?.[0];
        if (tab) { cx.stop_propagation(); this.tab = tab; cx.notify(); }
        if (last && this.years[this.tab] && e.keystroke === e.key && this.years[this.tab].press(e.key, this.cut(YEAR).starts.length)) {
          cx.stop_propagation();
          this.scroll.scroll_to_item(this.yearAt);
          cx.notify();
        }
        if (e.key === "r") { cx.stop_propagation(); this.refresh(cx); }
      })
      .child(h_flex().h(54).flex_none().pl(20).pr(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(segmented(t, "usage-tab", TABS, this.tab, (tab) => { this.tab = tab; }, 12.5))
        .child(div().flex_1())
        .when(this.tab === "limits", (d) => d.child(this.figures(t)))
        .child(this.refreshIcon(t, "usage-details-refresh", busy))
        .child(this.button(t, "usage-details-close", "Close", glyph("x", 14), () => closeOverlay(this.overlay))))
      .child(this.tab === "limits" ? this.limits(t, Date.now()) : this.history(t, this.tab));
  }
}
