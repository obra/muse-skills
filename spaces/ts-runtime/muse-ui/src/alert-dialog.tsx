/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
import type { ReactElement, ReactNode } from "react";
import { AlertDialog as BaseAlertDialog } from "@hatch/base-ui/alert-dialog";
import { Button } from "./button.js";
import { BACKDROP, cx, DIALOG_CORNERS, ELEVATION_3, MODAL_POPUP_CLIP, POPUP_TRANSITION } from "./styles.js";

export type AlertDialogProps = {
  /** The question, such as "Delete this list?". */
  title: ReactNode;
  /** What happens, such as "Its 12 items are deleted too.". */
  description?: ReactNode;
  /** The confirm button's label (default "Confirm"); name the action: "Delete". */
  confirmLabel?: string;
  /** The cancel button's label (default "Cancel"). */
  cancelLabel?: string;
  /** Draws the confirm button in the destructive color. */
  destructive?: boolean;
  /** Runs when the user confirms; the dialog then closes. */
  onConfirm: () => void;
  /** A button element that opens the dialog; omit to control it with `open`. */
  trigger?: ReactElement;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

/**
 * Asks the user to confirm an action before it happens, such as a delete
 * that cannot be undone. It has the Dialog's sheet, a title, a description
 * and two buttons; only the buttons close it (not an outside click), and
 * focus starts on Cancel.
 *
 * @guidance Confirms an action that deletes or can't be undone before it runs:
 * `title` asks the question, `description` says what happens, `confirmLabel`
 * names the action ("Delete"), `destructive` colors it, and `onConfirm` runs
 * it. The buttons default to the English "Confirm" and "Cancel".
 * @category Overlays
 */
export function AlertDialog({
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
  onConfirm,
  trigger,
  open,
  defaultOpen,
  onOpenChange,
  className,
}: AlertDialogProps): ReactElement {
  return (
    <BaseAlertDialog.Root
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange == null ? undefined : (next) => onOpenChange(next)}
    >
      {trigger == null ? null : <BaseAlertDialog.Trigger render={trigger} />}
      <BaseAlertDialog.Portal>
        <BaseAlertDialog.Backdrop className={BACKDROP} />
        <BaseAlertDialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center pt-safe-offset-4 pb-safe-offset-4 px-safe-offset-4">
          <BaseAlertDialog.Popup
            className={cx(
              "flex w-full max-w-[26rem] flex-col gap-6 bg-popover px-6 pt-4 pb-6 text-popover-foreground outline-none",
              MODAL_POPUP_CLIP,
              DIALOG_CORNERS,
              ELEVATION_3,
              POPUP_TRANSITION,
              className,
            )}
          >
            <div className="flex min-h-7 flex-col justify-center gap-1 max-sm:text-center">
              <BaseAlertDialog.Title className="text-title-3 font-semibold">{title}</BaseAlertDialog.Title>
              {description == null ? null : (
                <BaseAlertDialog.Description className="text-subheadline text-muted-foreground">
                  {description}
                </BaseAlertDialog.Description>
              )}
            </div>
            <div className="flex items-center gap-3 *:min-w-0 *:flex-1">
              <BaseAlertDialog.Close render={<Button variant="secondary" radius="md">{cancelLabel}</Button>} />
              <BaseAlertDialog.Close
                onClick={() => onConfirm()}
                render={
                  <Button variant={destructive ? "destructive" : "primary"} radius="md">
                    {confirmLabel}
                  </Button>
                }
              />
            </div>
          </BaseAlertDialog.Popup>
        </BaseAlertDialog.Viewport>
      </BaseAlertDialog.Portal>
    </BaseAlertDialog.Root>
  );
}
