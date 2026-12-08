/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import { useCallback, useLayoutEffect, useRef, type ComponentPropsWithRef, type ReactElement, type Ref } from "react";
import { Field as BaseField } from "@hatch/base-ui/field";
import { Input as BaseInput } from "@hatch/base-ui/input";
import { FIELD_BOX, FieldFrame, type FieldProps } from "./field.js";
import { Glyph, type IconSource } from "./glyph.js";
import { cx } from "./styles.js";

type NativeInputProps = Omit<
  ComponentPropsWithRef<"input">,
  "className" | "size" | "type" | "value" | "defaultValue" | "disabled" | "required" | "name"
>;

export type InputProps = NativeInputProps &
  FieldProps & {
    value?: string;
    defaultValue?: string;
    /** Called with the new text on every change. */
    onValueChange?: (value: string) => void;
    type?: "text" | "email" | "number" | "password" | "search" | "tel" | "url" | "date" | "time" | "datetime-local" | "month" | "week";
    /** A glyph from `@space/icons`, drawn at the start of the field. */
    icon?: IconSource;
    /** Sets the layout of the whole field (width, margin, flex). */
    className?: string;
  };

/**
 * A text field after the Muse web app's HatchInput: a 44px filled box with
 * 16px corners under its label, with a hint and an error under it. Without a
 * `label`, pass `aria-label`.
 *
 * @guidance A single-line text field; use it instead of `<input>`. `type` sets
 * the keyboard (`email`, `number`, `search`, `tel`, `url`, `password`) or a
 * date or time picker (`date`, `time`, `datetime-local`), and `icon` a leading icon, such as `SearchGlyph` for a search field. Show what
 * is wrong with the value in `error`. Spread the request field it feeds onto
 * it, as on an `<input>`: `<Input {...FIELDS.addItem.title} label="Title" />`.
 * @category Forms
 */
export function Input({
  label,
  description,
  error,
  required,
  disabled,
  name,
  icon,
  type = "text",
  onValueChange,
  className,
  ...rest
}: InputProps): ReactElement {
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
      <span className="relative flex items-center">
        {icon == null ? null : (
          <Glyph glyph={icon} box={20} className="pointer-events-none absolute start-3 text-muted-foreground" />
        )}
        <BaseInput
          {...rest}
          type={type}
          required={required}
          onValueChange={onValueChange == null ? undefined : (next) => onValueChange(next)}
          className={cx(FIELD_BOX, "h-11", icon != null && "ps-10")}
        />
      </span>
    </FieldFrame>
  );
}

type NativeTextareaProps = Omit<
  ComponentPropsWithRef<"textarea">,
  "className" | "value" | "defaultValue" | "disabled" | "required" | "name"
>;

export type TextareaProps = NativeTextareaProps &
  FieldProps & {
    value?: string;
    defaultValue?: string;
    onValueChange?: (value: string) => void;
    /** Sets the layout of the whole field (width, margin, flex). */
    className?: string;
  };

const fieldSizingSupported = (): boolean =>
  typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("field-sizing", "content");

/**
 * Grows a textarea with its text where `field-sizing: content` is missing
 * (Safari and Firefox), as HatchResizingTextArea does; CSS caps the height.
 */
function useAutoGrow(value: string | undefined, forwarded: Ref<HTMLTextAreaElement> | undefined) {
  const node = useRef<HTMLTextAreaElement | null>(null);
  const fit = useCallback(() => {
    const el = node.current;
    if (el == null || fieldSizingSupported()) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);
  useLayoutEffect(fit, [fit, value]);
  return useCallback(
    (el: HTMLTextAreaElement | null) => {
      node.current?.removeEventListener("input", fit);
      node.current = el;
      el?.addEventListener("input", fit);
      fit();
      if (typeof forwarded === "function") forwarded(el);
      else if (forwarded != null) (forwarded as { current: HTMLTextAreaElement | null }).current = el;
    },
    [fit, forwarded],
  );
}

/**
 * A multi-line text field after HatchTextArea: the same filled box, at least
 * three lines tall, growing with its text up to 15rem.
 *
 * @guidance A text field for a few lines, such as notes; it grows with its
 * text.
 * @category Forms
 */
export function Textarea({
  label,
  description,
  error,
  required,
  disabled,
  name,
  rows = 3,
  value,
  defaultValue,
  onValueChange,
  className,
  ref,
  ...rest
}: TextareaProps): ReactElement {
  const autoGrow = useAutoGrow(value, ref);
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
      <BaseField.Control
        render={<textarea rows={rows} {...rest} ref={autoGrow} />}
        value={value}
        defaultValue={defaultValue}
        required={required}
        onValueChange={onValueChange == null ? undefined : (next) => onValueChange(String(next))}
        className={cx(FIELD_BOX, "max-h-60 min-h-30 resize-none overflow-y-auto py-2.5 field-sizing-content")}
      />
    </FieldFrame>
  );
}
