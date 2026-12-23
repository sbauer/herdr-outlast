// Outlast for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// The bar along the bottom: "Remaining" or "Used", then each agent's tightest limit.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, openOverlay, props, settings, theme } from "herdr";
import { LOW, agentIcon, duration, emptyText, figureText, follow, freshen, isBusy, providers, refresh, showsUsed } from "./usage.js";
import { Popup, WIDTH, popupHeight } from "./popup.js";
import { Details } from "./details.js";
import { keepHistory } from "./history.js";

const BAR = 30; // the block's height in the layout

function openPopup() {
  freshen();
  // Over the bar's left end. The spot is in window pixels, the size follows zoom.
  const zoom = Number(settings()?.zoom) || 1, height = popupHeight();
  const view = globalThis.window?.viewport_size?.().height ?? 820;
  openOverlay({ mod: "outlast", kind: "popup", width: WIDTH, height, props: { role: "popup", height },
    at: { x: 8, y: Math.max(8, view - (BAR + height + 6) * zoom) } });
}

export default class UsageBar extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.role === "popup") this.page = new Popup(p.overlay, p.height ?? popupHeight(), cx);
    else if (p.overlay) this.page = new Details(p.overlay, p.height, cx); // also from the command palette
    else if (!checking()) this.timers = [follow(cx), keepHistory(cx)];
  }

  close() {
    this.page?.close();
    this.timers?.forEach((timer) => timer.cancel());
  }

  render() {
    if (this.page) return this.page.render();
    const t = theme(), now = Date.now(), list = providers(now);
    const el = h_flex().id("outlast").size_full().px(16).gap(16).items_center().text_size(12).cursor_pointer()
      .border_t(1).border_color(t.border).on_click(openPopup);
    el.child(div().flex_none().text_color(t.dim).child(!list.length ? emptyText() : showsUsed() ? "Used" : "Remaining"));
    for (const p of list) {
      el.child(h_flex().id(`outlast-${p.id}`).flex_none().gap(6).items_center()
        .tooltip([p.name, ...p.windows.map((w) => `${w.name}: ${figureText(w.left)}${w.resets ? `, resets in ${duration(w.resets - now)}` : ""}`), ...(p.old ? [p.old] : [])].join("\n"))
        .child(agentIcon(p.id, 14))
        .child(div().font_medium().text_color(p.left == null || p.old ? t.dim : p.left <= LOW ? t.blocked : t.foreground).child(figureText(p.left))));
    }
    const icon = isBusy() ? svg("mods/workspace-chrome/spinner.svg").size(12).spin(900) : svg("mods/outlast/refresh.svg").size(12);
    return el.child(div().id("outlast-refresh").size(20).flex_none().flex().items_center().justify_center().rounded(5)
      .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("Refresh usage")
      .on_click((_e, cx) => { cx.stop_propagation(); refresh(); cx.notify(); }).child(icon));
  }
}
