/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import { useState, type ReactElement, type ReactNode } from "react";
import { Select as BaseSelect } from "@hatch/base-ui/select";
import { FIELD_BOX, FieldFrame, type FieldProps } from "./field.js";
import { Glyph } from "./glyph.js";
import { CheckGlyph, ChevronDownGlyph } from "./glyphs.js";
import {
  cx,
  ELEVATION_3,
  FILLED_HOVER,
  HIGHLIGHT_FILL,
  NO_INSETS,
  POPUP_SURFACE,
  POPUP_TRANSITION,
  readSafeAreaInsets,
  type SafeAreaInsets,
} from "./styles.js";

const EDGE_GAP = 6;

export type SelectOption = {
  value: string;
  label: ReactNode;
  disabled?: boolean;
};

export type SelectProps = FieldProps & {
  options: readonly SelectOption[];
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
  /** Shown in the field while nothing is chosen. */
  placeholder?: ReactNode;
  /** Names the field when there is no `label`. */
  "aria-label"?: string;
  /** Sets the layout of the whole field (width, margin, flex). */
  className?: string;
};

/**
 * Picks one option from a list that opens under the field. The field is the
 * Input's filled box; the list is the Menu's translucent panel, as wide as
 * the field, kept inside the safe viewport and scrolling when it would not
 * fit. Arrow keys move, typing jumps to a label.
 *
 * @guidance One choice from a list too long to show at once, about six options
 * or more; for fewer, use `RadioGroup` or `ToggleGroup`. `options` is `{
 * value, label }[]`. `placeholder` defaults to the English "Choose".
 * @category Forms
 */
export function Select({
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
  placeholder = "Choose",
  "aria-label": ariaLabel,
  className,
}: SelectProps): ReactElement {
  const [insets, setInsets] = useState<SafeAreaInsets>(NO_INSETS);
  return (
    <FieldFrame
      label={label}
      description={description}
      error={error}
      required={required}
      disabled={disabled}
      name={name}
      className={className}
    >
      <BaseSelect.Root
        items={options.map((o) => ({ value: o.value, label: o.label }))}
        value={value}
        defaultValue={defaultValue}
        onValueChange={onValueChange == null ? undefined : (next) => onValueChange(next)}
        onOpenChange={(open) => {
          if (open) setInsets(readSafeAreaInsets());
        }}
        required={required}
      >
        <BaseSelect.Trigger
          aria-label={ariaLabel}
          className={cx(FIELD_BOX, FILLED_HOVER, "flex h-11 cursor-pointer items-center gap-1.5 ps-4 pe-2 text-start")}
        >
          <BaseSelect.Value
            placeholder={placeholder}
            className="min-w-0 flex-1 truncate data-placeholder:text-muted-foreground"
          />
          <BaseSelect.Icon className="flex text-muted-foreground">
            <Glyph glyph={ChevronDownGlyph} box={20} />
          </BaseSelect.Icon>
        </BaseSelect.Trigger>
        <BaseSelect.Portal>
          <BaseSelect.Positioner
            sideOffset={EDGE_GAP}
            alignItemWithTrigger={false}
            collisionPadding={{
              top: insets.top + EDGE_GAP,
              right: insets.right + EDGE_GAP,
              bottom: insets.bottom + EDGE_GAP,
              left: insets.left + EDGE_GAP,
            }}
            className="z-50 outline-none"
          >
            <BaseSelect.Popup
              className={cx(
                POPUP_SURFACE,
                "max-h-(--available-height) w-(--anchor-width) min-w-40 overflow-y-auto rounded-[16px] p-1.5",
                ELEVATION_3,
                POPUP_TRANSITION,
              )}
            >
              <BaseSelect.List>
                {options.map((o) => (
                  <BaseSelect.Item
                    key={o.value}
                    value={o.value}
                    disabled={o.disabled}
                    className={cx(
                      "flex cursor-pointer items-center gap-1.5 rounded-[12px] px-2 py-1.5 text-subheadline outline-none select-none data-disabled:cursor-default data-disabled:opacity-50",
                      HIGHLIGHT_FILL,
                    )}
                  >
                    <span className="flex w-5 shrink-0">
                      <BaseSelect.ItemIndicator className="flex">
                        <Glyph glyph={CheckGlyph} box={20} />
                      </BaseSelect.ItemIndicator>
                    </span>
                    <BaseSelect.ItemText className="min-w-0 flex-1">{o.label}</BaseSelect.ItemText>
                  </BaseSelect.Item>
                ))}
              </BaseSelect.List>
            </BaseSelect.Popup>
          </BaseSelect.Positioner>
        </BaseSelect.Portal>
      </BaseSelect.Root>
    </FieldFrame>
  );
}
