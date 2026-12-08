// Layouts: one per kind of thing a widget shows. Each takes content in
// named slots and decides, from the size of its box, what to show and how
// large:
//
//   Glance     one value with its supporting lines: a count, an amount, a
//              reading and its level, a gate, a travel time
//   Progress   a number toward a goal: a ring, with a bar beside it when there
//              is room
//   List       a few rows in order: next up, top three, what's due
//   Status     a state and since when: open or closed, on or off, done or not
//   Prompt     a question or an offer with one or two buttons, under or beside
//              a picture
//   Gallery    a title and a few pictures to choose between or look at
//
// and one that holds another:
//
//   PhotoWithDetail  a photo of what the widget is about, beside (medium, wide
//                    extra-large) or above (large) a detail, which is any of
//                    the layouts above, a paragraph, or anything else
//
// Render one inside <WidgetFrame>. They never scroll. One size down keeps what
// the widget is for and drops the rest; one size up adds a second thing, never
// the first one drawn bigger. Nothing is cut mid-line: what does not fit is
// left out, so say the most important thing first.
//
// Glance, Progress and Status take that second thing in one of these slots,
// the first one given winning:
//
//   children  anything, drawn in the space
//   rows      ListItem[]: the next few items, as many as fit
//   bars      BarPoint[]: labeled bars, such as each day of this week, or a
//             dense run of readings with a tone each and a `threshold` line
//   trend     number[]: recent values as a line
//
// Fill one whenever the data has it, or the large size has nothing to add.

import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Bar, Bars, formatNumber, Glyph, Media, Note, Pill, Ring, Rows, Sparkline, Tag, Value } from "./primitives";
import type { BarPoint, ListItem, Tone, ValueFormat, WidgetIcon } from "./primitives";
import { useWidgetBox, useWidgetHeight, useWidgetSize, WidgetArea } from "./WidgetFrame";
import type { WidgetBox } from "./WidgetFrame";
import type { WidgetSize } from "./host";

function isCompact(size: WidgetSize): boolean {
  return size === "small" || size === "watch" || size === "watch_round";
}

/** A title row: an optional glyph, the title, and an optional tag at the end. */
/** The title a PhotoWithDetail shows on its photo, for the detail under it:
 *  a layout's title that says the same leaves it to the photo. */
const PhotoTitleContext = createContext<string | null>(null);

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** A layout's title as it shows: none when the photo around it already shows
 *  the same name. Every layout resolves its title through this before
 *  laying out, so the title it lays out around is the one that shows. */
function useShownTitle(title: string | undefined): string | undefined {
  const photoTitle = useContext(PhotoTitleContext);
  return title && photoTitle && sameName(title, photoTitle) ? undefined : title;
}

function Heading({ icon, label, tag }: { icon?: WidgetIcon; label?: string; tag?: ReactNode }) {
  if (!label && !tag) return null;
  return (
    <div className="widget-row" style={{ justifyContent: "space-between", gap: "var(--widget-gap)" }}>
      <div className="widget-row" style={{ minWidth: 0 }}>
        {icon ? <Glyph icon={icon} /> : null}
        {label ? <span className="widget-title widget-truncate">{label}</span> : null}
      </div>
      {tag ? (typeof tag === "string" ? <Tag>{tag}</Tag> : tag) : null}
    </div>
  );
}

/** The slots that give a medium or large widget its second thing. */
interface SecondThing {
  /** The next few items, most important first; as many as fit are shown. */
  rows?: readonly ListItem[];
  /** Labeled bars for recent periods, oldest first: a week of daily totals. */
  bars?: readonly BarPoint[];
  /** A line across the bars at this value, such as a target or a limit. */
  threshold?: number;
  /** Recent values, oldest first, drawn as a line. */
  trend?: readonly number[];
  /** Anything else, drawn in the same space; wins over the others. */
  children?: ReactNode;
}

