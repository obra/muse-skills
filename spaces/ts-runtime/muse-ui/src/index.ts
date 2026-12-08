/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
/**
 * Components for Muse-template Spaces, after the Muse web app's own.
 *
 * Each component's `@guidance` and `@category` tags are the Muse builder's
 * reference for it: `bun scripts/builder-guidance.ts` writes them, with this
 * note and each component's props, into GUIDANCE.md, which the Muse builder
 * prompt tells the builder to read.
 *
 * @guidance Use these components from `@hatch/muse-ui` for the app's controls
 * and frame, and follow each one's note below. Use the package's control
 * instead of hand-building one: a button is `Button` or `IconButton`, a field
 * `Input`, a check `Checkbox`. When the user asks for something custom, build
 * it the way they ask. Build on them when you need something they don't cover; the
 * content between them (a cover image, cards, a photo grid, a chart) is yours
 * to compose with Tailwind on the Muse colors and type sizes. An `icon` prop
 * takes an icon from `@space/icons`, as its glyph or its component
 * (`icon={PlusGlyph}` or `icon={PlusIcon}`); your own markup renders the
 * component at any pixel size (`<PlusIcon size={20} />`). An icon-only
 * control needs a `label`. Sizes and corners go by Tailwind's names: `size`
 * is `sm`, `md` (the default) or `lg`, and your own markup uses the theme's
 * `rounded-md` for a row or menu item, `rounded-lg` for a card or field and
 * `rounded-2xl` for a sheet. A form control takes a `label`, or `aria-label`
 * when there is no visible label; its other props are listed with it. Spread
 * the request field a control feeds onto it, as on an `<input>`
 * (`{...FIELDS.addItem.title}`).
 * A value `x` is controlled with `x` and `onXChange` (`checked` and
 * `onCheckedChange` for `Checkbox` and `Switch`) or left to the component
 * with `defaultX`.
 *
 * Where a note names an English default label, pass that prop in the
 * artifact's language when its interface uses another. For a control these
 * don't cover, import unstyled Base UI parts from `@hatch/base-ui/<part>`,
 * such as `import { Combobox } from "@hatch/base-ui/combobox"`.
 */
export {
  Button,
  IconButton,
  type ButtonProps,
  type ButtonRadius,
  type ButtonSize,
  type ButtonVariant,
  type IconButtonProps,
  type IconButtonSize,
} from "./button.js";
export { Accordion, type AccordionItemProps, type AccordionProps } from "./accordion.js";
export { AlertDialog, type AlertDialogProps } from "./alert-dialog.js";
export { Avatar, type AvatarProps, type AvatarSize } from "./avatar.js";
export { Badge, type BadgeProps, type BadgeTone } from "./badge.js";
export { Checkbox, type CheckboxProps } from "./checkbox.js";
export { Dialog, type DialogCloseProps, type DialogProps, type DialogSize } from "./dialog.js";
export { Drawer, type DrawerCloseProps, type DrawerProps } from "./drawer.js";
export { Input, Textarea, type InputProps, type TextareaProps } from "./input.js";
export { List, type ListItemProps, type ListProps } from "./list.js";
export {
  Menu,
  type MenuAlign,
  type MenuCheckboxItemProps,
  type MenuGroupProps,
  type MenuItemProps,
  type MenuProps,
  type MenuRadioGroupProps,
  type MenuRadioItemProps,
  type MenuSide,
} from "./menu.js";
export { NumberField, type NumberFieldProps } from "./number-field.js";
export { Popover, type PopoverProps } from "./popover.js";
export { Progress, type ProgressProps } from "./progress.js";
export { RadioGroup, type RadioGroupOption, type RadioGroupProps } from "./radio-group.js";
export { Select, type SelectOption, type SelectProps } from "./select.js";
export { Separator, type SeparatorProps } from "./separator.js";
export {
  Sidebar,
  type SidebarItemProps,
  type SidebarLayoutProps,
  type SidebarProps,
  type SidebarSearchProps,
} from "./sidebar.js";
export { Slider, type SliderProps } from "./slider.js";
export { Switch, type SwitchProps } from "./switch.js";
export { Tabs, type TabsProps, type TabsTabProps } from "./tabs.js";
export {
  Text,
  type TextElement,
  type TextProps,
  type TextTone,
  type TextSize,
  type TextVariant,
  type TextWeight,
} from "./text.js";
export type { IconSource } from "./glyph.js";
export { toast, type ToastOptions, type ToastType } from "./toast.js";
export { ToggleGroup, type ToggleGroupOption, type ToggleGroupProps } from "./toggle-group.js";
export { Toolbar, type ToolbarBackProps, type ToolbarButtonProps, type ToolbarProps } from "./toolbar.js";
export { TabBar, type TabBarItemProps, type TabBarProps } from "./tab-bar.js";
