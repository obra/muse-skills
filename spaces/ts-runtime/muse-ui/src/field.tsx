/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
// What the form controls share: the label, hint and error around a control
// (Base UI Field, which wires their ids and `aria-invalid`), the filled
// field box after the Muse web app's HatchInput, and a value that is either
// controlled or kept inside.
import { useCallback, useState, type ReactElement, type ReactNode } from "react";
import { Field as BaseField } from "@hatch/base-ui/field";
import { cx } from "./styles.js";

/** The props every labelled form control takes. */
export type FieldProps = {
  /** The visible label, which also names the control. */
  label?: ReactNode;
  /** A hint under the control. */
  description?: ReactNode;
  /** What is wrong with the value, under the control in the destructive color; marks it invalid. */
  error?: ReactNode;
  /** Marks the control required and adds an asterisk to the label. */
  required?: boolean;
  disabled?: boolean;
  /** The form field name. */
  name?: string;
};

// HatchInput's label and caption: 14px label and 13px caption, inset 8px.
export const LABEL = "px-2 text-subheadline text-muted-foreground";
export const HINT = "px-2 text-footnote text-muted-foreground";
export const ERROR = "px-2 text-footnote text-destructive";

// HatchInput's regular field: a 44px filled box with 16px corners and 14px
// text. Every Space's viewport sets `user-scalable=no`, so iOS Safari does not
// zoom the page when a 14px field takes focus (Hatch caps its own scale on iOS).
export const FIELD_BOX =
  "w-full min-w-0 rounded-[16px] bg-secondary px-3 text-subheadline text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring data-invalid:outline-2 data-invalid:-outline-offset-2 data-invalid:outline-destructive data-disabled:cursor-not-allowed data-disabled:opacity-50";

/** The required mark after a label, hidden from screen readers (the control says it is required). */
export function RequiredMark({ required }: { required?: boolean }): ReactElement | null {
  return required === true ? (
    <span aria-hidden="true">{" *"}</span>
  ) : null;
}

/** A labelled field: label, then the control, then the hint and the error. */
export function FieldFrame({
  label,
  description,
  error,
  required,
  disabled,
  name,
  className,
  children,
}: FieldProps & { className?: string; children: ReactNode }): ReactElement {
  return (
    <BaseField.Root
      name={name}
      invalid={error != null && error !== false}
      disabled={disabled}
      className={cx("flex w-full flex-col gap-1", className)}
    >
      {label == null ? null : (
        <BaseField.Label className={LABEL}>
          {label}
          <RequiredMark required={required} />
        </BaseField.Label>
      )}
      {children}
      {description == null ? null : <BaseField.Description className={HINT}>{description}</BaseField.Description>}
      {error == null || error === false ? null : (
        <BaseField.Error match className={ERROR}>
          {error}
        </BaseField.Error>
      )}
    </BaseField.Root>
  );
}

/**
 * A value the parent controls when it passes `value`, and the component keeps
 * otherwise, starting from `defaultValue`. `onChange` fires either way.
 */
export function useControllable<T>(
  value: T | undefined,
  defaultValue: T,
  onChange: ((next: T) => void) | undefined,
): [T, (next: T) => void] {
  const [inner, setInner] = useState<T>(defaultValue);
  const controlled = value !== undefined;
  const set = useCallback(
    (next: T) => {
      if (!controlled) setInner(next);
      onChange?.(next);
    },
    [controlled, onChange],
  );
  return [controlled ? value : inner, set];
}
