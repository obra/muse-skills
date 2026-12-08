// What the host's URL fragment tells a widget, read once on load: the size
// class to lay out for, and the light or dark the host picked. Imported by
// ./index.ts, so any widget built from the kit gets it.

export type WidgetSize = "small" | "medium" | "large" | "watch" | "watch_round";

const params = new URLSearchParams(window.location.hash.slice(1));

/** The size class for the box the page actually has, so a layout chosen from
 *  it is right even when the host's `hatch_size` is approximate. Watch sizes
 *  can't be told from the box, so the host's word is taken for those. */
export function measureWidgetSize(): WidgetSize {
  const requested = params.get("hatch_size");
  if (requested === "watch" || requested === "watch_round") return requested;
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (width <= 0 || height <= 0) {
    return requested === "medium" || requested === "large" ? requested : "small";
  }
  if (width < 250) return "small";
  return height / width < 0.7 ? "medium" : "large";
}

// The host's light or dark, which widget.css follows rather than the device
// setting.
if (params.get("hatch_view") === "widget") {
  const scheme = params.get("hatch_theme");
  if (scheme === "light" || scheme === "dark") document.documentElement.dataset.hatchColorScheme = scheme;
}
