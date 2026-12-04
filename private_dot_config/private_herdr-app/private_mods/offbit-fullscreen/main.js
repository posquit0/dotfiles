import { View, div } from "gpui-kit";
import { closeOverlay, focused, openOverlay, props, theme } from "herdr";

let fullscreenOverlay = null;

export default class FullscreenTerminal extends View {
  init(_props, cx) {
    const { overlay, fullscreen } = props() ?? {};
    if (!overlay) return;
    if (fullscreen) {
      this.overlay = overlay;
      fullscreenOverlay = overlay;
      return;
    }

    const focus = focused();
    const terminal = focus?.shown ?? focus?.terminal;
    cx.timer.after(0, () => {
      closeOverlay(overlay);
      if (fullscreenOverlay) {
        closeOverlay(fullscreenOverlay);
      } else if (terminal) {
        openOverlay({
          kind: "dialog", frame: "none", width: 1, height: 1,
          layout: {
            type: "column", background: theme().background.slice(0, 7),
            children: [
              { type: "block", content: { terminal } },
              { type: "block", size: { px: 24 }, content: { mod: "offbit-fullscreen", props: { fullscreen: true } } },
            ],
          },
        });
      }
    });
  }

  close() {
    if (this.overlay === fullscreenOverlay) fullscreenOverlay = null;
  }

  render() {
    if (!props()?.fullscreen) return div();
    const t = theme();
    return div().size_full().flex().items_center().justify_center()
      .bg(t.accent).text_color(t.accent_foreground).text_size(12).font_semibold()
      .child("SUPER ZOOM MODE");
  }
}
