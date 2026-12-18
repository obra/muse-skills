/// <reference lib="dom" />
// Target views: the extra captures the one-shot audit takes when a Space
// declares device targets beyond phone and desktop (`space.json` `targets`).
// Each view loads the same page with the URL fragment a host sends, at that
// device's size, and measures what does not fit. The capture itself lives in
// playwright-audit.ts beside the other passes; this module holds the specs and
// the in-page measurement so both the audit and the probe share them.

export type TargetViewName =
  | "tv"
  | "charm"
  | "display_glasses"
  | "widget-small"
  | "widget-medium"
  | "widget-large";

export const TARGET_VIEW_NAMES: readonly TargetViewName[] = [
  "tv",
  "charm",
  "display_glasses",
  "widget-small",
  "widget-medium",
  "widget-large",
];

export type ColorScheme = "dark" | "light";

export interface TargetViewSpec {
  name: TargetViewName;
  viewport: { width: number; height: number };
  /** Fragment the host sends, without the leading `#`. */
  hash: string;
  colorScheme: ColorScheme;
  /** The surface a host paints behind a widget, which shows through a
   *  transparent page; null for views that own their whole screen (TV, Charm). */
  backdrop: string | null;
  /** Content inside this inset from each edge is safe (the TV overscan margin). */
  inset: { x: number; y: number };
  /** The screen's corner radius in CSS px: content past the rounded corners
   *  counts as outside (the Charm's squircle). 0 for square views. */
  cornerRadius: number;
  /** TV views start with a focused control for the D-pad. */
  checkFocus: boolean;
  fileName: string;
}

const TV_VIEWPORT = { width: 960, height: 540 } as const;
const CHARM_VIEWPORT = { width: 480, height: 480 } as const;
const CHARM_CORNER_RADIUS = 144;
// What a home-screen host paints behind a widget in each mode.
const WIDGET_BACKDROPS: Record<ColorScheme, string> = { light: "#ffffff", dark: "#1c1c1e" };
const WIDGET_VIEWPORTS = {
  "widget-small": { size: "small", width: 168, height: 168 },
  "widget-medium": { size: "medium", width: 360, height: 168 },
  "widget-large": { size: "large", width: 360, height: 360 },
} as const;

/** A Space-declared widget id, as the catalog accepts it; anything else falls
 *  back to the default widget. */
export function normalizeWidgetId(raw: string | null | undefined): string {
  const id = (raw ?? "").trim();
  return /^[a-z0-9_-]{1,64}$/.test(id) ? id : "default";
}

/** A view's label in reports: its name, plus the mode when it is dark. */
export function targetViewLabel(spec: Pick<TargetViewSpec, "name" | "colorScheme">): string {
  return isWidgetView(spec.name) && spec.colorScheme === "dark" ? `${spec.name}-dark` : spec.name;
}

/** Widget views share one layout across sizes and render in light and dark. */
export function isWidgetView(name: TargetViewName): boolean {
  return name.startsWith("widget-");
}

