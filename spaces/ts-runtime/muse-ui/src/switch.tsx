/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import { useId, type ReactElement, type ReactNode } from "react";
import { Switch as BaseSwitch } from "@hatch/base-ui/switch";
import { cx } from "./styles.js";

export type SwitchProps = {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  /** The setting it turns on and off, at the start of the row; the whole row toggles it. */
  label?: ReactNode;
  /** A second line under the label. */
  description?: ReactNode;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  /** Names the switch when there is no `label`. */
  "aria-label"?: string;
  className?: string;
};

// HatchSwitch's 28 size: a 46 × 28 track, the accent when on, with a 24px
// knob that stretches to 32px while pressed. On the monochrome accent in
// dark mode the track is near white, so the knob takes the accent's text
// color, as Hatch's --text-on-accent does.
const TRACK =
  "group inline-flex h-7 w-11.5 shrink-0 cursor-pointer items-center rounded-full bg-foreground/10 p-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-checked:bg-primary data-disabled:cursor-not-allowed dark:bg-foreground/18 dark:data-checked:bg-primary";
const THUMB =
  "block h-6 w-6 rounded-full bg-white shadow-sm transition-[translate,width] duration-150 ease-out data-checked:translate-x-4.5 rtl:data-checked:-translate-x-4.5 group-active:w-8 group-active:data-checked:translate-x-2.5 rtl:group-active:data-checked:-translate-x-2.5 group-data-disabled:w-6 motion-reduce:transition-none in-[:root:is(:not([data-hatch-accent]),[data-hatch-accent=monochrome])]:dark:data-checked:bg-primary-foreground";

/**
 * A switch for a setting that applies at once, alone or as a settings row:
 * the label and a hint at the start, the switch at the end.
 *
 * @guidance A setting that applies at once. With `label`, and `description`
 * for a hint, it is a settings row: the text at the start, the switch at the
 * end, and the whole row toggles it.
 * @category Forms
 */
export function Switch({
  checked,
  defaultChecked,
  onCheckedChange,
  label,
  description,
  disabled,
  required,
  name,
  "aria-label": ariaLabel,
  className,
}: SwitchProps): ReactElement {
  const labelId = useId();
  const descriptionId = useId();
  const control = (
    <BaseSwitch.Root
      checked={checked}
      defaultChecked={defaultChecked}
      onCheckedChange={onCheckedChange == null ? undefined : (next) => onCheckedChange(next)}
      disabled={disabled}
      required={required}
      name={name}
      aria-label={label == null ? ariaLabel : undefined}
      aria-labelledby={label == null ? undefined : labelId}
      aria-describedby={label == null || description == null ? undefined : descriptionId}
      className={cx(TRACK, label == null && cx("data-disabled:opacity-50", className))}
    >
      <BaseSwitch.Thumb className={THUMB} />
    </BaseSwitch.Root>
  );
  if (label == null) return control;
  return (
    <label
      className={cx(
        "flex min-h-11 items-center gap-3 py-2",
        disabled === true ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        className,
      )}
    >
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
      {control}
    </label>
  );
}
