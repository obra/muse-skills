/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import { useState, type ReactElement, type ReactNode } from "react";
import { Popover as BasePopover } from "@hatch/base-ui/popover";
import {
  cx,
  ELEVATION_3,
  NO_INSETS,
  POPUP_SURFACE,
  POPUP_TRANSITION,
  readSafeAreaInsets,
  type SafeAreaInsets,
} from "./styles.js";
import type { MenuAlign, MenuSide } from "./menu.js";

const EDGE_GAP = 4;

// HatchPopover also slides 8px in from its trigger side as it opens.
const SLIDE =
  "transition-[opacity,scale,translate] data-[side=bottom]:data-starting-style:-translate-y-2 data-[side=top]:data-starting-style:translate-y-2 data-[side=left]:data-starting-style:translate-x-2 data-[side=right]:data-starting-style:-translate-x-2";

export type PopoverProps = {
  /** A button element that opens the popover. */
  trigger: ReactElement;
  children: ReactNode;
  /** A heading at the top, which also names the popover. */
  title?: ReactNode;
  side?: MenuSide;
  align?: MenuAlign;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

/**
 * A small panel that opens over the page from its trigger, for a short
 * explanation or a few controls: the Menu's translucent surface, up to 25rem
 * wide, kept inside the safe viewport. Escape and an outside click close it.
 *
 * @guidance A short explanation or a few controls that open from a button,
 * such as an info icon. For a list of actions use `Menu`; for long content,
 * `Drawer`.
 * @category Overlays
 */
export function Popover({
  trigger,
  children,
  title,
  side = "bottom",
  align = "center",
  open,
  defaultOpen,
  onOpenChange,
  className,
}: PopoverProps): ReactElement {
  const [insets, setInsets] = useState<SafeAreaInsets>(NO_INSETS);
  return (
    <BasePopover.Root
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={(next) => {
        if (next) setInsets(readSafeAreaInsets());
        onOpenChange?.(next);
      }}
    >
      <BasePopover.Trigger render={trigger} />
      <BasePopover.Portal>
        <BasePopover.Positioner
          side={side}
          align={align}
          sideOffset={EDGE_GAP}
          collisionPadding={{
            top: insets.top + EDGE_GAP,
            right: insets.right + EDGE_GAP,
            bottom: insets.bottom + EDGE_GAP,
            left: insets.left + EDGE_GAP,
          }}
          className="z-50 outline-none"
        >
          <BasePopover.Popup
            className={cx(
              POPUP_SURFACE,
              "flex max-h-(--available-height) w-max max-w-[min(25rem,var(--available-width))] flex-col overflow-y-auto rounded-[32px] text-subheadline",
              ELEVATION_3,
              POPUP_TRANSITION,
              SLIDE,
              className,
            )}
          >
            {title == null ? null : (
              <BasePopover.Title className="ps-6 pe-4 pt-4 pb-2 text-title-3 font-semibold">{title}</BasePopover.Title>
            )}
            <div className={cx("flex flex-col gap-1 px-6", title == null ? "py-5" : "pb-6")}>{children}</div>
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
}
