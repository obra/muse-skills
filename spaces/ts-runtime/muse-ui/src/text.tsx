/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement, ReactNode } from "react";
import { cx } from "./styles.js";

/** The Muse type ramp (`typography.css`), largest first. */
export type TextVariant =
  | "lg-title-1"
  | "lg-title-2"
  | "lg-title-3"
  | "title-1"
  | "title-2"
  | "title-2-medium"
  | "title-3"
  | "response"
  | "body-status"
  | "body"
  | "subheadline-large"
  | "subheadline"
  | "footnote"
  | "caption-1"
  | "caption-2";

/**
 * Tailwind's size names, mapped to the same ramp sizes the Muse theme gives
 * `text-sm` and the rest: `xs` caption-1, `sm` subheadline, `base` body, `lg`
 * title-3, `2xl` title-2, `3xl` title-1, `4xl` lg-title-3, `5xl` lg-title-1.
 */
export type TextSize = "xs" | "sm" | "base" | "lg" | "2xl" | "3xl" | "4xl" | "5xl";

const RAMP_OF: Record<TextSize, TextVariant> = {
  xs: "caption-1",
  sm: "subheadline",
  base: "body",
  lg: "title-3",
  "2xl": "title-2",
  "3xl": "title-1",
  "4xl": "lg-title-3",
  "5xl": "lg-title-1",
};

export type TextWeight = "regular" | "medium" | "semibold";
export type TextTone = "default" | "secondary" | "accent" | "success" | "destructive";
export type TextElement = "p" | "span" | "div" | "label" | "h1" | "h2" | "h3" | "h4";

export type TextProps = {
  children?: ReactNode;
  /** A size from the Muse type ramp (default `body`), or Tailwind's name for one (`sm`, `base`, `lg`, `2xl`). */
  variant?: TextVariant | TextSize;
  /** `regular` by default, as Hatch's plain variants (`medium` for `title-2-medium`); `semibold` is Hatch's emphasized. */
  weight?: TextWeight;
  /** `default` (the foreground), `secondary` (muted), `accent`, `success` or `destructive`. */
  tone?: TextTone;
  /** The element: `h2` by default for `title-1` to `title-3`, `p` for the rest. */
  as?: TextElement;
  /** Clamps to this many lines with an ellipsis; 1 truncates. */
  lines?: 1 | 2 | 3 | 4 | 5 | 6;
  align?: "start" | "center" | "end";
  /** Tabular figures, for numbers that line up or change in place. */
  numeric?: boolean;
  /** For a `label` element: the control it names. */
  htmlFor?: string;
  id?: string;
  /** Sets only the layout of the text's box (width, margin, flex), never its type or color. */
  className?: string;
};

// Literal class names, so the Space's Tailwind build (which reads this
// package's dist through the Muse theme's @source) generates them.
const VARIANT: Record<TextVariant, string> = {
  "lg-title-1": "text-lg-title-1",
  "lg-title-2": "text-lg-title-2",
  "lg-title-3": "text-lg-title-3",
  "title-1": "text-title-1",
  "title-2": "text-title-2",
  "title-2-medium": "text-title-2-medium",
  "title-3": "text-title-3",
  response: "text-response",
  "body-status": "text-body-status",
  body: "text-body",
  "subheadline-large": "text-subheadline-large",
  subheadline: "text-subheadline",
  footnote: "text-footnote",
  "caption-1": "text-caption-1",
  "caption-2": "text-caption-2",
};

const WEIGHT: Record<TextWeight, string> = {
  regular: "font-normal",
  medium: "font-medium",
  semibold: "font-semibold",
};

const TONE: Record<TextTone, string> = {
  default: "text-foreground",
  secondary: "text-muted-foreground",
  accent: "text-primary",
  success: "text-green-800 dark:text-green-300",
  destructive: "text-destructive",
};

const ALIGN = { start: "text-start", center: "text-center", end: "text-end" } as const;

const CLAMP: Record<number, string> = {
  1: "block max-w-full truncate",
  2: "line-clamp-2",
  3: "line-clamp-3",
  4: "line-clamp-4",
  5: "line-clamp-5",
  6: "line-clamp-6",
};

const HEADING: ReadonlySet<TextVariant> = new Set(["title-1", "title-2", "title-2-medium", "title-3"]);
const defaultWeight = (variant: TextVariant): TextWeight => (variant === "title-2-medium" ? "medium" : "regular");

/**
 * Text in the Muse type ramp and the system font, after the Muse web app's
 * HatchText and Muse UI's Text: a variant picks the size and line height, a
 * weight and a tone the rest. `dir="auto"` lets a line in Arabic or Hebrew
 * start at the right.
 *
 * @guidance Ordinary copy: headings, labels, body text, values, hints and
 * empty states. `variant` picks the size: `title-1` or `title-2` for a
 * screen's main heading, `title-3` for a section or card heading, `body` (the
 * default), `response` for long reading, `subheadline` and `footnote` for
 * supporting text, `caption-1` for the smallest labels, and `lg-title-*` for
 * a single large number or word; Tailwind's size names (`sm`, `base`, `lg`,
 * `2xl`, `3xl`) give the same sizes. `weight` is `regular` (the default),
 * `medium` or `semibold`; give a heading `weight="semibold"`. `tone` is
 * `secondary` for supporting text, `accent`, `success` or `destructive` for
 * emphasis; `lines` truncates. Content you compose yourself may use the
 * ramp's classes, such as `text-title-1`, directly.
 * @category Display
 */
export function Text({
  children,
  variant: variantOrSize = "body",
  weight,
  tone = "default",
  as,
  lines,
  align,
  numeric = false,
  htmlFor,
  id,
  className,
}: TextProps): ReactElement {
  const variant: TextVariant = variantOrSize in RAMP_OF ? RAMP_OF[variantOrSize as TextSize] : (variantOrSize as TextVariant);
  const Element = as ?? (HEADING.has(variant) ? "h2" : "p");
  return (
    <Element
      id={id}
      htmlFor={Element === "label" ? htmlFor : undefined}
      dir="auto"
      className={cx(
        "m-0 break-words",
        VARIANT[variant],
        WEIGHT[weight ?? defaultWeight(variant)],
        TONE[tone],
        align == null ? null : ALIGN[align],
        lines == null ? null : CLAMP[lines],
        numeric && "tabular-nums",
        className,
      )}
    >
      {children}
    </Element>
  );
}
