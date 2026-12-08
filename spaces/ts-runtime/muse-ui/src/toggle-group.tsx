/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement, ReactNode } from "react";
import { Toggle as BaseToggle } from "@hatch/base-ui/toggle";
import { ToggleGroup as BaseToggleGroup } from "@hatch/base-ui/toggle-group";
import { useControllable } from "./field.js";
import { Glyph, type IconSource } from "./glyph.js";
import { DirectionScope } from "./direction.js";
import { cx, ELEVATION_1 } from "./styles.js";

export type ToggleGroupOption = {
  value: string;
  label: ReactNode;
  /** A glyph from `@space/icons` before the label. */
  icon?: IconSource;
  disabled?: boolean;
};

export type ToggleGroupProps = {
  /** The group's accessible name, such as "View" or "Range". */
  label: string;
  options: readonly ToggleGroupOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Stretch to the container's width, the options sharing it equally. */
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
};

// Pills in a fully round track, after HatchSegmentedToggle: every label in
// the text color, unselected icons muted, the chosen pill raised on the page
// color with elevation 1, and a 16px divider between two unselected pills.
// Pills are 32px, not Hatch's 28px: the Muse template gives every button a
// 32px minimum height.
export const SEGMENT_TRACK = "inline-flex items-center gap-0.5 rounded-full bg-secondary p-1";
export const SEGMENT =
  "relative inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-full px-5 text-subheadline font-medium whitespace-nowrap text-foreground select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring data-disabled:cursor-not-allowed data-disabled:opacity-50 [&>[data-segment-icon]]:text-muted-foreground";
export const SEGMENT_ON = cx(
  "bg-background [&>[data-segment-icon]]:text-foreground dark:bg-foreground/12",
  ELEVATION_1,
);
/** The divider before a segment whose neighbor before it is also unselected. */
export const SEGMENT_DIVIDER =
  "before:absolute before:-start-px before:top-1/2 before:h-4 before:w-px before:-translate-y-1/2 before:bg-border before:content-['']";
/** Compact segments size to their label between 80 and 224px. */
export const SEGMENT_COMPACT = "min-w-20 max-w-56";

/**
 * One of a few options, all shown at once as a segmented control. One option
 * is always chosen: pressing the chosen one keeps it. Arrow keys move
 * between options.
 *
 * @guidance A segmented control: one of two to four short options, all shown,
 * such as a view mode or a time range. `label` names it; `options` is `{
 * value, label, icon? }[]`; one option is always chosen.
 * @category Forms
 */
export function ToggleGroup({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  fullWidth = false,
  disabled,
  className,
}: ToggleGroupProps): ReactElement {
  const [current, setCurrent] = useControllable<string>(value, defaultValue ?? options[0]?.value ?? "", onValueChange);
  const selected = options.findIndex((o) => o.value === current);
  return (
    <DirectionScope>
    <BaseToggleGroup
      aria-label={label}
      value={current === "" ? [] : [current]}
      onValueChange={(next) => {
        const picked = next[0];
        if (typeof picked === "string" && picked !== current) setCurrent(picked);
      }}
      disabled={disabled}
      className={cx(SEGMENT_TRACK, fullWidth ? "flex w-full" : "max-w-full overflow-x-auto", className)}
    >
      {options.map((o, i) => (
        <BaseToggle
          key={o.value}
          value={o.value}
          disabled={o.disabled}
          className={cx(
            SEGMENT,
            fullWidth ? "flex-1" : SEGMENT_COMPACT,
            i === selected && SEGMENT_ON,
            i > 0 && i !== selected && i - 1 !== selected && SEGMENT_DIVIDER,
          )}
        >
          {o.icon == null ? null : (
            <span data-segment-icon="" className="flex">
              <Glyph glyph={o.icon} box={20} />
            </span>
          )}
          <span className="truncate">{o.label}</span>
        </BaseToggle>
      ))}
    </BaseToggleGroup>
    </DirectionScope>
  );
}
