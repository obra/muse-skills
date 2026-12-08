/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
// Button and IconButton adapt Dreamer's UI components
// (fbcode/third-party/dreamer/clients/web/src/components/ui/button.tsx and
// icon-button.tsx): Base UI Button, a variant that picks the fill and colors
// set as `--btn-*` custom properties, an optional link form, loading and
// tooltip support. Sizes, type and states follow the Muse web app's own
// buttons (par-msl/hatch HatchButton, HatchIconButton, HatchButtonVariants),
// and colors are the Muse template's semantic roles.
import { Children, type ComponentPropsWithRef, type ReactElement, type ReactNode } from "react";
import { Button as BaseButton } from "@hatch/base-ui/button";
import { Glyph, GlyphSpinner, type GlyphBox, type IconSource } from "./glyph.js";
import { cx, FILLED_HOVER, FOCUS_RING, HOVER_FILL } from "./styles.js";
import { withTooltip } from "./tooltip.js";

export type ButtonVariant = "primary" | "secondary" | "outline" | "plain" | "destructive";
/** `sm` 32px, `md` 36px (the default), `lg` 44px: the Muse web app's button heights. */
export type ButtonSize = "sm" | "md" | "lg" | ButtonPx;
/** `sm` 32px, `md` 36px (the default), `lg` 44px, `xl` 48px. */
export type IconButtonSize = "sm" | "md" | "lg" | "xl" | IconButtonPx;
// The pixel strings were the only size names in 0.1.0; Spaces built on it
// keep typechecking when an edit updates the package.
type ButtonPx = "32" | "36" | "44";
/** `full` (the default), or `sm`, `md` and `lg` corners of 8, 12 and 16px; `large` is 0.1.0's name for `md`. */
export type ButtonRadius = "full" | "sm" | "md" | "lg" | "large";

// Fixed px rather than the theme's rounded-* names, so the corners match the
// Muse web app's in a Space whose theme predates the Muse radius scale.
const BUTTON_RADIUS: Record<ButtonRadius, string> = {
  full: "rounded-full",
  sm: "rounded-[8px]",
  md: "rounded-[12px]",
  lg: "rounded-[16px]",
  large: "rounded-[12px]",
};
type IconButtonPx = "32" | "36" | "44" | "48";

const BUTTON_PX: Record<ButtonSize, ButtonPx> = { sm: "32", md: "36", lg: "44", "32": "32", "36": "36", "44": "44" };
const ICON_BUTTON_PX: Record<IconButtonSize, IconButtonPx> = {
  sm: "32",
  md: "36",
  lg: "44",
  xl: "48",
  "32": "32",
  "36": "36",
  "44": "44",
  "48": "48",
};

// Each variant is a fill style plus the color roles it reads, as custom
// properties, so the fill recipes stay shared.
const COLORS: Record<ButtonVariant, string> = {
  primary: "[--btn-color:var(--primary)] [--btn-on-color:var(--primary-foreground)]",
  destructive: "[--btn-color:var(--destructive)] [--btn-on-color:var(--destructive-foreground)]",
  secondary: "[--btn-color:var(--secondary)] [--btn-on-color:var(--secondary-foreground)]",
  outline: "[--btn-on-color:var(--foreground)] [--btn-border:var(--border)]",
  plain: "[--btn-on-color:var(--foreground)]",
};

const FILLS: Record<ButtonVariant, string> = {
  primary: cx("bg-(--btn-color) text-(--btn-on-color)", FILLED_HOVER),
  destructive: cx("bg-(--btn-color) text-(--btn-on-color)", FILLED_HOVER),
  secondary: cx("bg-(--btn-color) text-(--btn-on-color)", FILLED_HOVER),
  outline: cx("border border-(--btn-border) text-(--btn-on-color)", HOVER_FILL),
  plain: cx("text-(--btn-on-color)", HOVER_FILL),
};

// Immediate hover and press with no scale; the ring only on keyboard focus;
// disabled reads from Base UI's data-disabled, which pairs with aria-disabled.
const BASE =
  "relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center whitespace-nowrap data-disabled:cursor-not-allowed data-disabled:opacity-50";

