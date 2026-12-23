// Outlast for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// A line per agent over time, with the pointer's point read out.
import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { settings, theme } from "herdr";

// A color belongs to an agent, whichever others are drawn. Both sets are checked for contrast
// and color blindness, in this order.
const COLORS = {
  dark: { codex: "#338ced", claude: "#e76624", copilot: "#00a888", opencode: "#d28e05", agy: "#e24d8b" },
  light: { codex: "#1f74d6", claude: "#dc5c1a", copilot: "#00967a", opencode: "#b07a00", agy: "#d84a86" },
};
// "light" or "dark", by the color things are drawn on.
export function shade() {
  const [r, g, b] = String(theme().popover).match(/[0-9a-f]{2}/gi)?.map((x) => parseInt(x, 16)) ?? [];
  return 0.3 * r + 0.59 * g + 0.11 * b > 140 ? "light" : "dark";
}
export const colorOf = (id) => COLORS[shade()][id];

const LEFT = 52, RIGHT = 14, TOP = 10, BOTTOM = 24, TIP = 200;
export const LEAST = 150; // the least height it's drawn at

// A round top for the axis, in four steps or five.
export function niceMax(v) {
  if (!(v > 0)) return { max: 1, step: 1 };
  const raw = v / 4, unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * unit >= raw) * unit;
  return { max: Math.ceil(v / step - 1e-9) * step, step };
}

export class Chart {
  constructor() {
    this.size = null;
    this.hover = null;
    this.paths = new Map();
  }

  // Paths are made once for their data and size: a new one on every draw fills shared memory.
  path(key, build) {
    if (!this.paths.has(key)) {
      if (this.paths.size > 60) this.paths.clear();
      this.paths.set(key, build());
    }
    return this.paths.get(key);
  }

  // series: [{ id, name, values }], `labels` go under the points (null for none), `title` words a
  // point, `say` a value and `axis` a tick. `id` names the data: the same id, the same lines.
  render(t, id, { labels, title, series, say, axis }) {
    const count = labels.length;
    if (this.hover >= count) this.hover = null;
    const zoom = Number(settings()?.zoom) || 1;
    const box = div().id(`usage-chart-${id}`).relative().w_full().flex_1().min_h(LEAST).on_size_change((s, cx) => {
      const next = { w: Math.round(s.width / zoom), h: Math.round(s.height / zoom) };
      if (this.size?.w !== next.w || this.size?.h !== next.h) { this.size = next; cx.notify(); }
    });
    if (!this.size) return box;
    const { w, h } = this.size, x1 = w - RIGHT, y1 = h - BOTTOM;
    if (x1 - LEFT < 60 || y1 - TOP < 40) return box;
    const { max, step } = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
    const x = (i) => LEFT + (i / (count - 1)) * (x1 - LEFT);
    const y = (v) => y1 - (v / max) * (y1 - TOP);
    for (let v = 0; v <= max + step / 2; v += step) {
      box.child(div().absolute().left(LEFT).top(Math.round(y(v))).w(x1 - LEFT).h(1).bg(t.border))
        .child(div().absolute().left(0).top(y(v) - 8).w(LEFT - 8).text_right().text_size(11).text_color(t.dim).whitespace_nowrap().child(axis(v)));
    }
    labels.forEach((label, i) => label && box.child(div().absolute().left(x(i) - 24).top(y1 + 6).w(48).text_center().text_size(11)
      .text_color(i === this.hover ? t.foreground : t.dim).whitespace_nowrap().child(label)));
    if (this.hover !== null) box.child(div().absolute().left(Math.round(x(this.hover))).top(TOP).w(1).h(y1 - TOP).bg(t.muted));
    for (const s of series) {
      const line = this.path(`${id}|${s.id}|${w}|${h}|${max}`, () => {
        const b = PathBuilder.stroke(2).move_to(x(0), y(s.values[0]));
        for (let i = 1; i < count; i++) b.line_to(x(i), y(s.values[i]));
        return b.build();
      });
      box.child(window.paint_path(line, colorOf(s.id)).absolute().top(0).left(0).size_full());
    }
    const dot = this.hover ?? count - 1;
    for (const s of series) box.child(div().absolute().left(x(dot) - 6).top(y(s.values[dot]) - 6).size(12).rounded(6)
      .border(2).border_color(t.popover).bg(colorOf(s.id)));
    if (this.hover !== null) {
      const i = this.hover, left = x(i) + 10 + TIP > w;
      const tip = v_flex().absolute().top(TOP + 2).w(TIP).px(10).py(8).gap(5).rounded(7).border(1).border_color(t.border).bg(t.raised).text_size(11.5)
        .child(div().text_color(t.muted).child(title(i)));
      for (const s of [...series].sort((a, b) => b.values[i] - a.values[i])) {
        tip.child(h_flex().gap(7).items_center().child(div().w(10).h(2).flex_none().bg(colorOf(s.id)))
          .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(s.name))
          .child(div().flex_none().font_medium().child(say(s.values[i]))));
      }
      box.child(left ? tip.left(x(i) - TIP - 10) : tip.left(x(i) + 10));
    }
    return box.on_mouse_move((e, cx) => {
      const at = ((e.local_position?.x ?? 0) / zoom - LEFT) / (x1 - LEFT) * (count - 1);
      const next = Math.max(0, Math.min(count - 1, Math.round(at)));
      if (next !== this.hover) { this.hover = next; cx.notify(); }
    }).on_hover((over, cx) => { if (!over && this.hover !== null) { this.hover = null; cx.notify(); } });
  }
}
