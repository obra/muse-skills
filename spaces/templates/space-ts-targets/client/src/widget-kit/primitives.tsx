// Small parts the layouts are built from. Use them directly when no layout in
// ./layouts.tsx fits the content. They draw with the kit's tokens (see
// widget.css): the Space's own colors, on the host's light or dark surface.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Icon } from "@hatch/space-sdk/icons";
import type { IconGlyph } from "@hatch/space-sdk/icons";

/** How a number reads: `Intl.NumberFormat` options. Money is
 *  `{ style: "currency", currency }` with the currency code the Space's own
 *  data or formatting uses (EUR, GBP, JPY); a percent of 0 to 1 is
 *  `{ style: "percent" }`. Without one, numbers get digit grouping. */
export type ValueFormat = Intl.NumberFormatOptions;

/** A number as the widget shows it: "3,000", "$1,154.75", "72%". Whole
 *  numbers show no decimals unless `format` asks for them. */
export function formatNumber(value: number, format?: ValueFormat): string {
  const digits =
    format?.minimumFractionDigits !== undefined || format?.maximumFractionDigits !== undefined
      ? {}
      : Number.isInteger(value)
        ? { maximumFractionDigits: 0 }
        : format?.style === "currency"
          ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
          : { maximumFractionDigits: 1 };
  try {
    return new Intl.NumberFormat(undefined, { ...digits, ...format }).format(value);
  } catch {
    return String(value);
  }
}

/** A level's color: `ok` (in range, done, a win), `warn` (elevated, due
 *  soon), `alert` (high, overdue, a conflict), `neutral` (ordinary readings in
 *  a chart), or `accent` (the Space's accent). Use one only when the data
 *  has a level. */
export type Tone = "accent" | "ok" | "warn" | "alert" | "neutral";

/** The focal number, with its unit. Long values step down a size so they fit. */
export function Value({
  children,
  unit,
  format,
  tone,
  large = false,
  compact = false,
}: {
  /** A number is formatted with `format`; a string shows as given. */
  children: string | number;
  unit?: string;
  format?: ValueFormat;
  /** Colors the number by its level. */
  tone?: Tone;
  /** The largest size, for a large widget's one number. */
  large?: boolean;
  /** A small widget's box: a value longer than five characters steps down. */
  compact?: boolean;
}) {
  const text = typeof children === "number" ? formatNumber(children, format) : children;
  const role =
    text.length > 9 || (compact && text.length > 5)
      ? "widget-stat"
      : large && text.length <= 5
        ? "widget-value-large"
        : "widget-value";
  return (
    <div className="widget-value-line">
      <span className={`${role} widget-truncate widget-toned`} data-tone={tone}>
        {text}
      </span>
      {unit ? <span className="widget-subtitle">{unit}</span> : null}
    </div>
  );
}

