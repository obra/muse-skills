/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import { useId, type ReactElement, type ReactNode } from "react";
import { Field as BaseField } from "@hatch/base-ui/field";
import { Radio as BaseRadio } from "@hatch/base-ui/radio";
import { RadioGroup as BaseRadioGroup } from "@hatch/base-ui/radio-group";
import { ChoiceRow } from "./checkbox.js";
import { ERROR, HINT, LABEL, RequiredMark, type FieldProps } from "./field.js";
import { DirectionScope } from "./direction.js";
import { cx } from "./styles.js";

export type RadioGroupOption = {
  value: string;
  label: ReactNode;
  /** A second line under the label. */
  description?: ReactNode;
  disabled?: boolean;
};

export type RadioGroupProps = FieldProps & {
  options: readonly RadioGroupOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Names the group when there is no `label`. */
  "aria-label"?: string;
  className?: string;
};

// Hatch's 20px radio: a 2px ring, the accent with a 10px dot when chosen.
const RADIO =
  "inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-foreground/30 data-disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-checked:border-primary data-checked:bg-primary";

/**
 * One choice from a few options, each a row with its radio, label and an
 * optional hint; the whole row picks it. Arrow keys move the choice.
 *
 * @guidance One choice from two to five options that each need a label or a
 * hint, shown as rows. `options` is `{ value, label, description? }[]`.
 * @category Forms
 */
export function RadioGroup({
  label,
  description,
  error,
  required,
  disabled,
  name,
  options,
  value,
  defaultValue,
  onValueChange,
  "aria-label": ariaLabel,
  className,
}: RadioGroupProps): ReactElement {
  const labelId = useId();
  const invalid = error != null && error !== false;
  return (
    <BaseField.Root
      name={name}
      invalid={invalid}
      disabled={disabled}
      className={cx("flex w-full flex-col gap-1", className)}
    >
      {label == null ? null : (
        <div id={labelId} className={LABEL}>
          {label}
          <RequiredMark required={required} />
        </div>
      )}
      <DirectionScope>
      <BaseRadioGroup
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange == null ? undefined : (next) => onValueChange(String(next))}
        required={required}
        aria-labelledby={label == null ? undefined : labelId}
        aria-label={label == null ? ariaLabel : undefined}
        className="flex flex-col"
      >
        {options.map((o) => (
          <ChoiceRow
            key={o.value}
            label={o.label}
            description={o.description}
            disabled={disabled === true || o.disabled === true}
            control={(ids) => (
              <BaseRadio.Root
                value={o.value}
                disabled={o.disabled}
                aria-labelledby={ids.labelId}
                aria-describedby={ids.descriptionId}
                className={RADIO}
              >
                <BaseRadio.Indicator className="size-2.5 rounded-full bg-primary-foreground" />
              </BaseRadio.Root>
            )}
          />
        ))}
      </BaseRadioGroup>
      </DirectionScope>
      {description == null ? null : <BaseField.Description className={HINT}>{description}</BaseField.Description>}
      {invalid ? (
        <BaseField.Error match className={ERROR}>
          {error}
        </BaseField.Error>
      ) : null}
    </BaseField.Root>
  );
}
