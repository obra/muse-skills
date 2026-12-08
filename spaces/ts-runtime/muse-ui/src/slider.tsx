/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement, ReactNode } from "react";
import { Slider as BaseSlider } from "@hatch/base-ui/slider";
import { DirectionScope } from "./direction.js";
import { cx } from "./styles.js";

export type SliderProps = {
  value?: number;
  defaultValue?: number;
  /** Called while the thumb moves. */
  onValueChange?: (value: number) => void;
  /** Called once when the user lets go. */
  onValueCommitted?: (value: number) => void;
  min?: number;
  max?: number;
  /** The snap increment; `"any"` snaps to a hundredth of the range. */
  step?: number | "any";
  /** The label above the track; it also names the thumb. */
  label?: ReactNode;
  /** Shows the value at the end of the label row (default true with a label). */
  showValue?: boolean;
  /** How the value reads, as `Intl.NumberFormat` options: `{ style: "percent" }`, `{ style: "currency", currency: "USD" }`. */
  format?: Intl.NumberFormatOptions;
  disabled?: boolean;
  name?: string;
  /** Names the thumb when there is no `label`. */
  "aria-label"?: string;
  className?: string;
};

/**
 * A value in a range, set by dragging: a 6px track filled with the accent
 * and a 24px knob in a 44px tall touch area, under a label row that shows
 * the formatted value.
 *
 * @guidance A value in a range where the feel matters more than the exact
 * number: volume, a budget, an intensity. `format` takes `Intl.NumberFormat`
 * options for the value it shows. For a small exact count, use `NumberField`.
 * @category Forms
 */
export function Slider({
  value,
  defaultValue,
  onValueChange,
  onValueCommitted,
  min = 0,
  max = 100,
  step = 1,
  label,
  showValue,
  format,
  disabled,
  name,
  "aria-label": ariaLabel,
  className,
}: SliderProps): ReactElement {
  const valueShown = showValue ?? label != null;
  return (
    <DirectionScope>
    <BaseSlider.Root
      value={value}
      defaultValue={defaultValue ?? (value === undefined ? min : undefined)}
      onValueChange={onValueChange == null ? undefined : (next) => onValueChange(single(next))}
      onValueCommitted={onValueCommitted == null ? undefined : (next) => onValueCommitted(single(next))}
      min={min}
      max={max}
      step={step === "any" ? (max - min) / 100 : step}
      format={format}
      disabled={disabled}
      name={name}
      className={cx("flex w-full flex-col data-disabled:opacity-50", className)}
    >
      {label == null && !valueShown ? null : (
        <div className="flex items-baseline gap-3 px-2">
          {label == null ? <span className="flex-1" /> : (
            <BaseSlider.Label className="min-w-0 flex-1 text-subheadline text-muted-foreground">{label}</BaseSlider.Label>
          )}
          {valueShown ? <BaseSlider.Value className="text-subheadline font-medium tabular-nums" /> : null}
        </div>
      )}
      <BaseSlider.Control className="flex h-11 w-full cursor-pointer touch-none items-center select-none data-disabled:cursor-not-allowed">
        <BaseSlider.Track className="h-1.5 w-full rounded-full bg-foreground/10 dark:bg-foreground/18">
          <BaseSlider.Indicator className="rounded-full bg-primary" />
          <BaseSlider.Thumb
            aria-label={label == null ? ariaLabel : undefined}
            className="size-6 cursor-ew-resize rounded-full bg-white shadow-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
          />
        </BaseSlider.Track>
      </BaseSlider.Control>
    </BaseSlider.Root>
    </DirectionScope>
  );
}

const single = (next: number | readonly number[]): number => (typeof next === "number" ? next : (next[0] ?? 0));
