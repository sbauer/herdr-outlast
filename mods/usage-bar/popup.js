// Usage Bar for Herdr. Copyright 2026 Shane Bauer. Apache-2.0.
// The popup over the bar: a row per agent, its limits one click deeper, and the settings.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, theme } from "herdr";
import { LOW, agentIcon, duration, emptyText, figureText, isAlerting, isOnline, isShown, paceText, providers, riskText, setAlerting, setOnline, setShown, usedAgents } from "./usage.js";
import { Page, glyph } from "./page.js";
import { openDetails } from "./details.js";

export const WIDTH = 420;
const HEAD = 46, ROW = 44, LINK = 42, PAD = 6;
const RULE = 11; // the line in Settings, with the space around it
// Tall enough for the list of agents and for Settings: a switch per agent and two more.
export const popupHeight = () => HEAD + 2 * PAD + 3
  + Math.max(Math.max(2, providers().length) * ROW + 2 * LINK, (usedAgents().length + 2) * ROW + RULE);

export class Popup extends Page {
  constructor(overlay, height, cx) {
    super(overlay, cx);
    this.height = height; // fixed, so every page ends at the bar
    this.open = null; // the provider whose limits are shown
    this.settings = false; // the settings page
  }

  back(cx) {
    this.open = null;
    this.settings = false;
    cx.notify();
  }

  go(action) {
    closeOverlay(this.overlay);
    action();
  }

  head(t, p) {
    const inner = Boolean(p) || this.settings;
    const el = h_flex().h(HEAD).flex_none().pl(inner ? 8 : 16).pr(10).gap(6).items_center().border_b(1).border_color(t.border);
    if (inner) el.child(this.button(t, "usage-back", "Back", glyph("chevron-left", 15), (cx) => this.back(cx)));
    if (this.settings) return el.child(div().text_size(13.5).font_semibold().child("Settings"));
    el.child(div().flex_1().min_w(0).truncate().text_size(13.5).font_semibold().child(p ? p.name : "Usage"))
      .child(this.figures(t));
    return el.child(this.refreshIcon(t, "usage-popup-refresh"));
  }

  row(t, p, now) {
    return h_flex().id(`usage-popup-${p.id}`).h(ROW).flex_none().px(16).gap(10).items_center().cursor_pointer()
      .hover((s) => s.bg(t.hover)).when(Boolean(p.old), (d) => d.tooltip(p.old)).on_click((_e, cx) => { this.open = p.id; cx.notify(); })
      .child(div().size(24).flex_none().flex().items_center().justify_center().rounded(6).border(1).border_color(t.border)
        .child(agentIcon(p.id, 14)))
      .child(div().flex_1().min_w(0).truncate().text_size(13).font_medium().child(p.name))
      .child(h_flex().flex_none().gap(8).text_size(11.5).text_color(t.muted)
        .when(Boolean(p.risk), (d) => d.child(div().text_color(t.working).child(riskText(p.risk, now))))
        .when(!p.risk && p.resets != null, (d) => d.child(div().child(duration(p.resets - now))))
        .when(Boolean(p.risk?.sub ?? p.sub), (d) => d.child(div().child(p.risk?.sub ?? p.sub))))
      .child(this.meter(t, p.left, 36))
      .child(div().w(38).flex_none().text_right().text_size(13).font_medium().text_color(p.left == null || p.old ? t.dim : t.foreground)
        .child(figureText(p.left)))
      .child(glyph("chevron-right", 13).text_color(t.dim));
  }

  limit(t, id, { name, left, resets, pace }, text, now) {
    return v_flex().id(id).flex_none().px(16).py(9).gap(7)
      .child(h_flex().items_center().gap(8)
        .child(div().flex_1().min_w(0).truncate().text_size(13).child(name))
        .when(resets != null, (d) => d.child(div().flex_none().text_size(11.5).text_color(t.muted).child(`resets in ${duration(resets - now)}`)))
        .child(div().w(38).flex_none().text_right().text_size(13).font_medium().child(figureText(left))))
      .child(this.marked(t, left, pace?.even))
      .when(Boolean(text), (d) => d.child(div().text_size(11.5)
        .text_color({ short: t.working, spent: t.blocked }[pace?.state] ?? t.muted).child(text)));
  }

