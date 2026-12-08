/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import { createElement, type ReactElement } from "react";
import { Icon, type IconAccessibility, type IconAppearance, type IconGlyph } from "@hatch/space-sdk/icons";
import { cx } from "./styles.js";

/**
 * The box sizes the components give a glyph, as the Muse web app's
 * `HatchIcon` does: XMDS glyphs fill their viewBox edge to edge, so Hatch lays
 * out a `size` box and paints the glyph at round(size × 0.75), centered.
 */
export type GlyphBox = 16 | 20 | 24 | 28;

const BOX: Record<GlyphBox, string> = { 16: "size-4", 20: "size-5", 24: "size-6", 28: "size-7" };
// round(box × 0.75): 12, 15, 18 and 21px. The painted size comes from CSS
// width/height, which override the SVG's width/height attributes (the viewBox
// scales the paths), so the SDK is only ever asked for 16, 20 or 24 and a
// Space whose installed SDK predates free icon sizes still renders.
const PAINT: Record<GlyphBox, string> = { 16: "size-3", 20: "size-3.75", 24: "size-4.5", 28: "size-5.25" };
const SDK_SIZE: Record<GlyphBox, 16 | 20 | 24> = { 16: 16, 20: 20, 24: 24, 28: 24 };

/** What an `icon` prop takes from `@space/icons`: a glyph (`PlusGlyph`) or the icon component (`PlusIcon`). */
export type IconSource = IconGlyph | ((props: IconAppearance & IconAccessibility) => ReactElement);

/** A decorative glyph in its Hatch box. */
export function Glyph({
  glyph,
  box,
  className,
}: {
  glyph: IconSource;
  box: GlyphBox;
  className?: string;
}): ReactElement {
  return (
    <span aria-hidden="true" className={cx("inline-flex shrink-0 items-center justify-center", BOX[box], className)}>
      {typeof glyph === "function" ? (
        createElement(glyph, { size: SDK_SIZE[box], decorative: true, className: PAINT[box] })
      ) : (
        <Icon glyph={glyph} size={SDK_SIZE[box]} decorative className={PAINT[box]} />
      )}
    </span>
  );
}

/** A loading spinner in a glyph box, sized to the painted glyph. */
export function GlyphSpinner({ box, className }: { box: GlyphBox; className?: string }): ReactElement {
  return (
    <span aria-hidden="true" className={cx("inline-flex shrink-0 items-center justify-center", BOX[box], className)}>
      <span
        className={cx(
          "inline-block rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin",
          PAINT[box],
        )}
      />
    </span>
  );
}
