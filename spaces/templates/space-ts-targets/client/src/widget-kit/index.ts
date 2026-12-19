// Widget kit: the default way to build this artifact's widget.
//
// A widget sits on a home screen or a watch beside other widgets, often as a
// picture the host took of this page. The kit gives it a shared shape (32px
// corners, a 12px margin with 16px at the top, clear of the iOS widget's menu
// button, and 40px fully rounded buttons), type roles and colors,
// so it only has to supply content. Containers (photos, panels, buttons) sit
// at the 12px margin, and what is inside them sits further in: text is always
// 24px from the widget's edge, and 24px inside a photo that runs off the
// edges. Keep that when you compose your own:
//
//   <WidgetFrame>            the root: fills the box, keeps the margin, never scrolls
//     <Glance … />           one value with its supporting lines and its level
//     <Progress … />         a number toward a goal
//     <List … />             a few rows in order
//     <Status … />           a state and since when
//     <Prompt … />           a question or offer
//     <Gallery … />          a title and a few pictures
//   </WidgetFrame>
//
// and PhotoWithDetail, which puts a photo of what the widget is about beside or
// above any of them, or any other detail:
//
//   <WidgetFrame>
//     <PhotoWithDetail photo={{ src, alt, title, subtitle }}>
//       <Glance … />         or <List … />, a paragraph, a chart
//     </PhotoWithDetail>
//   </WidgetFrame>
//
// Its `bleed` runs the photo off the widget's edges: "side" off the three on
// its side, "full" off all four, with the title and detail over it in white.
// Use "full" when the photo is the point (a place, a dish, a person). Give
// the layout inside the same title as the photo's `title`: the kit shows the
// name once, on the photo where it shows and in the layout where it drops.
//
// Pick the layout from what the widget says, fill its slots, and stop. The
// layouts already use the sizes and colors below, so don't restate them or
// branch on size. Slots that matter at every size:
//
//   format   how numbers read; money is { style: "currency", currency } with
//            the currency code the Space's data uses
//   rows, bars or trend   the second thing a medium or large widget shows (the
//            next items, this week by day with zeros for empty days, a recent
//            line); without one, the large size has nothing to add
//   rows, List's items   one ListItem per row, { id, title, detail?, done? }:
//            `id` is a string, and `detail` is the short text at the end of
//            the row, such as a time or an amount
//   tone     a level's color: ok, warn, alert (and neutral for ordinary
//            readings in a chart); only when the data has a level
//
// Colors. The page is transparent and the host paints the widget's standard
// surface, light or dark. The widget draws in its Space's own colors: text,
// secondary text, lines, and the accent for marks and the primary button all
// come from the Space's theme, so a widget looks like its Space without
// naming a color. `<WidgetFrame surface>` paints the Space's own surface
// behind it, for a design that needs one. Buttons take a role, not a color:
// the primary is the action, the secondary the way to pass.
//
// Icons. Every icon slot (a layout's `icon`, Glance's `noteIcon`, an Action's
// `icon`) takes a glyph from `@space/icons` when the Space's template has
// icons, as the Muse template does: import it by name, `import { PlantGlyph }
// from "@space/icons"`, and pass `icon={PlantGlyph}`; the kit paints it at its
// size in the text's color. Without `@space/icons` (the base template), pass
// an element such as an inline <svg>, or leave the slot empty.
//
// Buttons. Tapping the widget opens the Space. Action, Actions and the
// layouts' `action` and `actions` slots are for a widget the builder guidance
// allows controls on; leave them out otherwise. Where they are allowed and a
// familiar icon says an action unmistakably (CheckGlyph for done or OK,
// XGlyph for cancel, PlusGlyph for add), use it alone:
// `<Action icon={…} iconOnly label="…" … />`, a 40px round button named by
// its label, in the words of the Space's own action.
//
// Text on a photo. Media and PhotoWithDetail put a photo's name, and a
// full-bleed photo's content, on a gradient scrim in white. When you set text
// on a photo yourself, do the same: give the photo's box `position:
// relative` and put the text in `<div className="widget-scrim">…</div>`, a
// caption box along the photo's bottom (`data-edge="top"` for its top) with
// the gradient behind it.
//
// Read layouts.tsx for each layout's slots and what it shows at each size, and
// primitives.tsx for the parts (Value, Ring, Bar, Bars, Sparkline, Rows, Media,
// Pill, Tag, Note, RelativeTime, Action, Actions) to compose inside
// <WidgetFrame> when no layout fits. Sizes go by Tailwind's names with
// Hatch's values, the scale the Muse theme and @hatch/muse-ui use: corners
// rounded-3xl (32, the widget), rounded-xl (20, a container at the margin) and
// rounded-md (12, small pictures side by side); spacing on Tailwind's 4px
// step, spacing-3 (12) for the margin and spacing-6 (24) for text from the
// edge; type text-5xl, text-3xl, text-lg, text-base, text-sm, text-xs, with
// Hatch's footnote (13) and caption-2 (11, the smallest). widget.css sets that
// scale for the widget view, so Tailwind classes in a widget match the kit.
// The kit's type roles are classes on it: widget-value-large (text-5xl),
// widget-value (text-3xl), widget-stat (title-2-medium, 22), widget-prompt
// (text-lg), widget-title and widget-lead (text-base), widget-message (15),
// widget-body and widget-subtitle (text-sm), widget-note and widget-name
// (footnote), widget-caption (text-xs) and widget-eyebrow (caption-2), with
// widget-dim and widget-tertiary for secondary text. Text against the
// widget's edge takes `widget-text`, which sets it spacing-3 further in than
// pictures and buttons, to clear the corner.
//
// A widget that needs its own look can leave the layouts, or the whole kit,
// behind; it still fills the box without scrolling and uses real <button>s
// and links for anything tappable.

import "./widget.css";
import "./host";

export { WidgetArea, WidgetFrame, useWidgetBox, useWidgetHeight, useWidgetSize } from "./WidgetFrame";
export type { WidgetBox } from "./WidgetFrame";
export { Gallery, Glance, List, PhotoWithDetail, Progress, Prompt, Status } from "./layouts";
export type { GalleryItem, WidgetPhoto } from "./layouts";
export {
  Action,
  Actions,
  Bar,
  Bars,
  formatNumber,
  Glyph,
  Media,
  Note,
  Pill,
  Placeholder,
  RelativeTime,
  Ring,
  Rows,
  Sparkline,
  Tag,
  Value,
} from "./primitives";
export type { BarPoint, ListItem, Tone, ValueFormat, WidgetIcon } from "./primitives";
export type { WidgetSize } from "./host";
