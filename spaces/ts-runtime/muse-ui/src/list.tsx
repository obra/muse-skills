/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement, ReactNode } from "react";
import { Glyph, type IconSource } from "./glyph.js";
import { ChevronRightGlyph } from "./glyphs.js";
import { cx } from "./styles.js";

export type ListProps = {
  /** `List.Item` elements. */
  children: ReactNode;
  /** Names the list for screen readers. */
  label?: string;
  className?: string;
};

export type ListItemProps = {
  /** The row's main text. */
  label: ReactNode;
  /** A second line under the label. */
  description?: ReactNode;
  /** An icon from `@space/icons` at the start (20px box). */
  icon?: IconSource;
  /** Anything else at the start instead of `icon`, such as an `Avatar` or a thumbnail. */
  leading?: ReactNode;
  /** At the end: a value, a `Badge`, a time, or a control such as a `Switch`. */
  trailing?: ReactNode;
  /** Makes the row a link. */
  href?: string;
  /** Makes the row a button. */
  onClick?: () => void;
  /** Draws a chevron at the end, for a row that opens a deeper view. */
  chevron?: boolean;
  selected?: boolean;
  disabled?: boolean;
  className?: string;
};

/**
 * A list of rows, such as people, items or settings, after HatchListCell:
 * 52px rows with a hairline between them that starts at the text, not under
 * the leading icon, and clears where a row is hovered.
 *
 * @guidance Rows of settings, people or plain items; use it instead of
 * hand-made rows and dividers. A collection with pictures (recipes, places,
 * posts) can be your own cards or grid instead. Each `List.Item` takes `icon` or `leading` (such as an
 * `Avatar`) at the start, `trailing` (a value, a `Badge` or a `Switch`) at the
 * end, `onClick` or `href` to make the row pressable, and `chevron` when it
 * opens a deeper view.
 * @category Structure
 */
function ListRoot({ children, label, className }: ListProps): ReactElement {
  return (
    <ul aria-label={label} className={cx("flex w-full flex-col", className)}>
      {children}
    </ul>
  );
}

const TEXT_COLUMN = "flex min-w-0 flex-1 flex-col gap-0.5";

// A pressable row's link or button holds only the row's text, and its ::after
// covers the whole row. So the row presses anywhere, and a control in
// `leading` or `trailing` is a sibling of the button, never inside it.
// `min-h-0` undoes the template's 32px minimum for buttons, which would make a
// one-line pressable row taller than a plain one.
const PRESS_TARGET = cx(
  TEXT_COLUMN,
  "min-h-0 cursor-pointer justify-center text-start outline-none after:absolute after:inset-0 after:rounded-[12px]",
);

// The row fills on hover, fills more while its own target is pressed (not a
// control in `trailing`), and takes the focus ring for its target.
const PRESSABLE_ROW =
  "relative cursor-pointer hover:bg-foreground/5 has-[[data-row-action]:active]:bg-foreground/10 dark:hover:bg-foreground/12 dark:has-[[data-row-action]:active]:bg-foreground/18 has-[[data-row-action]:focus-visible]:outline-2 has-[[data-row-action]:focus-visible]:outline-offset-2 has-[[data-row-action]:focus-visible]:outline-ring";

// Lifts `leading` and `trailing` above the press target: a control in them
// takes its own clicks, while text and pictures let clicks through to the row.
const ABOVE_PRESS_TARGET =
  "relative z-[1] pointer-events-none [&_:is(a,button,input,select,textarea,label,[tabindex])]:pointer-events-auto";

function ListItem({
  label,
  description,
  icon,
  leading,
  trailing,
  href,
  onClick,
  chevron = false,
  selected = false,
  disabled = false,
  className,
}: ListItemProps): ReactElement {
  const interactive = (href != null || onClick != null) && !disabled;
  const raise = interactive ? ABOVE_PRESS_TARGET : undefined;
  const text = (
    <>
      <span className={cx("truncate text-subheadline", disabled && "text-muted-foreground")}>{label}</span>
      {description == null ? null : (
        <span className="line-clamp-2 text-caption-1 text-muted-foreground">{description}</span>
      )}
    </>
  );
  return (
    <li className={cx("group/item", className)}>
      <div
        data-pressable={interactive ? "" : undefined}
        aria-disabled={disabled ? true : undefined}
        className={cx(
          "flex w-full items-center gap-2.5 rounded-[12px] px-4 text-start",
          selected && "bg-foreground/5 dark:bg-foreground/12",
          interactive ? PRESSABLE_ROW : "cursor-default",
        )}
      >
        {leading != null ? (
          <span className={cx("flex shrink-0 items-center", raise)}>{leading}</span>
        ) : icon == null ? null : (
          <Glyph glyph={icon} box={20} className="text-muted-foreground" />
        )}
        <span
          className={cx(
            "flex min-h-13 min-w-0 flex-1 items-center gap-2.5 self-stretch border-b border-border py-3",
            // The divider clears when either row it separates is filled: this
            // one hovered or focused, or the next one, if the next one presses.
            "group-last/item:border-transparent [li:has(+li>[data-pressable]:hover)_&]:border-transparent [li:has(+li>[data-pressable]_:focus-visible)_&]:border-transparent",
            interactive && "group-hover/item:border-transparent group-has-focus-visible/item:border-transparent",
          )}
        >
          {interactive && href != null ? (
            <a href={href} data-row-action="" aria-current={selected ? "page" : undefined} className={PRESS_TARGET}>
              {text}
            </a>
          ) : interactive ? (
            <button
              type="button"
              data-row-action=""
              onClick={onClick}
              aria-current={selected ? "true" : undefined}
              className={PRESS_TARGET}
            >
              {text}
            </button>
          ) : (
            <span className={TEXT_COLUMN}>{text}</span>
          )}
          {trailing == null ? null : (
            <span className={cx("flex shrink-0 items-center gap-2 text-subheadline text-muted-foreground", raise)}>
              {trailing}
            </span>
          )}
          {chevron ? <Glyph glyph={ChevronRightGlyph} box={20} className="-me-1 text-muted-foreground rtl:-scale-x-100" /> : null}
        </span>
      </div>
    </li>
  );
}

export const List = Object.assign(ListRoot, { Item: ListItem });