function secondThing({ rows, bars, threshold, trend, children }: SecondThing, compact: boolean): ReactNode | null {
  if (children !== undefined && children !== null && children !== false) return children;
  if (rows && rows.length > 0) return <Rows items={rows} compact={compact} />;
  if (bars && bars.length > 0) return <Bars points={bars} threshold={threshold} />;
  if (trend && trend.length > 1) return <Sparkline points={trend} />;
  return null;
}

/** A summary fills its cell, except at large with a second thing, where it
 *  sits on top at its own height and leaves the rest to that thing. */
function summaryClass(size: WidgetSize, detail: ReactNode | null): string {
  return size === "large" && detail !== null ? "widget-column widget-text" : "widget-column widget-fill widget-text";
}

/** One value with its supporting lines, and its level when it has one.
 *
 *  small   title, value, level, caption
 *  medium  the same on the left; the second thing on the right
 *  large   the same on top, the level beside the value; the second thing fills
 *          the rest; the note under it */
export function Glance({
  label: given,
  value,
  unit,
  format,
  tone,
  level,
  tag,
  caption,
  note,
  noteLead,
  noteIcon,
  icon,
  action,
  ...second
}: SecondThing & {
  /** What the value is: "Steps today", "UA 123 · United". Inside a
   *  PhotoWithDetail, the same text as the photo's title shows only where
   *  the photo doesn't. */
  label?: string;
  /** A number is formatted with `format`; a string shows as given. */
  value: string | number;
  unit?: string;
  /** How the number reads, such as `{ style: "currency", currency }` with the Space's currency code. */
  format?: ValueFormat;
  /** Colors the value, and the level's pill, by its level. */
  tone?: Tone;
  /** The level in a word or two, as a pill: "High spike", "On track". */
  level?: string;
  /** A short tag beside the title: "boarding in 40 m", "FINAL". */
  tag?: ReactNode;
  /** One short line under the value: a change, a comparison, a place. */
  caption?: ReactNode;
  /** One line of why, shown at large under the second thing. */
  note?: ReactNode;
  /** The bold start of the note: "The sushi rice". */
  noteLead?: ReactNode;
  noteIcon?: WidgetIcon;
  icon?: WidgetIcon;
  /** One <Action>, or an <Actions> of two, under the value. */
  action?: ReactNode;
}) {
  const label = useShownTitle(given);
  const size = useWidgetSize();
  const box = useWidgetBox();
  const compact = isCompact(size);
  const detail = compact ? null : secondThing(second, size === "medium");
  const large = size === "large";
  const pill = level ? <Pill tone={tone}>{level}</Pill> : null;
  const number = (
    <Value unit={unit} format={format} tone={tone} large={large && box.height >= 300} compact={compact}>
      {value}
    </Value>
  );
  // Beside a second thing, a title sits at the top and the value at the
  // bottom, level with the chart's base. With nothing more to show, the title
  // and value stay together, centered (at the top in a large widget), so no
  // empty band opens between them. A small one with both a title and a tag
  // keeps the tag.
  const alone = detail === null;
  const justify = alone ? (large ? "flex-start" : "center") : label || tag || large ? "space-between" : "center";
  const summary = (
    <div
      className={summaryClass(size, detail)}
      style={{ justifyContent: justify, gap: large || alone ? "var(--widget-gap)" : undefined }}
    >
      <Heading icon={icon} label={compact && tag ? undefined : label} tag={size === "watch_round" ? undefined : tag} />
      <div className="widget-column" style={{ gap: 2 }}>
        {large && pill ? (
          <div className="widget-row" style={{ justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
            <div style={{ minWidth: 0 }}>{number}</div>
            {pill}
          </div>
        ) : (
          number
        )}
        {!large && pill ? <div style={{ marginTop: 2 }}>{pill}</div> : null}
        {caption ? <div className="widget-subtitle widget-truncate">{caption}</div> : null}
      </div>
    </div>
  );
  const why =
    large && (note || noteLead) ? (
      <Note icon={noteIcon} lead={noteLead}>
        {note}
      </Note>
    ) : null;
  // A round watch has no room for a button; tapping it opens the Space.
  const buttons = action && size !== "watch_round" ? <div style={{ flex: "none" }}>{action}</div> : null;
  if (detail === null) {
    return (
      <>
        {summary}
        {why}
        {buttons}
      </>
    );
  }
  if (size === "medium") {
    return (
      <>
        <div className="widget-split">
          {summary}
          <div className="widget-column" style={{ justifyContent: "flex-end" }}>
            {detail}
          </div>
        </div>
        {buttons}
      </>
    );
  }
  return (
    <>
      <div className="widget-column" style={{ flex: "none" }}>
        {summary}
      </div>
      <div className="widget-column widget-fill" style={{ justifyContent: "flex-end" }}>
        {detail}
      </div>
      {why}
      {buttons}
    </>
  );
}

/** The type role for a number inside a ring, by how much room the ring has. */
function ringRole(text: string, compact: boolean): string {
  if (compact) return text.length <= 5 ? "widget-stat" : "widget-prompt";
  return text.length <= 5 ? "widget-value" : text.length <= 8 ? "widget-stat" : "widget-prompt";
}

/** A number toward a goal.
 *
 *  small, watch  a ring with the number inside, the title under it
 *  medium        the ring on the left; title, caption, bar and action on the right
 *  large         the medium row on top; the second thing fills the rest */
export function Progress({
  label: title,
  value,
  goal,
  unit,
  format,
  caption,
  icon,
  action,
  ...second
}: SecondThing & {
  label: string;
  value: number;
  goal: number;
  /** A word after the goal: "of 8 glasses". Leave it out for money. */
  unit?: string;
  /** How both numbers read, such as `{ style: "currency", currency }` with the Space's currency code. */
  format?: ValueFormat;
  caption?: ReactNode;
  icon?: WidgetIcon;
  action?: ReactNode;
}) {
  const label = useShownTitle(title);
  const size = useWidgetSize();
  const compact = isCompact(size);
  const fraction = goal > 0 ? value / goal : 0;
  const exact = formatNumber(value, format);
  // A small ring has room for about six characters: drop the cents there.
  const shown =
    compact && exact.length > 6 && !Number.isInteger(value)
      ? formatNumber(Math.round(value), { ...format, minimumFractionDigits: 0, maximumFractionDigits: 0 })
      : exact;
  const ring = (
    <Ring value={fraction} thickness={compact ? 11 : 10}>
      <span className={ringRole(shown, compact)}>{shown}</span>
      <span className="widget-caption">
        / {formatNumber(goal, format)}
        {unit ? ` ${unit}` : ""}
      </span>
    </Ring>
  );
  if (compact) {
    return (
      <div className="widget-column widget-fill" style={{ alignItems: "center", gap: 6 }}>
        <div className="widget-fill" style={{ display: "flex", justifyContent: "center", width: "100%" }}>
          {ring}
        </div>
        {label ? (
          <span className="widget-subtitle widget-truncate widget-text" style={{ maxWidth: "100%" }}>
            {label}
          </span>
        ) : null}
      </div>
    );
  }
  const row = (
    <div
      className="widget-split"
      style={{ alignItems: "center", flex: size === "large" ? "none" : undefined, height: size === "large" ? 144 : undefined }}
    >
      <div style={{ display: "flex", flex: "none", height: "100%", aspectRatio: "1" }}>{ring}</div>
      <div className="widget-column widget-text" style={{ justifyContent: "center", gap: 6 }}>
        <Heading icon={icon} label={label} />
        {caption ? <div className="widget-body widget-clamp-2">{caption}</div> : null}
        <Bar value={fraction} />
        {action ? <div style={{ marginTop: 4 }}>{action}</div> : null}
      </div>
    </div>
  );
  if (size === "medium") return row;
  const detail = secondThing(second, false);
  if (detail === null) {
    return (
      <div className="widget-fill" style={{ display: "flex", alignItems: "center" }}>
        {row}
      </div>
    );
  }
  return (
    <>
      {row}
      <div className="widget-column widget-fill" style={{ justifyContent: "flex-end" }}>
        {detail}
      </div>
    </>
  );
}

/** How many rows fit under the heading: the box, less its margins and the
 *  heading, over one row's height. A round watch has less usable height. */
function listRoom(size: WidgetSize, height: number): number {
  if (size === "watch_round") return 2;
  const row = isCompact(size) ? 29 : 31;
  // The frame's 16px top and 12px bottom margins, then the heading.
  return Math.max(1, Math.floor((height - 28 - 44) / row));
}

/** A few rows in order. It shows as many rows as fit (about 3 at small and
 *  medium, 9 at large) and counts the rest on a last line, so pass them most
 *  important first. */
export function List({
  title: given,
  icon,
  tag,
  items,
  empty,
  action,
}: {
  /** What the list is: "Today", "Up next". */
  title: string;
  icon?: WidgetIcon;
  /** A short tag beside the title: "1 overdue". */
  tag?: ReactNode;
  items: readonly ListItem[];
  /** One short line shown when there are no items. */
  empty: string;
  /** One round icon <Action> beside the title. */
  action?: ReactNode;
}) {
  const title = useShownTitle(given);
  const size = useWidgetSize();
  const room = listRoom(size, useWidgetHeight());
  const shown = items.length > room ? items.slice(0, room - 1) : items;
  const more = items.length - shown.length;
  return (
    <>
      <div
        className={`widget-row ${action ? "widget-text-start" : "widget-text"}`}
        style={{ justifyContent: "space-between", gap: "var(--widget-gap)", minHeight: action ? "calc(var(--widget-space) * 10)" : undefined }}
      >
        <div style={{ minWidth: 0, flex: "1 1 0" }}>
          <Heading icon={icon} label={title} tag={tag} />
        </div>
        {action}
      </div>
      {items.length === 0 ? (
        <div className="widget-note widget-dim widget-fill widget-text" style={{ display: "flex", alignItems: "center" }}>
          {empty}
        </div>
      ) : (
        <ul className="widget-list widget-text">
          {shown.map((item) => (
            <li key={item.id} className="widget-list-row" data-done={item.done === true}>
              <span className="widget-list-mark" aria-hidden="true" />
              <span className={`${isCompact(size) ? "widget-note" : "widget-body"} widget-list-title widget-truncate widget-fill`}>
                {item.title}
              </span>
              {item.detail && !isCompact(size) ? (
                <span className="widget-note widget-dim" style={{ flex: "none" }}>
                  {item.detail}
                </span>
              ) : null}
            </li>
          ))}
          {more > 0 ? <li className="widget-list-row widget-list-more widget-caption">+{more}</li> : null}
        </ul>
      )}
    </>
  );
}

/** A state and since when.
 *
 *  small   the title, the state in large type, since when
 *  medium  the same, with the second thing (or `detail`) on the right
 *  large   the same on top; the second thing (or `detail`) fills the rest */
export function Status({
  label: title,
  state,
  since,
  icon,
  tag,
  tone,
  detail,
  action,
  ...second
}: SecondThing & {
  /** What has the state: "Front door", "Build". */
  label: string;
  /** The state in a word or two: "Locked", "Passing". */
  state: string;
  /** When it last changed; pass <RelativeTime> to keep it current. */
  since?: ReactNode;
  icon?: WidgetIcon;
  /** A short tag beside the title: "LIVE". */
  tag?: ReactNode;
  /** Colors the state by its level. */
  tone?: Tone;
  /** A sentence or two about the state, when there is nothing to list. */
  detail?: ReactNode;
  action?: ReactNode;
}) {
  const label = useShownTitle(title);
  const size = useWidgetSize();
  const more = isCompact(size)
    ? null
    : (secondThing(second, size === "medium") ??
      (detail ? (
        <div className={`widget-body widget-text ${size === "medium" ? "widget-clamp-4" : ""}`}>{detail}</div>
      ) : null));
  const summary = (
    <div className={summaryClass(size, more)} style={{ justifyContent: "space-between", gap: size === "large" ? 8 : undefined }}>
      <Heading icon={icon} label={label} tag={tag} />
      <div className="widget-column" style={{ gap: 2 }}>
        <span
          className={`${state.length > (size === "watch_round" ? 5 : 10) ? "widget-stat" : "widget-value"} widget-truncate widget-toned`}
          data-tone={tone}
        >
          {state}
        </span>
        {since ? <span className="widget-subtitle widget-truncate">{since}</span> : null}
      </div>
    </div>
  );
  const buttons = action ? <div style={{ flex: "none" }}>{action}</div> : null;
  if (more === null) {
    return (
      <>
        {summary}
        {buttons}
      </>
    );
  }
  if (size === "medium") {
    return (
      <>
        <div className="widget-split">
          {summary}
          <div className="widget-column" style={{ justifyContent: "flex-end" }}>
            {more}
          </div>
        </div>
        {buttons}
      </>
    );
  }
  return (
    <>
      <div className="widget-column" style={{ flex: "none" }}>
        {summary}
      </div>
      <div className="widget-column widget-fill">{more}</div>
      {buttons}
    </>
  );
}

/** The photo a layout shows. */
export interface WidgetPhoto {
  src?: string | null;
  /** What the photo shows, for people who cannot see it. */
  alt: string;
  /** The thing's name, on the photo: "Salmon poke bowl". */
  title?: string;
  /** A line under the name: "Lunch · 12:40". */
  subtitle?: ReactNode;
}

/** A question or an offer, with one or two buttons when the widget may have
 *  controls, under or beside a picture.
 *
 *  small   the tag, the message, the buttons; no picture
 *  medium  the picture on the left, as tall as the space above the buttons;
 *          the message beside it; the buttons across the bottom. A wide
 *          extra-large widget gives the picture a full-height half.
 *  large   the picture across the top; the message, the note, the buttons
 *
 *  What gives way, in order: the note, then the tag, then the picture. */
export function Prompt({
  photo,
  tag,
  message,
  note,
  actions,
}: {
  photo?: WidgetPhoto;
  /** A short eyebrow over the message: "HEALTH & FITNESS". */
  tag?: ReactNode;
  /** The question or offer, in a sentence or two: "Did the espresso machine
   *  arrive?". */
  message: ReactNode;
  /** A line under it: "Due Sat, Nov 21 · card ending 4821". */
  note?: ReactNode;
  /** One <Action>, or an <Actions> of two, when the widget may have controls. */
  actions?: ReactNode;
}) {
  const size = useWidgetSize();
  const box = useWidgetBox();
  const compact = isCompact(size);
  const tall = size === "medium" && box.height >= 220;
  const roomy = !photo && (size === "large" || tall);
  const text = (grow: boolean) => (
    <div
      className={`widget-column widget-text ${grow ? "widget-fill" : ""}`}
      style={{ gap: 4, justifyContent: roomy ? "center" : "flex-start", flex: grow ? undefined : "none" }}
    >
      {tag && !(size === "medium" && !tall && photo) ? (
        <div>{typeof tag === "string" ? <Tag>{tag}</Tag> : tag}</div>
      ) : null}
      <span
        className={`${roomy ? "widget-stat" : compact || (size === "medium" && !tall) ? "widget-message" : "widget-prompt"} widget-clamp-3`}
      >
        {message}
      </span>
      {note && !compact && (size === "large" || tall) ? <span className="widget-note widget-dim widget-clamp-2">{note}</span> : null}
    </div>
  );
  const buttons = actions ? <div style={{ flex: "none" }}>{actions}</div> : null;
  if (compact || !photo) {
    return (
      <>
        {text(true)}
        {buttons}
      </>
    );
  }
  if (size === "medium") {
    if (tall) {
      return (
        <div className="widget-split">
          <Media {...photo} style={{ flex: "1 1 0", height: "100%" }} />
          <div className="widget-column" style={{ gap: "var(--widget-margin)" }}>
            {text(true)}
            {buttons}
          </div>
        </div>
      );
    }
    return (
      <>
        <div className="widget-split">
          <Media {...photo} title={undefined} subtitle={undefined} style={{ flex: "none", height: "100%", aspectRatio: "1" }} />
          {text(true)}
        </div>
        {buttons}
      </>
    );
  }
  return (
    <>
      <Media {...photo} large style={{ flex: "1 1 0", minHeight: 72 }} />
      {text(false)}
      {buttons}
    </>
  );
}

export interface GalleryItem {
  src?: string | null;
  alt: string;
  /** A short name under the picture: "Look 1: Tailored suit". */
  caption?: string;
}

/** A title and a few pictures to choose between or look at.
 *
 *  small   the title; the first two pictures under it
 *  medium  the title; up to four pictures in a row
 *  large   the title; up to four pictures in two rows */
export function Gallery({
  title: given,
  tag,
  items,
}: {
  /** What the pictures are: "Which image do you prefer?". */
  title: string;
  /** A short tag beside the title: "68°". */
  tag?: ReactNode;
  items: readonly GalleryItem[];
}) {
  const title = useShownTitle(given);
  const size = useWidgetSize();
  const shown = items.slice(0, isCompact(size) ? 2 : 4);
  const captions = !isCompact(size) && shown.some((item) => item.caption);
  const grid = size === "large" && shown.length > 2;
  return (
    <>
      <div className="widget-text">
        <Heading label={title} tag={isCompact(size) ? undefined : tag} />
      </div>
      <div
        className="widget-fill"
        style={{
          display: "grid",
          gap: 8,
          gridTemplateColumns: `repeat(${grid ? 2 : shown.length}, minmax(0, 1fr))`,
          gridAutoRows: "minmax(0, 1fr)",
        }}
      >
        {shown.map((item, index) => (
          <div key={index} className="widget-column" style={{ gap: 4 }}>
            <Media src={item.src} alt={item.alt} corner="small" style={{ flex: "1 1 0", minHeight: 0 }} />
            {captions ? <span className="widget-caption widget-truncate">{item.caption ?? ""}</span> : null}
          </div>
        ))}
      </div>
    </>
  );
}

/** The size class a detail lays out for, from the room beside or under the
 *  photo: narrow (a standard medium widget) is small; short is medium; room
 *  to stack is large. */
/** How much of a full-bleed photo's height the detail takes, from the bottom:
 *  enough for a value and a line at medium and large, so the photo shows. */
function fullShare(size: WidgetSize): number {
  if (size === "small") return 0.56;
  return size === "large" ? 0.4 : 0.6;
}

function detailSize(box: WidgetBox): WidgetSize {
  if (box.width < 250) return "small";
  return box.height < 160 ? "medium" : "large";
}

/** A photo of what the widget is about, with a detail.
 *
 *  Inset (the default), the photo sits in the widget's margin with rounded
 *  corners:
 *  small, watch          the detail alone; a photo has no room
 *  medium, wide          the photo on the left, cropped tall; the detail
 *                        beside it, 12px from it
 *  large                 the photo across the top; the detail under it
 *
 *  `bleed="side"` runs the photo off the widget's three edges on its side
 *  (left, top and bottom at medium; top, left and right at large), with the
 *  same placements. A photo off the edges is a container at the widget's
 *  edge, so what is on it sits 24px inside it, and the detail's text sits
 *  24px from it. `bleed="full"` fills the whole widget with the photo,
 *  off all four edges, at small, medium and large: the photo's `title` (and
 *  `subtitle`, above small) at the top, and the detail at the bottom, kept
 *  to the room of a small or medium widget so the photo shows between them,
 *  all 24px inside the photo and in white on a scrim. For a place, a dish, a person, where the photo
 *  is the point. Numbers stay white there; a level shows in its pill and bars. Watch
 *  sizes show the detail alone.
 *
 *  The detail is any other layout (a Glance with its chart and note, a List,
 *  a Status), a paragraph, or anything else, and lays out for the room it
 *  gets: beside the photo in a standard medium widget, that is the room of a
 *  small one. The photo comes from the Space's own data, never decoration.
 *
 *  Give a layout in the detail the thing's name as its title (the same text
 *  as the photo's `title`): where the photo shows the title, the layout
 *  leaves it to the photo, and where the photo drops (small), it shows. */
export function PhotoWithDetail({
  photo,
  bleed,
  children,
}: {
  photo: WidgetPhoto;
  bleed?: "side" | "full";
  children: ReactNode;
}) {
  const size = useWidgetSize();
  const outer = useWidgetBox();
  const region = useRef<HTMLDivElement>(null);
  const margin = 12;
  // The frame's top and bottom margins together (16 + 12).
  const marginsY = 28;
  const beside = size === "medium";
  // Without a photo to sit on, white text would have nothing behind it, so a
  // full bleed lays out as the default.
  const full = bleed === "full" && Boolean(photo.src) && !(size === "watch" || size === "watch_round");
  const side = bleed === "side";
  // First render: estimate the detail's room from the widget's box, so the
  // detail does not lay out twice when the measurement matches.
  const [inner, setInner] = useState<WidgetBox>(() => {
    const height = outer.height - marginsY;
    if (full) return { width: outer.width - margin * 2, height: Math.round(height * fullShare(size)) };
    const photoWidth = side ? Math.round(outer.height * 0.8) - margin : Math.round(height * 0.8);
    return beside
      ? { width: outer.width - margin * 2 - photoWidth - 12, height }
      : { width: outer.width - margin * 2, height: Math.round(height * 0.58) - 8 };
  });
  useLayoutEffect(() => {
    const element = region.current;
    if (!element) return;
    const measure = (): void => {
      const next = { width: element.clientWidth, height: element.clientHeight };
      setInner((current) => (current.width === next.width && current.height === next.height ? current : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [size, full]);
  if (isCompact(size) && !full) return <>{children}</>;
  // Layouts read their box with margins included, as for a whole widget.
  const box = { width: inner.width + margin * 2, height: inner.height + marginsY };
  // Where the photo shows its title, a layout in the detail titled the same
  // leaves the name to the photo; where the photo drops, the title shows.
  const shownTitle = photo.title && photo.src ? photo.title : null;
  const detail = (
    <div ref={region} className="widget-column widget-fill" style={{ gap: "var(--widget-gap)" }}>
      <WidgetArea size={detailSize(box)} box={box}>
        <PhotoTitleContext.Provider value={shownTitle}>{children}</PhotoTitleContext.Provider>
      </WidgetArea>
    </div>
  );
  if (full) {
    return (
      <>
        <Media {...photo} title={undefined} subtitle={undefined} bleed="full" />
        <div className="widget-over-photo">
          {photo.title ? (
            <div className="widget-column widget-text" style={{ gap: 1, minWidth: 0 }}>
              <span className="widget-title widget-truncate">{photo.title}</span>
              {photo.subtitle && size !== "small" ? (
                <span className="widget-note widget-dim widget-truncate">{photo.subtitle}</span>
              ) : null}
            </div>
          ) : null}
          <div
            ref={region}
            className="widget-column"
            style={{ gap: "var(--widget-gap)", marginTop: "auto", height: `${fullShare(size) * 100}%`, flex: "none" }}
          >
            <WidgetArea size={detailSize(box)} box={box}>
              <PhotoTitleContext.Provider value={photo.title ?? null}>{children}</PhotoTitleContext.Provider>
            </WidgetArea>
          </div>
        </div>
      </>
    );
  }
  if (beside) {
    return (
      <div className="widget-split" data-bleed={side ? "side" : undefined}>
        <Media
          {...photo}
          bleed={side ? "start" : undefined}
          style={{ flex: "none", height: side ? undefined : "100%", aspectRatio: "4 / 5" }}
        />
        {detail}
      </div>
    );
  }
  return (
    <>
      <Media {...photo} large bleed={side ? "top" : undefined} style={{ height: side ? "calc(42% + 12px)" : "42%" }} />
      {detail}
    </>
  );
}
