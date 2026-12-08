/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement, ReactNode } from "react";
import { Field as BaseField } from "@hatch/base-ui/field";
import { NumberField as BaseNumberField } from "@hatch/base-ui/number-field";
import { ERROR, HINT, RequiredMark, type FieldProps } from "./field.js";
import { Glyph } from "./glyph.js";
import { MinusGlyph, PlusGlyph } from "./glyphs.js";
import { cx, FILLED_HOVER, FOCUS_RING } from "./styles.js";

export type NumberFieldProps = FieldProps & {
  value?: number | null;
  defaultValue?: number;
  onValueChange?: (value: number | null) => void;
  min?: number;
  max?: number;
  /** The amount one press changes the value by; `"any"` steps by 1 and accepts any typed value. */
  step?: number | "any";
  /** A short unit after the number, such as "kg" or "cups". */
  unit?: ReactNode;
  /** How the number reads, as `Intl.NumberFormat` options. */
  format?: Intl.NumberFormatOptions;
  /** Names the field when there is no `label`. */
  "aria-label"?: string;
  /** Accessible names of the minus and plus buttons. */
  decrementLabel?: string;
  incrementLabel?: string;
  className?: string;
};

const STEP =
  "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-secondary text-secondary-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50";

/**
 * A small count set with minus and plus, kept within `min` and `max`: two
 * 36px round buttons around the number, which can also be typed. With a
 * `label` it is a row: the label at the start, the stepper at the end.
 *
 * @guidance A small count set with minus and plus: servings, guests, nights.
 * With `label` it is a row. `decrementLabel` and `incrementLabel` default to
 * the English "Decrease" and "Increase".
 * @category Forms
 */
export function NumberField({
  label,
  description,
  error,
  required,
  disabled,
  name,
  value,
  defaultValue,
  onValueChange,
  min,
  max,
  step = 1,
  unit,
  format,
  "aria-label": ariaLabel,
  decrementLabel = "Decrease",
  incrementLabel = "Increase",
  className,
}: NumberFieldProps): ReactElement {
  const invalid = error != null && error !== false;
  return (
    <BaseField.Root
      name={name}
      invalid={invalid}
      disabled={disabled}
      className={cx("flex w-full flex-col gap-1", className)}
    >
      <BaseNumberField.Root
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange == null ? undefined : (next) => onValueChange(next)}
        min={min}
        max={max}
        step={step}
        format={format}
        required={required}
        className="flex min-h-11 items-center gap-3"
      >
        {label == null ? null : (
          <BaseField.Label className="min-w-0 flex-1 px-2 text-subheadline">
            {label}
            <RequiredMark required={required} />
          </BaseField.Label>
        )}
        <BaseNumberField.Group className="flex shrink-0 items-center gap-1">
          <BaseNumberField.Decrement aria-label={decrementLabel} className={cx(STEP, FILLED_HOVER, FOCUS_RING)}>
            <Glyph glyph={MinusGlyph} box={28} />
          </BaseNumberField.Decrement>
          <span className="flex min-w-12 items-baseline justify-center gap-1 px-1">
            <BaseNumberField.Input
              aria-label={label == null ? ariaLabel : undefined}
              className="w-[4ch] min-w-0 rounded-[8px] bg-transparent text-center text-body font-medium tabular-nums field-sizing-content focus-visible:outline-2 focus-visible:outline-ring data-invalid:text-destructive"
            />
            {unit == null ? null : <span className="text-footnote text-muted-foreground">{unit}</span>}
          </span>
          <BaseNumberField.Increment aria-label={incrementLabel} className={cx(STEP, FILLED_HOVER, FOCUS_RING)}>
            <Glyph glyph={PlusGlyph} box={28} />
          </BaseNumberField.Increment>
        </BaseNumberField.Group>
      </BaseNumberField.Root>
      {description == null ? null : <BaseField.Description className={HINT}>{description}</BaseField.Description>}
      {invalid ? (
        <BaseField.Error match className={ERROR}>
          {error}
        </BaseField.Error>
      ) : null}
    </BaseField.Root>
  );
}