export function targetViewSpec(
  name: TargetViewName,
  widgetId: string,
  colorScheme: ColorScheme = "light",
): TargetViewSpec {
  if (name === "tv") {
    return {
      name,
      viewport: { ...TV_VIEWPORT },
      hash: "hatch_target=tv&hatch_theme=dark",
      colorScheme: "dark",
      backdrop: null,
      inset: { x: Math.round(TV_VIEWPORT.width * 0.05), y: Math.round(TV_VIEWPORT.height * 0.05) },
      cornerRadius: 0,
      checkFocus: true,
      fileName: "screenshot-tv.png",
    };
  }
  if (name === "charm") {
    return {
      name,
      viewport: { ...CHARM_VIEWPORT },
      hash: "hatch_target=charm&hatch_theme=dark",
      colorScheme: "dark",
      backdrop: null,
      inset: { x: 0, y: 0 },
      cornerRadius: CHARM_CORNER_RADIUS,
      checkFocus: false,
      fileName: "screenshot-charm.png",
    };
  }
  if (name === "display_glasses") {
    return {
      name,
      viewport: { width: 600, height: 600 },
      hash: "hatch_target=display_glasses&hatch_theme=dark",
      colorScheme: "dark",
      backdrop: null,
      inset: { x: 0, y: 0 },
      cornerRadius: 0,
      checkFocus: true,
      fileName: "screenshot-display_glasses.png",
    };
  }
  const widget = WIDGET_VIEWPORTS[name];
  const params = new URLSearchParams({
    hatch_view: "widget",
    hatch_widget: normalizeWidgetId(widgetId),
    hatch_size: widget.size,
    hatch_theme: colorScheme,
  });
  const spec = {
    name,
    viewport: { width: widget.width, height: widget.height },
    hash: params.toString(),
    colorScheme,
    backdrop: WIDGET_BACKDROPS[colorScheme],
    inset: { x: 0, y: 0 },
    cornerRadius: 0,
    checkFocus: false,
  };
  return { ...spec, fileName: `screenshot-${targetViewLabel(spec)}.png` };
}

/** The views a Space's declared targets ask for, in capture order. */
export function targetViewSpecs(targets: readonly string[], widgetId: string): TargetViewSpec[] {
  const specs: TargetViewSpec[] = [];
  if (targets.includes("tv")) specs.push(targetViewSpec("tv", widgetId));
  if (targets.includes("charm")) specs.push(targetViewSpec("charm", widgetId));
  if (targets.includes("display_glasses")) specs.push(targetViewSpec("display_glasses", widgetId));
  if (targets.includes("widget")) {
    for (const scheme of ["light", "dark"] as const) {
      for (const name of ["widget-small", "widget-medium", "widget-large"] as const) {
        specs.push(targetViewSpec(name, widgetId, scheme));
      }
    }
  }
  return specs;
}

export interface OutsideNode {
  selector: string;
  text: string;
}

export interface LowContrastNode extends OutsideNode {
  /** WCAG contrast ratio of the text against what is behind it. */
  ratio: number;
}

export interface SmallTextNode extends OutsideNode {
  /** The computed font size, in CSS px. */
  px: number;
}

/** The smallest text a widget may set: the platforms' smallest widget style. */
export const WIDGET_MIN_FONT_PX = 11;

export interface TargetViewMeasure {
  requires_starting_focus?: boolean;
  /** How far the document scrolls past the view, in CSS px (0 when it fits). */
  scroll_x_px: number;
  scroll_y_px: number;
  /** Visible text and controls that sit past the safe area (cut off, or in
   *  the TV overscan margin). Capped. */
  outside: OutsideNode[];
  /** The focused control on load, or null when no eligible control is focused. */
  focused: string | null;
  /** Widget views: text that reads below 3:1 against what is behind it, the
   *  host's surface where the page is transparent. Capped. */
  low_contrast: LowContrastNode[];
  /** Widget views: the page paints its own opaque background over the host's
   *  surface (`selector #rrggbb`), or null when it stays transparent. */
  opaque_background: string | null;
  /** Widget views: how many visible controls (buttons, links, fields) the view
   *  has, and the first few. Tapping a widget opens its Space, so a widget
   *  needs few or none. */
  control_count: number;
  controls: OutsideNode[];
  /** Widget views: visible text set smaller than WIDGET_MIN_FONT_PX. Capped. */
  small_text: SmallTextNode[];
}

export interface TargetViewReport extends TargetViewMeasure {
  name: TargetViewName;
  color_scheme: ColorScheme;
  width: number;
  height: number;
  screenshot_path: string | null;
  /** Text runs the walk measured as visibly cut off. */
  clipped: unknown[];
  error: string | null;
}

export const OUTSIDE_LIMIT = 6;

/** Runs in the page before measuring: paints the host's surface behind the
 *  page, where a transparent widget shows it. It sits under the body and the
 *  SDK root, so a page that paints its own background still covers it. */