  option(t, id, icon, name, detail, on, action) {
    return h_flex().id(id).h(ROW).flex_none().px(16).gap(10).items_center().cursor_pointer()
      .role("switch").accessibility_label(`${name}, ${on ? "on" : "off"}`)
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { action(); cx.notify(); })
      .when(Boolean(icon), (d) => d.child(agentIcon(icon, 15)))
      .child(v_flex().flex_1().min_w(0).child(div().text_size(13).child(name))
        .when(Boolean(detail), (d) => d.child(div().truncate().text_size(11).text_color(t.dim).child(detail))))
      .child(h_flex().w(30).h(17).p(2).flex_none().rounded(8.5).items_center().bg(on ? t.accent : t.input)
        .when(on, (d) => d.justify_end())
        .child(div().size(13).rounded(6.5).bg(on ? t.accent_foreground : t.foreground)));
  }

  options(t, body) {
    for (const { id, name } of usedAgents()) {
      const on = isShown(id);
      body.child(this.option(t, `usage-show-${id}`, id, name, "", on, () => setShown(id, !on)));
    }
    const online = isOnline(), alerts = isAlerting();
    return body.child(div().h(1).flex_none().mx(16).my(5).bg(t.border))
      .child(this.option(t, "usage-alerts", null, "Low limit alerts", `Once, when a limit has ${LOW}% left`, alerts, () => setAlerting(!alerts)))
      .child(this.option(t, "usage-online", null, "Check limits online", "Asks the Claude, Codex and Antigravity CLIs", online, () => setOnline(!online)));
  }

  link(t, id, label, action) {
    return h_flex().id(id).h(LINK).flex_none().px(16).items_center().cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => action(cx))
      .child(div().flex_1().text_size(13).child(label)).child(glyph("chevron-right", 13).text_color(t.dim));
  }

  render() {
    const t = theme(), now = Date.now(), list = providers(now);
    const p = list.find((x) => x.id === this.open) ?? null;
    const body = v_flex().id("usage-popup-body").flex_1().min_h(0).py(PAD).overflow_y_scroll();
    if (this.settings) this.options(t, body);
    else if (p) {
      p.windows.forEach((w, i) => body.child(this.limit(t, `usage-limit-${i}`, w, paceText(w, now), now)));
      if (p.windows.some((w) => w.pace?.even != null)) body.child(h_flex().flex_none().px(16).py(6).gap(8).items_center().text_size(11).text_color(t.muted)
        .child(div().w(2).h(11).flex_none().rounded(1).bg(t.foreground)).child("Where even use would put you now"));
    }
    else for (const x of list) body.child(this.row(t, x, now));
    if (!list.length && !this.settings) body.child(div().px(16).py(12).text_size(12.5).text_color(t.dim)
      .child(emptyText()));
    return v_flex().w_full().h(this.height).bg(t.popover).text_color(t.foreground).track_focus(this.focus)
      .on_key_down((e, cx) => {
        if (e.key === "escape" && (this.open || this.settings)) { cx.stop_propagation(); this.back(cx); }
        if (e.key === "r") { cx.stop_propagation(); this.refresh(cx); }
      })
      .child(this.head(t, p))
      .child(body)
      .when(!this.settings, (el) => el.child(v_flex().flex_none().border_t(1).border_color(t.border)
        .child(this.link(t, "usage-details", "Usage details", () => this.go(openDetails)))
        .child(this.link(t, "usage-settings", "Settings", (cx) => { this.settings = true; cx.notify(); }))));
  }
}