const BUTTON_SIZES: Record<ButtonPx, string> = {
  "32": "h-8 px-3 text-subheadline",
  "36": "h-9 px-3.5 text-subheadline font-medium",
  "44": "h-11 px-4 text-body-status font-medium",
};
const LEADING_ICON_PADDING: Record<ButtonPx, string> = { "32": "ps-2", "36": "ps-2.5", "44": "ps-3" };
const TRAILING_ICON_PADDING: Record<ButtonPx, string> = { "32": "pe-2", "36": "pe-2.5", "44": "pe-3" };

const ICON_BUTTON_SIZES: Record<IconButtonPx, string> = {
  "32": "size-8",
  "36": "size-9",
  "44": "size-11",
  "48": "size-12",
};
// HatchIconButton's icon box per size; the glyph paints at 75% of it.
const ICON_BUTTON_BOX: Record<IconButtonPx, GlyphBox> = { "32": 20, "36": 28, "44": 20, "48": 24 };

/** The class recipe shared by Button and Toolbar.Button. */
export function buttonClasses(options: {
  variant: ButtonVariant;
  size: ButtonSize;
  radius?: ButtonRadius;
  leadingIcon?: boolean;
  trailingIcon?: boolean;
  className?: string;
}): string {
  return cx(
    BASE,
    "gap-0.5",
    BUTTON_RADIUS[options.radius ?? "full"],
    COLORS[options.variant],
    FILLS[options.variant],
    BUTTON_SIZES[BUTTON_PX[options.size]],
    options.leadingIcon && LEADING_ICON_PADDING[BUTTON_PX[options.size]],
    options.trailingIcon && TRAILING_ICON_PADDING[BUTTON_PX[options.size]],
    FOCUS_RING,
    options.className,
  );
}

/** The class recipe shared by IconButton and icon-only Toolbar.Button. */
export function iconButtonClasses(options: {
  variant: ButtonVariant;
  size: IconButtonSize;
  className?: string;
}): string {
  return cx(
    BASE,
    "rounded-full",
    COLORS[options.variant],
    FILLS[options.variant],
    ICON_BUTTON_SIZES[ICON_BUTTON_PX[options.size]],
    FOCUS_RING,
    options.className,
  );
}

export function iconButtonBox(size: IconButtonSize): GlyphBox {
  return ICON_BUTTON_BOX[ICON_BUTTON_PX[size]];
}

const wrapStrings = (children: ReactNode) =>
  Children.map(children, (child) =>
    typeof child === "string" ? <span className="truncate">{child}</span> : child,
  );

type NativeButtonProps = Omit<ComponentPropsWithRef<"button">, "children" | "className" | "disabled">;

export type ButtonProps = NativeButtonProps & {
  children?: ReactNode;
  /** `primary` (default) fills with the accent; `secondary` a neutral fill; `outline`; `plain` (no fill); `destructive`. */
  variant?: ButtonVariant;
  /** `sm` (32px), `md` (36px, the default) or `lg` (44px). */
  size?: ButtonSize;
  /** `full` (the default), or `sm`, `md` or `lg` for 8, 12 or 16px corners. */
  radius?: ButtonRadius;
  /** A glyph from `@space/icons`, drawn before the label (20px box, 15px glyph). */
  icon?: IconSource;
  /** A glyph from `@space/icons`, drawn after the label (20px box, 15px glyph). */
  trailingIcon?: IconSource;
  /** Renders a link instead of a button. */
  href?: string;
  /** With `href`, opens in a new tab with `rel="noopener noreferrer"`. */
  external?: boolean;
  disabled?: boolean;
  /** Shows a spinner, disables the button and marks it busy. */
  loading?: boolean;
  /** Replaces the label while loading. */
  loadingText?: string;
  className?: string;
};

/**
 * A button after the Muse web app's: fully round, 14 or 17px medium label,
 * 20px glyphs. Disabled and loading buttons stay focusable and announced
 * (`aria-disabled`) but do nothing.
 *
 * @guidance The default action control. `variant` sets its weight: `primary`
 * for the one main action on a screen, `secondary` or `outline` for the
 * others, `plain` in dense rows, `destructive` for deleting. `icon` takes an
 * icon, `href` makes it a link, and `loading` shows that its action is
 * running. `size` is `sm`, `md` (the default) or `lg`: 32, 36 and 44px; use
 * `lg` for a sheet's or a form's main button.
 * @category Actions
 */