export function paintHostBackdrop(color: string): void {
  const style = document.createElement("style");
  style.id = "hatch-audit-host-backdrop";
  style.textContent = `html::before{content:"";position:fixed;inset:0;z-index:-2147483647;pointer-events:none;background:${color}}`;
  document.head.append(style);
}

/** Runs in the page. Self-contained: Playwright serializes it. */
export function measureTargetView(args: {
  displayGlasses: boolean;
  inset: { x: number; y: number };
  cornerRadius: number;
  checkFocus: boolean;
  limit: number;
  backdrop: string | null;
  /** WIDGET_MIN_FONT_PX, passed in because this function runs in the page. */
  minFontPx: number;
}): TargetViewMeasure {
  const doc = document.documentElement;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const slack = 2;
  // Full-stack Spaces scroll inside the SDK root, not the document, so take
  // the larger overflow of the two.
  const root = document.querySelector("[data-generated-space-root]");
  const overflow = (content: number, box: number): number => {
    const px = Math.round(content - box);
    return px > slack ? px : 0;
  };
  const scroll_x_px = Math.max(
    overflow(doc.scrollWidth, vw),
    root ? overflow(root.scrollWidth, root.clientWidth) : 0,
  );
  const scroll_y_px = Math.max(
    overflow(doc.scrollHeight, vh),
    root ? overflow(root.scrollHeight, root.clientHeight) : 0,
  );
  const left = args.inset.x - slack;
  const top = args.inset.y - slack;
  const right = vw - args.inset.x + slack;
  const bottom = vh - args.inset.y + slack;

  const describe = (el: Element): string => {
    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : "";
    const cls =
      typeof el.className === "string" && el.className.trim()
        ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}`
        : "";
    return `${tag}${id}${cls}`.slice(0, 80);
  };
  const visible = (el: Element): boolean => {
    const style = window.getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05;
  };
  const radius = args.cornerRadius;
  const pastCorner = (x: number, y: number): boolean => {
    if (radius <= 0) return false;
    const cx = Math.min(Math.max(x, radius), vw - radius);
    const cy = Math.min(Math.max(y, radius), vh - radius);
    return Math.hypot(x - cx, y - cy) > radius + slack;
  };
  const isOutside = (rect: DOMRect): boolean =>
    rect.width > 0 &&
    rect.height > 0 &&
    (rect.left < left ||
      rect.top < top ||
      rect.right > right ||
      rect.bottom > bottom ||
      pastCorner(rect.left, rect.top) ||
      pastCorner(rect.right, rect.top) ||
      pastCorner(rect.left, rect.bottom) ||
      pastCorner(rect.right, rect.bottom));

  const outside: OutsideNode[] = [];
  const seen = new Set<Element>();
  const walker = document.createTreeWalker(document.body ?? doc, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node && outside.length < args.limit; node = walker.nextNode()) {
    const text = (node.textContent ?? "").trim();
    const parent = node.parentElement;
    if (!text || !parent || seen.has(parent) || !visible(parent)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    if (isOutside(range.getBoundingClientRect())) {
      seen.add(parent);
      outside.push({ selector: describe(parent), text: text.slice(0, 60) });
    }
  }
  const controlSelector = "button, a[href], input, select, textarea, [tabindex]";
  const controls = Array.from(document.querySelectorAll(controlSelector));
  for (const el of controls) {
    if (outside.length >= args.limit) break;
    if (seen.has(el) || !visible(el)) continue;
    if (isOutside(el.getBoundingClientRect())) {
      seen.add(el);
      const label = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim();
      outside.push({ selector: describe(el), text: label.slice(0, 60) });
    }
  }

  let requires_starting_focus: boolean | undefined;
  let focused: string | null = null;
  if (args.checkFocus) {
    const active = document.activeElement;
    const isVisibleControl = (element: Element): boolean => {
      const rect = element.getBoundingClientRect();
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        !isOutside(rect) &&
        !element.matches(':disabled, input[type="hidden"]') &&
        !element.closest('[inert], [aria-disabled="true"], [aria-hidden="true"]') &&
        element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      );
    };
    if (args.displayGlasses) {
      requires_starting_focus = controls.some(isVisibleControl);
    }
    if (
      active &&
      active !== document.body &&
      active !== doc &&
      (!args.displayGlasses || (active.matches(controlSelector) && isVisibleControl(active)))
    ) {
      const label = (active.getAttribute("aria-label") ?? active.textContent ?? "").trim();
      focused = `${describe(active)}${label ? ` "${label.slice(0, 40)}"` : ""}`;
    }
  }
  let low_contrast: LowContrastNode[] = [];
  let opaque_background: string | null = null;
  let control_count = 0;
  const controls_seen: OutsideNode[] = [];
  const small_text: SmallTextNode[] = [];
  if (args.backdrop !== null) {
    const inView = (rect: DOMRect): boolean =>
      rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 && rect.left < vw && rect.top < vh;
    const tappable = document.querySelectorAll(
      'button, a[href], [role="button"], [role="link"], input:not([type="hidden"]), select, textarea',
    );
    for (const el of Array.from(tappable)) {
      // A control nested in another (a button inside a link) is one target.
      if (!visible(el) || !inView(el.getBoundingClientRect()) || el.parentElement?.closest('button, a[href], [role="button"], [role="link"]')) continue;
      control_count += 1;
      if (controls_seen.length < args.limit) {
        const label = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim();
        controls_seen.push({ selector: describe(el), text: label.slice(0, 60) });
      }
    }
    const sized = new Set<Element>();
    const runs = document.createTreeWalker(document.body ?? doc, NodeFilter.SHOW_TEXT);
    for (let node = runs.nextNode(); node && small_text.length < args.limit; node = runs.nextNode()) {
      const text = (node.textContent ?? "").trim();
      const parent = node.parentElement;
      if (!text || !parent || sized.has(parent) || !visible(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (!inView(range.getBoundingClientRect())) continue;
      const px = Number.parseFloat(window.getComputedStyle(parent).fontSize);
      if (Number.isFinite(px) && px < args.minFontPx - 0.25) {
        sized.add(parent);
        small_text.push({ selector: describe(parent), text: text.slice(0, 60), px: Math.round(px * 10) / 10 });
      }
    }
    // Resolve any CSS color (oklch, color-mix, named) to sRGB by painting it.
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const rgba = (color: string): [number, number, number, number] => {
      if (!ctx) return [0, 0, 0, 0];
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (
      top: [number, number, number, number],
      under: [number, number, number],
    ): [number, number, number] => [
      top[0] * top[3] + under[0] * (1 - top[3]),
      top[1] * top[3] + under[1] * (1 - top[3]),
      top[2] * top[3] + under[2] * (1 - top[3]),
    ];
    const luminance = ([r, g, b]: [number, number, number]): number => {
      const channel = (v: number): number => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const hex = ([r, g, b]: [number, number, number]): string =>
      `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
    const [br, bg, bb] = rgba(args.backdrop);
    const host: [number, number, number] = [br, bg, bb];

    // The page background: the page-level containers, or one element that
    // covers nearly the whole view.
    const area = vw * vh;
    const shells = [doc, document.body, root, document.querySelector(".hatch-space-root")];
    for (const el of shells) {
      if (!el || opaque_background) continue;
      const fill = rgba(window.getComputedStyle(el).backgroundColor);
      if (fill[3] >= 0.9) opaque_background = `${describe(el)} ${hex(over(fill, host))}`;
    }
    if (!opaque_background) {
      for (const el of Array.from(document.body?.querySelectorAll("*") ?? [])) {
        const rect = el.getBoundingClientRect();
        if (rect.width * rect.height < area * 0.9 || !visible(el)) continue;
        const fill = rgba(window.getComputedStyle(el).backgroundColor);
        if (fill[3] >= 0.9) {
          opaque_background = `${describe(el)} ${hex(over(fill, host))}`;
          break;
        }
      }
    }

    // What can sit behind an element: its painted ancestors composited over
    // the host's surface. A gradient contributes each of its color stops, so
    // a gradient card yields one candidate per stop; an image yields null,
    // since its pixels cannot be read here.
    const STOP = /(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|#[0-9a-f]{3,8}\b/gi;
    const behind = (el: Element): [number, number, number][] | null => {
      const layers: [number, number, number, number][][] = [];
      for (let node: Element | null = el; node; node = node.parentElement) {
        const style = window.getComputedStyle(node);
        const image = style.backgroundImage;
        if (image.includes("url(")) return null;
        const fill = rgba(style.backgroundColor);
        const stops = image === "none" ? [] : (image.match(STOP) ?? []).map(rgba);
        // Top to bottom: an element's gradient paints over its own color.
        if (stops.length > 0) layers.push(stops);
        if (fill[3] > 0) layers.push([fill]);
        if (fill[3] >= 0.99 || (stops.length > 0 && stops.every((stop) => stop[3] >= 0.99))) break;
      }
      let candidates: [number, number, number][] = [host];
      for (const layer of layers.reverse()) {
        candidates = candidates
          .flatMap((under) => layer.map((top) => over(top, under)))
          .slice(0, 16);
      }
      return candidates;
    };
    // Text drawn over an image, video, or canvas (a caption on a photo) has
    // pixels behind it the colors above cannot see, so it is not judged,
    // unless an opaque layer between the text and the media hides the media.
    // Geometric rather than hit-testing, which skips `pointer-events: none`.
    const media = Array.from(document.body?.querySelectorAll("*") ?? []).filter(
      (el) =>
        visible(el) &&
        (/^(img|video|canvas|picture|iframe|object|embed)$/i.test(el.tagName) ||
          window.getComputedStyle(el).backgroundImage.includes("url(")),
    );
    const overMedia = (el: Element, rect: DOMRect): boolean => {
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      return media.some((item) => {
        const box = item.getBoundingClientRect();
        if (x < box.left || x > box.right || y < box.top || y > box.bottom) return false;
        // Up from the text to the media or the ancestor that holds it: an
        // opaque layer on the way hides the media.
        for (
          let node: Element | null = el;
          node && node !== item && !node.contains(item);
          node = node.parentElement
        ) {
          if (rgba(window.getComputedStyle(node).backgroundColor)[3] >= 0.99) return false;
        }
        return true;
      });
    };
    const ratioOf = (ink: [number, number, number], back: [number, number, number]): number => {
      const [hi, lo] = [luminance(ink), luminance(back)].sort((a, b) => b - a) as [number, number];
      return (hi + 0.05) / (lo + 0.05);
    };
    const flagged = new Set<Element>();
    const texts = document.createTreeWalker(document.body ?? doc, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node && low_contrast.length < args.limit; node = texts.nextNode()) {
      const text = (node.textContent ?? "").trim();
      const parent = node.parentElement;
      if (!text || !parent || flagged.has(parent) || !visible(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || rect.bottom < 0 || rect.top > vh) continue;
      const style = window.getComputedStyle(parent);
      if (style.backgroundClip === "text" || style.getPropertyValue("-webkit-background-clip") === "text") continue;
      const backs = behind(parent);
      if (backs === null || overMedia(parent, rect)) continue;
      const color = rgba(style.color);
      // Flag only when the text fails against every candidate background,
      // so a gradient's light end does not condemn text on its dark end.
      const best = Math.max(...backs.map((back) => ratioOf(over(color, back), back)));
      const ratio = Math.round(best * 10) / 10;
      if (ratio < 3) {
        flagged.add(parent);
        low_contrast.push({ selector: describe(parent), text: text.slice(0, 60), ratio });
      }
    }
    low_contrast = low_contrast.slice(0, args.limit);
  }
  return {
    requires_starting_focus,
    scroll_x_px,
    scroll_y_px,
    outside,
    focused,
    low_contrast,
    opaque_background,
    control_count,
    controls: controls_seen,
    small_text,
  };
}
