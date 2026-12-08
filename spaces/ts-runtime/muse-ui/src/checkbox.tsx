/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import { useId, type ReactElement, type ReactNode } from "react";
import { Checkbox as BaseCheckbox } from "@hatch/base-ui/checkbox";
import { Glyph } from "./glyph.js";
import { CheckGlyph, MinusGlyph } from "./glyphs.js";
import { cx, HOVER_FILL } from "./styles.js";

export type CheckboxProps = {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  /** Draws a dash: some of the items it stands for are checked. */
  indeterminate?: boolean;
  /** The text beside the box; the whole row toggles it. */
  label?: ReactNode;
  /** A second line under the label. */
  description?: ReactNode;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  value?: string;
  /** Names the box when there is no `label`. */
  "aria-label"?: string;
  className?: string;
};

// HatchCheckbox: a 16px filled box with 4px corners and a hairline border
// when off, the accent with a 12px check when on. The tap target reaches 32px.
const BOX =
  "relative inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-foreground/30 bg-secondary text-primary-foreground before:absolute before:-inset-2 before:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-checked:border-primary data-checked:bg-primary data-indeterminate:border-primary data-indeterminate:bg-primary data-disabled:cursor-not-allowed";

/**
 * A checkbox, alone or as a row with its label and a hint. The row is the
 * label, so a tap anywhere on it toggles the box.
 *
 * @guidance Marks something done or selected, such as a to-do or a packing
 * item. Pass `label`, and `description` for a hint, so the whole row toggles
 * it. For a setting that applies at once, use `Switch`.
 * @category Forms
 */
export function Checkbox({
  checked,
  defaultChecked,
  onCheckedChange,
  indeterminate,
  label,
  description,
  disabled,
  required,
  name,
  value,
  "aria-label": ariaLabel,
  className,
}: CheckboxProps): ReactElement {
  const box = (ids?: ChoiceIds) => (
    <BaseCheckbox.Root
      checked={checked}
      defaultChecked={defaultChecked}
      onCheckedChange={onCheckedChange == null ? undefined : (next) => onCheckedChange(next)}
      indeterminate={indeterminate}
      disabled={disabled}
      required={required}
      name={name}
      value={value}
      aria-label={label == null ? ariaLabel : undefined}
      aria-labelledby={ids?.labelId}
      aria-describedby={ids?.descriptionId}
      className={cx(BOX, label == null && cx("data-disabled:opacity-50", className))}
    >
      <BaseCheckbox.Indicator keepMounted={false} className="flex">
        <Glyph glyph={indeterminate === true ? MinusGlyph : CheckGlyph} box={16} />
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
  if (label == null) return box();
  return <ChoiceRow control={box} label={label} description={description} disabled={disabled} className={className} />;
}

/** The ids of a row's label and hint, for the control's `aria-labelledby` and `aria-describedby`. */
export type ChoiceIds = { labelId: string; descriptionId?: string };

/** A control at the start of a row with its label and an optional hint; the row is a `<label>`. */
export function ChoiceRow({
  control,
  label,
  description,
  disabled,
  className,
}: {
  control: (ids: ChoiceIds) => ReactNode;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}): ReactElement {
  const labelId = useId();
  const descriptionId = useId();
  return (
    <label
      className={cx(
        "flex min-h-11 items-start gap-3 rounded-[12px] px-2 py-3",
        disabled === true ? "cursor-not-allowed opacity-50" : cx("cursor-pointer", HOVER_FILL),
        className,
      )}
    >
      <span className="flex h-5 min-w-5 items-center justify-center">
        {control({ labelId, descriptionId: description == null ? undefined : descriptionId })}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span id={labelId} className="text-subheadline">
          {label}
        </span>
        {description == null ? null : (
          <span id={descriptionId} className="text-footnote text-muted-foreground">
            {description}
          </span>
        )}
      </span>
    </label>
  );
}
