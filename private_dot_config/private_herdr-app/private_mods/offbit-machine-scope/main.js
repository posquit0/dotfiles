import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, machines, shared, setShared, theme, settings, nextCommand } from "herdr";
import { SCOPE_KEY, machineNames, selectedMachine, cycleScope, machineLabel, swipeDirection } from "./scope.js";

export default class MachineScope extends View {
  init(_props, cx) {
    this.width = 268;
    this.motion = null;
    this.motionId = 0;
    this.swipe = { acc: 0, at: 0, direction: 0, switched: false };
    // All sidebar mods send their wheel events here so a gesture stays one gesture
    // even when the pointer crosses from one section into another.
    this.commandTask = cx.spawn(async commandCx => {
      for (;;) {
        let command;
        try { command = await nextCommand(); } catch { break; }
        if (!command.startsWith("scroll-")) continue;
        let event;
        try { event = JSON.parse(command.slice(7)); } catch { continue; }
        this.scroll(event, commandCx, event.at);
        commandCx.notify();
      }
    });
  }

  scroll(event, cx, at = Date.now()) {
    const direction = swipeDirection(this.swipe, event, at);
    if (direction) this.cycle(direction, cx);
  }

  close() {
    this.commandTask?.cancel();
    this.motionTimer?.cancel();
  }

  cycle(direction, cx) {
    const names = machineNames(spaces(), machines());
    if (!this.motion) {
      const choices = [undefined, ...names];
      this.motion = { choices, start: choices.indexOf(selectedMachine(shared(SCOPE_KEY), names)), step: 0 };
    }
    this.motion.step += direction;
    setShared(SCOPE_KEY, cycleScope(shared(SCOPE_KEY), names, direction));
    this.motionTimer?.cancel();
    // Only discard the offscreen pages after native motion settles; no frame timer.
    this.motionTimer = cx.timer.after(280, timerCx => {
      this.motion = null;
      this.motionId += 1;
      timerCx.notify();
    });
  }

  render() {
    const t = theme();
    const names = machineNames(spaces(), machines());
    const scope = shared(SCOPE_KEY);
    const machine = selectedMachine(scope, names);
    if (scope && machine === undefined) setShared(SCOPE_KEY, null);
    const label = machineLabel(machine);
    const compact = this.width < 160;
    const pageWidth = Math.max(1, this.width - (compact ? 36 : 80));
    const choices = this.motion?.choices ?? [undefined, ...names];
    const start = this.motion?.start ?? choices.indexOf(machine);
    const step = this.motion?.step ?? 0;
    const pages = [];
    for (let i = Math.min(0, step) - 1; i <= Math.max(0, step) + 1; i++) {
      const pageMachine = choices[((start + i) % choices.length + choices.length) % choices.length];
      pages.push(h_flex().absolute().left(i * pageWidth).top(0).w(pageWidth).h_full()
        .gap(7).items_center().justify_center().text_color(t.foreground)
        .child(svg(`mods/workspace-chrome/${pageMachine === undefined ? "layers" : pageMachine === null ? "monitor" : "server"}.svg`).size(14).flex_none())
        .when(!compact, el => el.child(div().min_w(0).truncate().text_size(12).font_semibold().child(machineLabel(pageMachine)))));
    }
    const arrow = (direction, icon) => div().id(`machine-scope-${direction < 0 ? "prev" : "next"}`)
      .size(compact ? 16 : 24).flex_none().flex().items_center().justify_center().rounded(5)
      .text_color(t.muted).cursor_pointer().hover(style => style.bg(t.hover).text_color(t.foreground))
      .tooltip(direction < 0 ? "Previous machine scope" : "Next machine scope")
      .on_click((_event, cx) => this.cycle(direction, cx))
      .child(svg(`mods/workspace-chrome/chevron-${icon}.svg`).size(12));
    return h_flex().id("machine-scope").size_full().px(compact ? 2 : 10).gap(compact ? 0 : 6)
      .items_center().bg(t.chrome).border_t(2).border_color(t.input)
      .tooltip(`Machine scope: ${label} · Swipe left/right anywhere in the sidebar · All → Local${names.slice(1).map(name => ` → ${name}`).join("")} → All`)
      .on_size_change((size, cx) => {
        const width = size.width / (Number(settings().zoom) || 1);
        if (Math.abs(this.width - width) >= 1) { this.width = width; cx.notify(); }
      })
      .on_scroll_wheel((event, cx) => {
        this.scroll(event, cx);
        if (Math.abs((event.delta_lines ?? event.delta).x) > Math.abs((event.delta_lines ?? event.delta).y) * 1.25) cx.stop_propagation();
      })
      .child(arrow(-1, "left"))
      .child(div().flex_1().min_w(0).h(24).relative().overflow_hidden()
        .child(div().id(`machine-scope-track-${this.motionId}`).absolute().left(-step * pageWidth).top(0).w(pageWidth).h_full()
          .transition("left", { duration: 240, easing: "ease-out" }).children(pages)))
      .child(arrow(1, "right"));
  }
}
