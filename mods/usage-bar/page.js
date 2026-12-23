// Usage Bar for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// What the popup and the details dialog share: refresh, meters and the Left / Used switch.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { figure, isBusy, refresh, setShowsUsed, showsUsed } from "./usage.js";

export const glyph = (name, size) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();

// Two or more choices, one of them current.
export function segmented(t, id, items, current, choose, size = 11.5) {
  return h_flex().flex_none().p(2).gap(2).rounded(7).border(1).border_color(t.border)
    .children(items.map(([value, label]) => {
      const on = value === current;
      return div().id(`${id}-${label.toLowerCase()}`).px(size).py(2).rounded(5).text_size(size).cursor_pointer()
        .role("button").accessibility_label(label)
        .text_color(on ? t.foreground : t.muted).when(on, (d) => d.bg(t.hover))
        .when(!on, (d) => d.hover((s) => s.text_color(t.foreground)))
        .on_click((_e, cx) => { choose(value, cx); cx.notify(); }).child(label);
    }));
}

export class Page {
  constructor(overlay, cx) {
    this.overlay = overlay;
    this.focus = cx.focus_handle();
    this.focus.focus();
    this.timer = cx.timer.every(5_000, (cx) => cx.notify()); // the times to reset
  }

  close() { this.timer.cancel(); }

  refresh(cx) {
    refresh();
    cx.notify();
  }

  button(t, id, label, child, action) {
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer()
      .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(label)
      .on_click((_e, cx) => action(cx)).child(child);
  }

  meter(t, left, width, h = 5) {
    const track = div().relative().h(h).flex_none().rounded(h / 2).bg(t.hover);
    return (width ? track.w(width) : track.w_full())
      .child(div().absolute().left(0).top(0).h_full().w(`${figure(left) ?? 0}%`).rounded(h / 2).bg(t.muted));
  }

  // A full-width meter with a mark where even use would be. `even` is percent used.
  marked(t, left, even) {
    const el = div().relative().w_full().child(this.meter(t, left));
    if (even == null) return el;
    return el.child(div().absolute().top(-3).left(`${figure(100 - even)}%`).w(6).h(11).ml(-3).flex().justify_center().bg(t.popover)
      .child(div().w(2).h(11).rounded(1).bg(t.foreground)));
  }

  // Left | Used, for every limit here and in the bar.
  figures(t) {
    return segmented(t, "usage-figures", [[false, "Left"], [true, "Used"]], showsUsed(), (used) => setShowsUsed(used)).mr(4);
  }

  refreshIcon(t, id, busy = isBusy()) {
    return this.button(t, id, busy ? "Refreshing usage" : "Refresh usage",
      busy ? glyph("spinner", 13).spin(900) : svg("mods/usage-bar/refresh.svg").size(13), (cx) => this.refresh(cx));
  }
}
