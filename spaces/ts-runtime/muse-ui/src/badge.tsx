/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement, ReactNode } from "react";
import { Glyph, type IconSource } from "./glyph.js";
import { cx } from "./styles.js";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "destructive";

export type BadgeProps = {
  children: ReactNode;
  /** `neutral` (default), `accent`, `success`, `warning` or `destructive`: a tint and its text color. */
  tone?: BadgeTone;
  /** A glyph from `@space/icons` before the label. */
  icon?: IconSource;
  className?: string;
};

const TONES: Record<BadgeTone, string> = {
  neutral: "bg-secondary text-secondary-foreground",
  accent: "bg-primary/12 text-primary dark:bg-primary/20",
  success: "bg-green-500/15 text-green-800 dark:text-green-300",
  warning: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  destructive: "bg-destructive/12 text-destructive dark:bg-destructive/20",
};

/**
 * A short label for a status, a category or a count: a 24px tinted pill in footnote type.
 *
 * @guidance A short status, category or count beside a label. `tone` is
 * `neutral`, `accent`, `success`, `warning` or `destructive`.
 * @category Display
 */
export function Badge({ children, tone = "neutral", icon, className }: BadgeProps): ReactElement {
  return (
    <span
      title={typeof children === "string" ? children : undefined}
      className={cx(
        "inline-flex h-6 max-w-full shrink-0 cursor-default items-center gap-1 rounded-full px-2 text-footnote font-medium whitespace-nowrap",
        icon != null && "ps-1.5",
        TONES[tone],
        className,
      )}
    >
      {icon == null ? null : <Glyph glyph={icon} box={16} />}
      <span className="truncate">{children}</span>
    </span>
  );
}
