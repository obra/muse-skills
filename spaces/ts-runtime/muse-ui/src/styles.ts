/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
// Shared class names and safe-area geometry. Colors are the Muse template's
// semantic roles (bg-popover, text-foreground, bg-primary, ...), so components
// follow the shell's light/dark and accent and any color a Space pins. Type uses
// the Muse ramp (text-subheadline, text-title-3, ...). The Space's Tailwind
// build sees these strings through the `@source` line in the Muse theme.css.

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** One side's safe-area inset as CSS, with the SDK's variable first. */
function inset(side: "top" | "right" | "bottom" | "left"): string {
  return `var(--twsa-safe-area-inset-${side}, env(safe-area-inset-${side}, 0px))`;
}

// UM elevation shadows (Hatch --shadow-elevation-1, -2 and -3).
export const ELEVATION_1 =
  "shadow-[0_2px_8px_0_rgba(17,17,18,0.08),0_2px_16px_0_rgba(17,17,18,0.04)]";
export const ELEVATION_2 =
  "shadow-[0_4px_12px_0_rgba(17,17,18,0.12),0_6px_24px_0_rgba(17,17,18,0.08)]";
export const ELEVATION_3 =
  "shadow-[0_6px_16px_0_rgba(17,17,18,0.16),0_8px_32px_0_rgba(17,17,18,0.12)]";

/**
 * Hover and press for unfilled controls and rows: Hatch's translucent
 * fill-secondary-elevated (black 5%, white 12%), which shows on the page and
 * on popup surfaces alike, darkening a step on press (fill-secondary-elevated-pressed).
 */
export const HOVER_FILL =
  "not-data-disabled:hover:bg-foreground/5 not-data-disabled:active:bg-foreground/10 dark:not-data-disabled:hover:bg-foreground/12 dark:not-data-disabled:active:bg-foreground/18";
export const HIGHLIGHT_FILL =
  "data-highlighted:bg-foreground/5 dark:data-highlighted:bg-foreground/12";

/** Hover and press for controls that already have a fill (Hatch's filled action buttons). */
export const FILLED_HOVER =
  "not-data-disabled:hover:brightness-95 not-data-disabled:active:brightness-90 dark:not-data-disabled:hover:brightness-110 dark:not-data-disabled:active:brightness-95";

export const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Open and close transition shared by popups. */
export const POPUP_TRANSITION =
  "transition-[opacity,scale] duration-150 ease-out data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 data-ending-style:ease-in motion-reduce:transition-none";

/** Hatch's tooltip: the blur surface, caption-1 type, 8px corners. */
export const TOOLTIP =
  "z-60 w-fit max-w-64 rounded-[8px] bg-popover/80 px-2 py-1.5 text-caption-1 text-balance text-popover-foreground backdrop-blur-[60px] dark:bg-secondary/80 " +
  "shadow-[0_6px_16px_0_rgba(17,17,18,0.16),0_8px_32px_0_rgba(17,17,18,0.12)] origin-(--transform-origin) transition-[opacity,scale] duration-150 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none";

/** The translucent popup surface Menu draws (with its own corners), shared by Select's list and Popover. */
export const POPUP_SURFACE =
  "origin-(--transform-origin) bg-popover/80 text-popover-foreground outline-none backdrop-blur-[60px] dark:bg-secondary/80";

/** Hatch's elevated close button (IconButton `elevated`, 32px here): the blur fill and elevation 1. */
export const CLOSE_BUTTON =
  "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-popover/75 text-foreground backdrop-blur-[36px] dark:bg-secondary " +
  "shadow-[0_2px_8px_0_rgba(17,17,18,0.08),0_2px_16px_0_rgba(17,17,18,0.04)] not-data-disabled:hover:brightness-95 not-data-disabled:active:brightness-90 dark:not-data-disabled:hover:brightness-110 dark:not-data-disabled:active:brightness-95 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * A modal popup clips its own content. The corners need it, and so does the
 * Space audit: its probe takes a control's nearest clipping ancestor as what
 * clips it. While a modal is open that would otherwise be `body`, which the
 * scroll lock sets to `overflow: hidden` and which has no height in a Space,
 * so the popup's buttons were reported as cut off and could not be clicked by
 * name.
 */
export const MODAL_POPUP_CLIP = "overflow-hidden";

/** Dialog corners: 32px, or Hatch's squircle where the browser draws one. */
export const DIALOG_CORNERS =
  "rounded-[32px] supports-[corner-shape:squircle]:rounded-[64px] supports-[corner-shape:squircle]:[corner-shape:squircle]";

/** The dim layer behind Dialog, AlertDialog and Drawer. */
export const BACKDROP =
  "fixed inset-0 z-50 bg-black/10 transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none dark:bg-black/40";

export type SafeAreaInsets = { top: number; right: number; bottom: number; left: number };

export const NO_INSETS: SafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * The current safe-area insets in CSS pixels, measured through the same
 * variables the layout uses. Popups add them to their collision padding so a
 * menu never opens under the status bar or the home indicator.
 */
export function readSafeAreaInsets(): SafeAreaInsets {
  if (typeof document === "undefined" || document.body == null) return NO_INSETS;
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = [
    "position:fixed",
    "top:0",
    "left:0",
    "width:0",
    "height:0",
    "visibility:hidden",
    "pointer-events:none",
    `padding-top:${inset("top")}`,
    `padding-right:${inset("right")}`,
    `padding-bottom:${inset("bottom")}`,
    `padding-left:${inset("left")}`,
  ].join(";");
  document.body.appendChild(probe);
  const style = getComputedStyle(probe);
  const insets = {
    top: Number.parseFloat(style.paddingTop) || 0,
    right: Number.parseFloat(style.paddingRight) || 0,
    bottom: Number.parseFloat(style.paddingBottom) || 0,
    left: Number.parseFloat(style.paddingLeft) || 0,
  };
  probe.remove();
  return insets;
}
