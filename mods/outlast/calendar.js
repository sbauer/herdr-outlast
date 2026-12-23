// Outlast for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// A square per day for a year, stronger with more use, with the pointer's day read out.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings } from "herdr";
import { colorOf, shade } from "./chart.js";
import { dayAt, digest, placeOf } from "./days.js";
import { MONTHS } from "./pace.js";

// From little to much. Checked for contrast and even steps. No agent has this color.
const SHADES = { dark: ["#5546a8", "#7565d6", "#9d90ee", "#cdc6fb"], light: ["#a89cf0", "#8474dd", "#6050bd", "#3d3089"] };
const LEFT = 32, TOP = 18, CELL = 10, STEP = 13, TIP = 200, HEIGHT = TOP + 7 * STEP;
const sum = (list) => list.reduce((a, b) => a + b, 0);

export class Calendar {
  constructor() { this.hover = null; }

  square(t, level) {
    const el = div().size(CELL).rounded(2);
    if (level === null) return el.border(1).border_color(t.border);
    return el.bg(level ? SHADES[shade()][level - 1] : t.hover);
  }

  graph(t, starts, levels) {
    const el = div().id("usage-year").relative().w_full().h(HEIGHT).flex_none();
    const word = (text) => div().absolute().text_size(11).text_color(t.dim).whitespace_nowrap().child(text);
    ["Mon", "Wed", "Fri"].forEach((name, i) => el.child(word(name).left(0).top(TOP + (2 * i + 1) * STEP - 3)));
    levels.forEach((level, i) => {
      const { column, row } = placeOf(starts, i), x = LEFT + column * STEP;
      if (starts[i].getDate() === 1 && column < 51) el.child(word(MONTHS[starts[i].getMonth()]).left(x).top(0));
      el.child(this.square(t, level).absolute().left(x).top(TOP + row * STEP));
      if (i === this.hover) el.child(div().absolute().left(x - 2).top(TOP + row * STEP - 2).size(CELL + 4).rounded(4).border(1.5).border_color(t.foreground));
    });
    return el.on_mouse_move((e, cx) => {
      const zoom = Number(settings()?.zoom) || 1, at = e.local_position ?? { x: 0, y: 0 };
      const next = dayAt(starts, Math.floor((at.x / zoom - LEFT) / STEP), Math.floor((at.y / zoom - TOP) / STEP));
      if (next !== this.hover) { this.hover = next; cx.notify(); }
    }).on_hover((over, cx) => { if (!over && this.hover !== null) { this.hover = null; cx.notify(); } });
  }

  // Over the graph, so it hides no days.
  tip(t, { starts, series, title, say, used, unpriced }, total, level) {
    const i = this.hover, value = level === null ? "No history" : total > 0 ? say(total) : unpriced[i] > 0 ? "No known price" : used[i] > 0 ? say(0) : "Nothing";
    const { column } = placeOf(starts, this.hover), x = LEFT + column * STEP;
    const el = v_flex().absolute().bottom(HEIGHT + 2).left(Math.max(0, Math.min(x - TIP / 2, LEFT + 53 * STEP - TIP))).w(TIP).px(10).py(8).gap(5).rounded(7)
      .border(1).border_color(t.border).bg(t.raised).text_size(11.5)
      .child(h_flex().child(div().flex_1().text_color(t.muted).child(title(this.hover)))
        .child(div().font_semibold().child(value)));
    const parts = series.map((s) => ({ ...s, value: s.values[this.hover] })).filter((s) => s.value > 0).sort((a, b) => b.value - a.value);
    return el.children(parts.map((s) => h_flex().gap(7).items_center().child(div().w(10).h(2).flex_none().bg(colorOf(s.id)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(s.name))
      .child(div().flex_none().font_medium().child(say(s.value)))));
  }

  // series: [{ id, name, values }], a value per day of `starts`. `used` and `unpriced`: each day's
  // tokens, and those with no known price.
  render(t, { starts, series, title, say, used, unpriced, without }) {
    const totals = starts.map((_, i) => sum(series.map((s) => s.values[i]))), days = digest(totals, used);
    if (this.hover >= starts.length) this.hover = null;
    const graph = this.graph(t, starts, days.levels);
    if (this.hover !== null) graph.child(this.tip(t, { starts, series, title, say, used, unpriced }, totals[this.hover], days.levels[this.hover]));
    // The rule is a box of its own: a border would be drawn over the read-out.
    return v_flex().flex_none().gap(10).child(div().h(1).mb(2).bg(t.border))
      .child(h_flex().gap(4).items_center().text_size(11).text_color(t.dim)
        .child(h_flex().flex_1().gap(6).items_center().text_size(12)
          .child(div().text_color(t.muted).child(days.first > 0 ? `Since ${title(days.first).split(", ")[1]}` : "Past year"))
          .child(div().font_medium().text_color(t.foreground).child(sum(totals) === 0 && sum(unpriced) > 0 ? "No known price" : say(sum(totals))))
          .child(div().child(`\u00b7 ${days.active} active ${days.active === 1 ? "day" : "days"}${without}`)))
        .child(div().mr(4).child("Less")).children([0, 1, 2, 3, 4].map((level) => this.square(t, level).flex_none())).child(div().ml(4).child("More")))
      .child(graph);
  }
}
