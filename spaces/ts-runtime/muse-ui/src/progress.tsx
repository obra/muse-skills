/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement, ReactNode } from "react";
import { Progress as BaseProgress } from "@hatch/base-ui/progress";
import { cx } from "./styles.js";

export type ProgressProps = {
  /** How much is done, from 0 to `max`; `null` shows a task whose length is unknown. */
  value: number | null;
  max?: number;
  /** Names the task, above the bar; it also names the bar. */
  label?: ReactNode;
  /** Shows the value at the end of the label row (default true with a label). */
  showValue?: boolean;
  /** How the value reads, as `Intl.NumberFormat` options (a percent by default). */
  format?: Intl.NumberFormatOptions;
  /** Names the bar when there is no `label`. */
  "aria-label"?: string;
  className?: string;
};

/**
 * How much of a task is done: a 6px bar filled with the accent, under an optional label row.
 *
 * @guidance How much of a task is done, as a bar; `value` is `null` when its
 * length is unknown.
 * @category Display
 */
export function Progress({
  value,
  max = 100,
  label,
  showValue,
  format,
  "aria-label": ariaLabel,
  className,
}: ProgressProps): ReactElement {
  const valueShown = (showValue ?? label != null) && value != null;
  return (
    <BaseProgress.Root
      value={value}
      max={max}
      format={format}
      aria-label={label == null ? ariaLabel : undefined}
      className={cx("flex w-full flex-col gap-2", className)}
    >
      {label == null && !valueShown ? null : (
        <div className="flex items-baseline gap-3 px-2">
          {label == null ? <span className="flex-1" /> : (
            <BaseProgress.Label className="min-w-0 flex-1 text-subheadline text-muted-foreground">{label}</BaseProgress.Label>
          )}
          {valueShown ? <BaseProgress.Value className="text-subheadline font-medium tabular-nums" /> : null}
        </div>
      )}
      <BaseProgress.Track className="h-1.5 w-full cursor-default overflow-hidden rounded-full bg-foreground/10 dark:bg-foreground/12">
        <BaseProgress.Indicator className="block h-full rounded-full bg-primary transition-[width] duration-300 ease-out data-indeterminate:w-1/3 motion-safe:data-indeterminate:animate-pulse motion-reduce:transition-none" />
      </BaseProgress.Track>
    </BaseProgress.Root>
  );
}