export function Button({
  variant = "primary",
  size = "md",
  radius = "full",
  icon,
  trailingIcon,
  href,
  external = false,
  disabled = false,
  loading = false,
  loadingText,
  children,
  className,
  type,
  ...rest
}: ButtonProps): ReactElement {
  const classes = buttonClasses({
    variant,
    size,
    radius,
    leadingIcon: icon != null || loading,
    trailingIcon: trailingIcon != null && !loading,
    className,
  });
  const content = loading ? (
    <>
      <GlyphSpinner box={20} className="m-0.5" />
      {loadingText == null ? wrapStrings(children) : <span className="truncate">{loadingText}</span>}
    </>
  ) : (
    <>
      {icon == null ? null : <Glyph glyph={icon} box={20} className="m-0.5" />}
      {wrapStrings(children)}
      {trailingIcon == null ? null : <Glyph glyph={trailingIcon} box={20} className="m-0.5" />}
    </>
  );
  if (href != null) {
    // A link keeps its link role (Base UI's non-native button would announce
    // a button); disabled, it drops its href and keeps the disabled look.
    const inert = disabled || loading;
    const { onClick, ...anchorProps } = rest as unknown as ComponentPropsWithRef<"a">;
    return (
      <a
        {...anchorProps}
        onClick={(event) => {
          if (inert) {
            event.preventDefault();
            return;
          }
          onClick?.(event);
        }}
        href={inert ? undefined : href}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
        aria-disabled={inert || undefined}
        aria-busy={loading || undefined}
        data-disabled={inert ? "" : undefined}
        className={classes}
      >
        {content}
      </a>
    );
  }
  return (
    <BaseButton
      {...rest}
      type={type ?? "button"}
      disabled={disabled || loading}
      focusableWhenDisabled
      aria-busy={loading || undefined}
      className={classes}
    >
      {content}
    </BaseButton>
  );
}

export type IconButtonProps = Omit<NativeButtonProps, "aria-label"> & {
  /** A glyph from `@space/icons`. */
  icon: IconSource;
  /** The accessible name; required because the button has no text. */
  label: string;
  /** `plain` (default), `secondary`, `outline`, `primary` or `destructive`. */
  variant?: ButtonVariant;
  /** `sm` (32px), `md` (36px, the default), `lg` (44px) or `xl` (48px), with glyph boxes of 20, 28, 20 and 24px. */
  size?: IconButtonSize;
  disabled?: boolean;
  loading?: boolean;
  /** Text shown on hover and keyboard focus. */
  tooltip?: string;
  /** Hover delay before the tooltip, in ms (default 500). */
  tooltipDelay?: number;
  className?: string;
};

/**
 * A round icon-only button after the Muse web app's. `label` names it for
 * assistive tech; `tooltip` shows a visible hint on hover and focus.
 *
 * @guidance An icon-only button. `label` is required and names the button;
 * `tooltip` is the text to show on hover and focus, usually the same words. `size` is `sm`, `md` (the default), `lg` or
 * `xl`: 32, 36, 44 and 48px.
 * @category Actions
 */
export function IconButton({
  icon,
  label,
  variant = "plain",
  size = "md",
  disabled = false,
  loading = false,
  tooltip,
  tooltipDelay = 500,
  className,
  type = "button",
  ...rest
}: IconButtonProps): ReactElement {
  const box = ICON_BUTTON_BOX[ICON_BUTTON_PX[size]];
  const button = (
    <BaseButton
      {...rest}
      type={type}
      aria-label={label}
      disabled={disabled || loading}
      focusableWhenDisabled
      aria-busy={loading || undefined}
      className={iconButtonClasses({ variant, size, className })}
    >
      {loading ? (
        <GlyphSpinner box={box} className="m-0.5" />
      ) : (
        <Glyph glyph={icon} box={box} className="m-0.5" />
      )}
    </BaseButton>
  );
  return withTooltip(button, tooltip, tooltipDelay);
}
