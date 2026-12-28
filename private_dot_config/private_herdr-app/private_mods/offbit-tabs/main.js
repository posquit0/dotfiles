import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex, Popup, ScrollHandle } from "gpui-base";
import { spaces, panes, run, openOverlay, closeOverlay, props, checking, theme, window, shared, setShared, layout, settings } from "herdr";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// A tab Herdr named (unnamed, or after its program) follows its agent's live
// title, as the agents list does; a name the person gave stays.
function label(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

// Only the preview needs to redraw as the pointer moves. Popup paints beyond
// the tab strip without taking focus or putting a window over the drop target.
class DragPreview extends View {
  update(data) { this.data = data; }

  render() {
    if (!this.data) return div();
    const { x, y, name, icon, tint } = this.data, t = theme();
    const motion = { response: 80, damping: 1 };
    return Popup.new("tab-preview", div().size(1)).absolute().left(x + 14).top(y + 16)
      .spring("left", motion).spring("top", motion).anchor("top_left")
      .content(h_flex().h(33).px(12).gap(8).items_center().rounded(9).shadow_lg()
        .border_1().border_color(t.accent).bg(t.popover).text_color(t.foreground).text_size(13)
        .when(Boolean(icon), el => el.child(tint ? svg(icon).size(15).text_color(t.accent) : image(icon).size(15)))
        .child(div().max_w(190).truncate().child(name)));
  }
}

export default class Tabs extends View {
  init(_props, cx) {
    if (props()?.hidden) {
      this.menu = { ids: props().hidden, at: 0, focus: cx.focus_handle(), scroll: ScrollHandle.new() };
      this.menu.focus.focus();
      return;
    }
    this.pressed = null;
    this.preview = cx.new(DragPreview);
    // Shared values survive a restart, but a drag cannot.
    if (shared("offbit.tabDrag")) setShared("offbit.tabDrag", null);
    this.scroll = ScrollHandle.new();
    this.shown = [];
    this.widths = new Map();
    this.edges = { left: [], right: [] };
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}"); } catch { this.panels = {}; }
    if (!this.panels || typeof this.panels !== "object" || Array.isArray(this.panels)) this.panels = {};
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
  }

  clearDrag() {
    const press = this.pressed;
    this.pressed = null;
    if (press?.dragging && shared("offbit.tabDrag")) setShared("offbit.tabDrag", null);
  }

  close() { this.clearDrag(); }

  // Measure after native layout and scrolling settle, including the count buttons.
  measure(cx) {
    if (checking() || this.measuring) return;
    this.measuring = cx.timer.after(30, cx => {
      this.measuring = null;
      const next = this.hidden();
      if (JSON.stringify(next) !== JSON.stringify(this.edges)) {
        this.edges = next;
        cx.notify();
      }
    });
  }

  hidden() {
    const offset = this.scroll.offset().x, width = this.scroll.viewport_size().width;
    if (width <= 0) return { left: [], right: [] };
    const left = [], right = [];
    let x = 0;
    for (const tab of this.shown) {
      const w = this.widths.get(tab.id);
      if (w === undefined) return this.edges;
      if (x < offset - 1) left.unshift(tab.id);
      if (x + w > offset + width + 1) right.push(tab.id);
      x += w + 3; // Match the tab strip's gap.
    }
    return { left, right };
  }

  // One tab per wheel notch. A touchpad or smooth-scrolling mouse sends many
  // small events per gesture: a short swipe or one smoothed notch (about
  // 25 px) switches one tab, a longer swipe keeps going a tab per 60 px, at
  // most one every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe, now = Date.now();
    // Phases often arrive only as moves (a macOS touchpad included): a pause
    // or a turn starts a new gesture.
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // The side panel is remembered per space: switching shows that space's choice
  // (closed if it never had one), and opening or closing it records it.
  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  renderMenu(t) {
    const close = () => closeOverlay(props().overlay);
    const tabs = (spaces().find(s => s.active)?.tabs ?? []).filter(tab => this.menu.ids.includes(tab.id));
    const pick = tab => { close(); run("tab.select", { id: tab.id }); };
    this.menu.at = Math.min(this.menu.at, Math.max(0, tabs.length - 1));
    return v_flex().id("hidden-tabs").track_focus(this.menu.focus).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .when(tabs.length > 9, el => el.h(300).overflow_y_scrollbar().mode("hover").track_scroll(this.menu.scroll))
      .on_key_down((e, cx) => {
        if (e.key === "escape") close();
        else if ((e.key === "up" || e.key === "down") && tabs.length) {
          this.menu.at = (this.menu.at + (e.key === "down" ? 1 : tabs.length - 1)) % tabs.length;
          if (tabs.length > 9) this.menu.scroll.scroll_to_item(this.menu.at);
        } else if (e.key === "enter") { if (tabs[this.menu.at]) pick(tabs[this.menu.at]); }
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(tabs.map((tab, i) => {
        const lead = panes().find(p => p.tab === tab.id && p.program?.agent) ?? panes().find(p => p.tab === tab.id);
        const program = lead?.program;
        return h_flex().id(`hidden-tab-${tab.id}`).h(31).px(8).gap(9).rounded(7).items_center().flex_none()
          .text_color(t.foreground).when(i === this.menu.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
          .on_click(() => pick(tab))
          .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
          .child(div().flex_1().min_w(0).truncate().child(label(tab, lead)))
          .when(tab.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
          .when(tab.status === "blocked" || tab.status === "done", el => el.child(div().size(6).rounded(3).flex_none().bg(t[tab.status])));
      }));
  }

  render(cx) {
    const t = theme();
    if (this.menu) return this.renderMenu(t);
    const space = spaces().find(p => p.active);
    const shown = space?.tabs ?? [];
    this.shown = shown;
    const ids = new Set(shown.map(tab => tab.id));
    if (this.pressed && (this.pressed.tab.space !== space?.id || !ids.has(this.pressed.tab.id))) this.clearDrag();
    const dragging = this.pressed?.dragging && shared("offbit.tabDrag");
    for (const id of this.widths.keys()) if (!ids.has(id)) this.widths.delete(id);
    this.measure(cx);
    const active = shown.findIndex(tab => tab.active);
    const selected = shown[active]?.id;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, label, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    const item = (c, i) => {
      const lead = panes().find(p => p.tab === c.id && p.program?.agent) ?? panes().find(p => p.tab === c.id);
      const program = lead?.program;
      const name = label(c, lead);
      return h_flex().id(`tab-${c.id}`).h(29).px(10).gap(7).rounded(7).items_center().flex_none().text_size(12.8)
        // A rename or status dot on this or an earlier tab can push the active one out.
        .on_size_change(({ width }, cx) => {
          this.widths.set(c.id, width / settings().zoom);
          if (i <= active) this.scroll.scroll_to_item(active);
          this.measure(cx);
        })
        .border(1).border_color(c.active ? t.border : t.chrome).bg(c.active ? t.raised : t.chrome).text_color(c.active ? t.foreground : t.muted)
        .opacity(dragging?.id === c.id ? 0.35 : 1).transition("opacity", 100)
        .hover(s => s.bg(t.hover))
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          this.clearDrag();
          this.pressed = { tab: { id: c.id, space: space.id, machine: space.machine ?? null }, start: e.position,
            preview: { name, icon: program?.icon, tint: program?.tint }, zoom: settings().zoom };
          if (e.click_count === 2) run("tab.rename", { id: c.id });
        })
        .on_mouse_up("left", () => {
          if (!this.pressed) return;
          const from = this.pressed.tab.id;
          this.clearDrag();
          if (from !== c.id) run("tab.move", { id: from, index: i + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
        .when(c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .when(c.active, el => el.child(div().id(`close-${c.id}`).text_color(t.dim).on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))));
    };
    const root = layout(), sidebar = find(root, "sidebar"), w = window();
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(10, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 10;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    this.syncPanel(space, panel, body, enabled);
    const hiddenLeft = this.edges.left.filter(id => ids.has(id)), hiddenRight = this.edges.right.filter(id => ids.has(id));
    const more = (side, hidden) => button(`tabs-more-${side}`, side === "left" ? `‹ ${hidden.length}` : `${hidden.length} ›`,
      () => openOverlay({ mod: "offbit-tabs", kind: "popup", width: 240,
        height: Math.min(310, hidden.length * 31 + 10), props: { hidden } }))
      .w_auto().min_w(26).px(5).flex_none().cursor_pointer()
      .accessibility_label(`${hidden.length} more tabs`).tooltip(`${hidden.length} more tabs`);
    const panelButton = (id, label, icon) => {
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(`panel-${id}`).h(26).px(8).gap(5).flex_none().items_center().rounded(6)
        .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click(() => {
          if (on) run("layout.hide", { id: "panel" });
          else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
        }).child(svg(icon).size(14)).child(label);
    };
    return h_flex().relative().size_full().min_w(0).px(10).pl(lightsPadding).gap(3).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .on_window_mouse_move(e => {
        const press = this.pressed;
        if (!press) return;
        if (e.pressed_button !== "left") return this.clearDrag();
        if (!press.dragging && Math.hypot(e.position.x - press.start.x, e.position.y - press.start.y) < 4) return;
        const { x, y } = e.local_position;
        this.preview.set_props({ ...press.preview, x: Math.round(x / press.zoom), y: Math.round(y / press.zoom) });
        if (press.dragging) return;
        press.dragging = true;
        setShared("offbit.tabDrag", press.tab);
      })
      .on_window_mouse_up("left", (_e, cx) => {
        // Let the space row or tab consume this release before clearing it.
        const press = this.pressed;
        if (press) cx.timer.after(0, () => { if (this.pressed === press) this.clearDrag(); });
      })
      .on_scroll_wheel((e, cx) => { this.wheel(e); this.measure(cx); })
      .when(hiddenLeft.length > 0, el => el.child(more("left", hiddenLeft)))
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scroll().track_scroll(this.scroll)
        .on_size_change((_size, cx) => { if (active >= 0) this.scroll.scroll_to_item(active); this.measure(cx); })
        .children(shown.map(item)))
      .when(hiddenRight.length > 0, el => el.child(more("right", hiddenRight)))
      .child(button("tab-new", "+", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
      .when(enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
      .when(enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
      .when(dragging, el => el.child(this.preview))
      .when(w?.buttons, el => el.child(button("minimize", w.platform === "windows" ? svg("mods/tabs/win-min.svg").size(16) : "−", () => run("window.minimize")))
        .child(button("maximize", w.platform === "windows" ? svg(`mods/tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
        .child(button("close-window", w.platform === "windows" ? svg("mods/tabs/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close"))));
  }
}