/** A circular gauge. `value` runs 0 to 1; children sit in the middle. */
export function Ring({
  value,
  thickness = 10,
  children,
}: {
  value: number;
  thickness?: number;
  children?: ReactNode;
}) {
  const fraction = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  const radius = 50 - thickness / 2;
  const circumference = 2 * Math.PI * radius;
  // Round ends reach half the thickness past each end of the dash, so the
  // dash is drawn that much shorter and starts that much later: the arc then
  // covers exactly its fraction, and the gap before 100% stays visible.
  const dash = Math.max(0, circumference * fraction - thickness);
  return (
    <div className="widget-ring" role="img" aria-label={`${Math.round(fraction * 100)}%`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="widget-ring-track" cx="50" cy="50" r={radius} strokeWidth={thickness} />
        {fraction >= 1 ? (
          <circle className="widget-ring-arc" cx="50" cy="50" r={radius} strokeWidth={thickness} />
        ) : fraction > 0 ? (
          <circle
            className="widget-ring-arc"
            cx="50"
            cy="50"
            r={radius}
            strokeWidth={thickness}
            strokeDasharray={`${dash} ${circumference}`}
            strokeDashoffset={-thickness / 2}
          />
        ) : null}
      </svg>
      {children ? <div className="widget-ring-center">{children}</div> : null}
    </div>
  );
}

/** A horizontal gauge. `value` runs 0 to 1. */
export function Bar({ value }: { value: number }) {
  const fraction = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
  return (
    <div className="widget-bar" role="img" aria-label={`${Math.round(fraction * 100)}%`}>
      <span style={{ width: `${fraction * 100}%` }} />
    </div>
  );
}

/** A trend line that fills the space it is given. Needs at least two points. */
export function Sparkline({ points }: { points: readonly number[] }) {
  if (points.length < 2) return null;
  const low = Math.min(...points);
  const span = Math.max(...points) - low || 1;
  const step = 100 / (points.length - 1);
  const path = points
    .map((point, index) => `${index === 0 ? "M" : "L"}${(index * step).toFixed(2)} ${(36 - ((point - low) / span) * 32).toFixed(2)}`)
    .join(" ");
  return (
    <svg className="widget-sparkline" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
      <path className="widget-sparkline-area" d={`${path} L100 40 L0 40 Z`} />
      <path className="widget-sparkline-line" d={path} />
    </svg>
  );
}

export interface BarPoint {
  /** A short name under the bar: "M", "Tue", "Wk 3". Leave every label out
   *  for a dense run of readings. */
  label?: string;
  value: number;
  /** Colors this bar by its level; untoned bars use the accent. */
  tone?: Tone;
}

/** Labeled bars for recent periods, oldest first; the last, usually today, is
 *  drawn strongest. Fills the space it is given. Pass every period, zeros
 *  included: an empty day shows as a stub, which is how a person sees that
 *  nothing happened. Many readings (more than 12) draw as a dense run of thin
 *  bars; give each a `tone` to show levels, and `threshold` to draw the line
 *  they cross, in the same units as the values. */
export function Bars({ points, threshold }: { points: readonly BarPoint[]; threshold?: number }) {
  if (points.length === 0) return null;
  const max = Math.max(0, threshold ?? 0, ...points.map((point) => point.value)) || 1;
  const labeled = points.some((point) => point.label);
  return (
    <div
      className="widget-bars"
      data-dense={points.length > 12}
      role="img"
      aria-label={points.map((point) => `${point.label ?? ""} ${point.value}`.trim()).join(", ")}
    >
      <div className="widget-bars-plot">
        {points.map((point, index) => (
          <div key={index} className="widget-bars-column" data-current={index === points.length - 1}>
            <span
              data-empty={point.value <= 0}
              data-tone={point.value > 0 ? point.tone : undefined}
              style={{ height: `${(Math.max(0, point.value) / max) * 100}%` }}
            />
          </div>
        ))}
        {threshold !== undefined && threshold > 0 ? (
          <div className="widget-bars-threshold" style={{ bottom: `${(threshold / max) * 100}%` }} />
        ) : null}
      </div>
      {labeled ? (
        <div className="widget-bars-labels">
          {points.map((point, index) => (
            <span key={index} className="widget-caption widget-truncate">
              {point.label ?? ""}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A photo of what the widget is about (the meal, the plant, the place),
 *  cropped to fill its box. With a `title` it carries the thing's name (and a
 *  line under it) on a dark scrim so they read on any photo. The photo comes
 *  from the Space's own data; it is never decoration. Without a photo, or when
 *  it fails to load, the box shows the name on a panel. Size it from the
 *  parent: the layouts place it, or give it a width and height. Its corners
 *  are 20px, concentric with the widget's; `corner="small"` (12px) is for
 *  several pictures side by side. `bleed` runs it off the widget's edges
 *  instead, with no corners of its own: `start` (top, left and bottom),
 *  `top` (top, left and right), or `full` (behind everything); the layouts
 *  set it from PhotoWithDetail's `bleed`. */
export function Media({
  src,
  alt,
  title,
  subtitle,
  large = false,
  corner = "inner",
  bleed,
  style,
}: {
  src?: string | null;
  /** What the photo shows, for people who cannot see it. */
  alt: string;
  title?: string;
  subtitle?: ReactNode;
  /** Larger title type, for a banner across a large widget. */
  large?: boolean;
  corner?: "inner" | "small";
  bleed?: "start" | "top" | "full";
  style?: CSSProperties;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div
      className="widget-media"
      data-loaded={loaded && !failed}
      data-scrim={Boolean(title || subtitle)}
      data-corner={corner === "small" ? "small" : undefined}
      data-bleed={bleed}
      style={style}
    >
      {src && !failed ? (
        <img src={src} alt={alt} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
      ) : null}
      {title || subtitle ? (
        <div className="widget-media-text">
          {title ? <span className={`${large ? "widget-prompt" : "widget-media-title"} widget-clamp-2`}>{title}</span> : null}
          {subtitle ? <span className="widget-note widget-truncate">{subtitle}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

/** A level in a word or two ("High spike", "On track"), beside the number it
 *  describes, in the level's color. */
export function Pill({ children, tone }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className="widget-pill" data-tone={tone}>
      {children}
    </span>
  );
}

/** A short label in a chip: an eyebrow over a title ("DAILY ESPRESSO"), or a
 *  tag beside one ("FINAL", "LIVE", "boarding in 40 m"). Uppercase. */
export function Tag({ children, tone }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className="widget-tag widget-eyebrow" data-tone={tone}>
      {children}
    </span>
  );
}

/** What an icon slot takes: a glyph from `@space/icons` in a Space whose
 *  template has icons (the Muse template), such as `CheckGlyph` or
 *  `PlantWght600Glyph`, or any element, such as an inline <svg>. */
export type WidgetIcon = IconGlyph | ReactNode;

function isGlyph(icon: WidgetIcon): icon is IconGlyph {
  return typeof icon === "object" && icon !== null && "paths" in icon && "viewBox" in icon;
}

/** An icon in its box, decorative. A glyph is painted at three quarters of
 *  the box (15px in 20, 18px in 24), as the Muse web app and @hatch/muse-ui
 *  draw them, in the current text color; an element is painted the same
 *  size. The layouts use 20px boxes beside text and 24px in a round button. */
export function Glyph({ icon, box = 20 }: { icon: WidgetIcon; box?: 20 | 24 }) {
  return (
    <span className="widget-glyph" data-box={box} aria-hidden="true">
      {isGlyph(icon) ? <Icon glyph={icon} size={box} decorative /> : icon}
    </span>
  );
}

/** One line of why, under a chart: an optional mark, a bold lead, and the
 *  rest. Clamped to two lines. */
export function Note({ icon, lead, children }: { icon?: WidgetIcon; lead?: ReactNode; children?: ReactNode }) {
  return (
    <div className="widget-why widget-text">
      {icon ? <Glyph icon={icon} /> : null}
      <span className="widget-note widget-clamp-2">
        {lead ? <strong>{lead}</strong> : null}
        {lead && children ? " — " : null}
        {children}
      </span>
    </div>
  );
}

export interface ListItem {
  id: string;
  title: string;
  /** Short text at the end of the row: a time, an amount. */
  detail?: string;
  /** Struck through and dimmed. */
  done?: boolean;
}

/** Rows that fill the space they are given: as many as fit, then a "+N more"
 *  line, so pass them most important first. `compact` uses the smaller type
 *  and drops each row's detail. */
export function Rows({ items, compact = false }: { items: readonly ListItem[]; compact?: boolean }) {
  const list = useRef<HTMLUListElement>(null);
  const [room, setRoom] = useState(items.length);
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const row = compact ? 29 : 31;
    const fit = (): void => setRoom(Math.max(1, Math.floor(element.clientHeight / row)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [compact]);
  const shown = items.length > room ? items.slice(0, room - 1) : items;
  const more = items.length - shown.length;
  return (
    <ul ref={list} className="widget-list widget-text">
      {shown.map((item) => (
        <li key={item.id} className="widget-list-row" data-done={item.done === true}>
          <span className="widget-list-mark" aria-hidden="true" />
          <span className={`${compact ? "widget-note" : "widget-body"} widget-list-title widget-truncate widget-fill`}>
            {item.title}
          </span>
          {item.detail && !compact ? (
            <span className="widget-note widget-dim" style={{ flex: "none" }}>
              {item.detail}
            </span>
          ) : null}
        </li>
      ))}
      {more > 0 ? <li className="widget-list-row widget-list-more widget-caption">+{more}</li> : null}
    </ul>
  );
}

const RELATIVE_STEPS: readonly [limit: number, divisor: number, unit: Intl.RelativeTimeFormatUnit][] = [
  [60, 1, "second"],
  [3600, 60, "minute"],
  [86_400, 3600, "hour"],
  [604_800, 86_400, "day"],
  [Number.POSITIVE_INFINITY, 604_800, "week"],
];

function relative(date: Date, now: number): string {
  const seconds = Math.round((date.getTime() - now) / 1000);
  const magnitude = Math.abs(seconds);
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto", style: "short" });
  if (magnitude < 45) return formatter.format(0, "second");
  for (const [limit, divisor, unit] of RELATIVE_STEPS) {
    if (magnitude < limit) return formatter.format(Math.round(seconds / divisor), unit);
  }
  return formatter.format(0, "second");
}

/** "5 min. ago", kept current in the page, so a picture taken later is still right. */
export function RelativeTime({ date }: { date: Date | number | string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) return null;
  return <time dateTime={parsed.toISOString()}>{relative(parsed, now)}</time>;
}

/** A widget's control: a real button, 40px tall and fully rounded. Tapping
 *  the widget already opens the Space, so most widgets need none. It takes a
 *  role, not a color: `primary` is the action (the default), in the Space's
 *  accent; `secondary` the way to pass. Give `label` the words a person would
 *  use for it. `onPress` may return a promise; the button shows as busy until
 *  it settles. Put two in an <Actions>. An `icon` goes before the label; with
 *  `iconOnly` the button is round and shows the icon alone, `label` naming
 *  it. */
export function Action({
  label,
  onPress,
  kind = "primary",
  icon,
  iconOnly = false,
  children,
}: {
  label: string;
  onPress: () => void | Promise<unknown>;
  kind?: "primary" | "secondary";
  icon?: WidgetIcon;
  iconOnly?: boolean;
  /** What the button shows instead of `label`. A single element makes it round. */
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const press = (): void => {
    if (busy) return;
    const result = onPress();
    if (result instanceof Promise) {
      setBusy(true);
      void result.catch(() => undefined).finally(() => setBusy(false));
    }
  };
  return (
    <button
      type="button"
      className="widget-action"
      data-kind={kind}
      data-shape={(icon && iconOnly) || (children !== undefined && typeof children !== "string") ? "circle" : undefined}
      aria-label={label}
      aria-busy={busy}
      onClick={press}
    >
      {icon ? <Glyph icon={icon} box={iconOnly ? 24 : 20} /> : null}
      {icon && iconOnly ? null : (children ?? label)}
    </button>
  );
}

/** One or two Actions in a row, 8px apart, each as wide as its label needs,
 *  sharing the rest. */
export function Actions({ children }: { children: ReactNode }) {
  return <div className="widget-actions">{children}</div>;
}

/** A stand-in the same shape as text that hasn't loaded, so nothing jumps. */
export function Placeholder({ width = "60%", role = "widget-body" }: { width?: string; role?: string }) {
  return (
    <span className={`${role} widget-placeholder`} style={{ display: "block", width }} aria-hidden="true">
      &nbsp;
    </span>
  );
}
