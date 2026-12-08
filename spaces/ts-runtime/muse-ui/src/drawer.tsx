/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement, ReactNode } from "react";
import { Drawer as BaseDrawer } from "@hatch/base-ui/drawer";
import { Glyph } from "./glyph.js";
import { CloseGlyph } from "./glyphs.js";
import { cx, CLOSE_BUTTON, ELEVATION_3, MODAL_POPUP_CLIP } from "./styles.js";

export type DrawerProps = {
  /** The sheet's heading and accessible name. */
  title?: ReactNode;
  /** Supporting text under the title. */
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons pinned under the scrolling content, full width and stacked. */
  footer?: ReactNode;
  /** A button element that opens the sheet; omit to control it with `open`. */
  trigger?: ReactElement;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Names the sheet when there is no `title`. */
  "aria-label"?: string;
  /** The close button's accessible name (default the English "Close"). */
  closeLabel?: string;
  /** Hide the close button, for a sheet whose footer owns every way out. */
  hideCloseButton?: boolean;
  className?: string;
};

// HatchSheet's scrim: a light veil (fill-blur-ultrathin), not a dark one.
const SHEET_BACKDROP =
  "fixed inset-0 z-50 bg-white/42 transition-opacity duration-300 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none dark:bg-white/6 opacity-[calc(1-var(--drawer-swipe-progress,0))]";

/**
 * A sheet that slides up from the bottom, the phone's way to go deeper
 * without leaving the page: an item's detail, filters, a short form. A
 * swipe down, the backdrop or Escape closes it; focus moves in and returns
 * to the trigger. It stays clear of the home indicator, and on wider
 * screens it is a 32rem sheet at the bottom center. It follows HatchSheet:
 * 24px corners on the page color, a light scrim, 16px insets and a close
 * button at the top end.
 *
 * @guidance A bottom sheet: the phone's way to show an item's detail, filters
 * or a short form without leaving the page. Give it a `title`, the content as
 * children, and the buttons in `footer` with `size="lg"`; a button closes it
 * as `<Drawer.Close render={<Button size="lg">Done</Button>} />`. It pads for the bottom and side insets.
 * `closeLabel` defaults to the English "Close".
 * @category Overlays
 */
function DrawerRoot({
  title,
  description,
  children,
  footer,
  trigger,
  open,
  defaultOpen,
  onOpenChange,
  "aria-label": ariaLabel,
  closeLabel = "Close",
  hideCloseButton = false,
  className,
}: DrawerProps): ReactElement {
  return (
    <BaseDrawer.Root
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange == null ? undefined : (next) => onOpenChange(next)}
      swipeDirection="down"
    >
      {trigger == null ? null : <BaseDrawer.Trigger render={trigger} />}
      <BaseDrawer.Portal>
        <BaseDrawer.Backdrop className={SHEET_BACKDROP} />
        <BaseDrawer.Viewport className="fixed inset-0 z-50 flex items-end justify-center px-safe pt-safe-offset-6">
          <BaseDrawer.Popup
            aria-label={title == null ? ariaLabel : undefined}
            className={cx(
              "relative flex max-h-full w-full max-w-lg flex-col rounded-t-[24px] bg-background text-foreground outline-none",
              MODAL_POPUP_CLIP,
              "translate-y-[var(--drawer-swipe-movement-y,0px)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] data-swiping:duration-0 data-starting-style:translate-y-full data-ending-style:translate-y-full motion-reduce:transition-none",
              ELEVATION_3,
              className,
            )}
          >
            <div aria-hidden="true" className="mx-auto mt-3 mb-1 h-1 w-12 shrink-0 rounded-full bg-foreground/15" />
            {hideCloseButton ? null : (
              <BaseDrawer.Close aria-label={closeLabel} className={cx(CLOSE_BUTTON, "absolute end-4 top-4 z-10")}>
                <Glyph glyph={CloseGlyph} box={20} className="m-0.5" />
              </BaseDrawer.Close>
            )}
            <BaseDrawer.Content
              className={cx(
                "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-2",
                footer == null ? "pb-safe-offset-4" : "pb-4",
              )}
            >
              {title == null && description == null ? null : (
                <div className={cx("flex flex-col gap-1.5", !hideCloseButton && "pe-10")}>
                  {title == null ? null : <BaseDrawer.Title className="text-body font-semibold">{title}</BaseDrawer.Title>}
                  {description == null ? null : (
                    <BaseDrawer.Description className="text-subheadline text-muted-foreground">{description}</BaseDrawer.Description>
                  )}
                </div>
              )}
              {children}
            </BaseDrawer.Content>
            {footer == null ? null : (
              <div className="flex shrink-0 flex-col gap-2 px-4 pt-2 pb-safe-offset-4 *:w-full">{footer}</div>
            )}
          </BaseDrawer.Popup>
        </BaseDrawer.Viewport>
      </BaseDrawer.Portal>
    </BaseDrawer.Root>
  );
}

export type DrawerCloseProps = {
  /** A button element that closes the sheet when activated. */
  render: ReactElement;
};

/** Closes the surrounding drawer: `<Drawer.Close render={<Button>Done</Button>} />`. */
function DrawerClose({ render }: DrawerCloseProps): ReactElement {
  return <BaseDrawer.Close render={render} />;
}

export const Drawer = Object.assign(DrawerRoot, { Close: DrawerClose });
