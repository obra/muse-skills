/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
// `toast.add(...)` shows a short message at the top of the screen from
// anywhere: an event handler, an effect, a promise. The first call mounts the
// one toaster the package draws them in, in its own root at the end of the
// body, so a Space never sets up a provider.
import { useEffect, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Toast as BaseToast } from "@hatch/base-ui/toast";
import type { IconGlyph } from "@hatch/space-sdk/icons";
import { Glyph } from "./glyph.js";
import { CircleAlertGlyph, CircleCheckGlyph, CircleInfoGlyph, CircleXGlyph, CloseGlyph } from "./glyphs.js";
import { cx, ELEVATION_2, FILLED_HOVER, FOCUS_RING, HOVER_FILL } from "./styles.js";

export type ToastType = "success" | "error" | "warning" | "info";

export type ToastOptions = {
  title: ReactNode;
  description?: ReactNode;
  /** Draws its glyph, in the text color: success, error, warning or info. */
  type?: ToastType;
  /** Milliseconds before it closes on its own (default 4000); 0 keeps it, with a close button, until closed. */
  timeout?: number;
  /** Errors default to `high`, which screen readers announce at once. */
  priority?: "low" | "high";
  /** A button in the toast, such as Undo: `{ children: "Undo", onClick }`. */
  action?: { children: ReactNode; onClick: () => void };
  /** Pass an id to update the toast with that id in place. */
  id?: string;
  /** The close button's accessible name (default "Close"), shown when `timeout` is 0. */
  closeLabel?: string;
};

type ToastData = { closeLabel?: string };

const manager = BaseToast.createToastManager<ToastData>();

// HatchToaster's icons are monochrome; the glyph alone says which kind it is.
const GLYPH: Record<ToastType, IconGlyph> = {
  success: CircleCheckGlyph,
  error: CircleXGlyph,
  warning: CircleAlertGlyph,
  info: CircleInfoGlyph,
};

/** Sonner's default, which HatchToaster keeps. */
const DEFAULT_TIMEOUT = 4000;

// The manager only reaches a mounted provider, so calls made before the
// toaster's first commit wait here and run once it subscribes.
let mounted = false;
let ready = false;
const pending: Array<() => void> = [];
let nextId = 0;

function whenReady(run: () => void): void {
  if (ready) {
    run();
    return;
  }
  pending.push(run);
  if (mounted || typeof document === "undefined") return;
  mounted = true;
  const host = document.createElement("div");
  host.setAttribute("data-muse-ui-toaster", "");
  document.body.appendChild(host);
  createRoot(host).render(
    <>
      <Toaster />
      <FlushPending />
    </>,
  );
}

/** Runs after the provider's effects, so its subscription exists. */
function FlushPending(): null {
  useEffect(() => {
    ready = true;
    for (const run of pending.splice(0)) run();
  }, []);
  return null;
}

/**
 * Shows, updates and closes toasts. `add` returns the toast's id.
 *
 * @guidance Confirms that something happened, from anywhere: `toast.add({
 * title, description?, type?, action? })`, where `type` is `"success"`,
 * `"error"`, `"warning"` or `"info"` and `action` is `{ children, onClick }`,
 * such as Undo. It needs no provider and closes after 4 seconds; `timeout: 0`
 * keeps it with a close button, whose `closeLabel` defaults to the English
 * "Close".
 * @category Overlays
 */
export const toast = {
  add(options: ToastOptions): string {
    const { action, priority, id, closeLabel, ...rest } = options;
    nextId += 1;
    const toastId = id ?? `muse-toast-${nextId}`;
    whenReady(() =>
      manager.add({
        ...rest,
        timeout: rest.timeout ?? DEFAULT_TIMEOUT,
        id: toastId,
        priority: priority ?? (options.type === "error" ? "high" : "low"),
        actionProps: action == null ? undefined : { children: action.children, onClick: action.onClick },
        data: { closeLabel },
      }),
    );
    return toastId;
  },
  /** Closes one toast, or every toast without an id. */
  close(id?: string): void {
    whenReady(() => manager.close(id));
  },
};

function Toaster(): ReactElement {
  return (
    <BaseToast.Provider toastManager={manager} limit={3}>
      <BaseToast.Portal>
        <BaseToast.Viewport className="fixed inset-x-0 top-safe-offset-4 z-[60] mx-auto w-[calc(100%-2rem)] max-w-100 outline-none sm:top-safe-offset-6">
          <Toasts />
        </BaseToast.Viewport>
      </BaseToast.Portal>
    </BaseToast.Provider>
  );
}

function Toasts(): ReactElement[] {
  const { toasts } = BaseToast.useToastManager<ToastData>();
  return toasts.map((t) => {
    const glyph = t.type != null && t.type in GLYPH ? GLYPH[t.type as ToastType] : null;
    // A toast that waits to be dismissed gets a close button; the rest time out, as Hatch's do.
    const persistent = t.timeout === 0;
    return (
      <BaseToast.Root
        key={t.id}
        toast={t}
        swipeDirection="up"
        className={cx(
          "absolute inset-x-0 top-0 mx-auto w-max max-w-full origin-top select-none",
          "[--gap:0.5rem] [--peek:0.5rem] [--scale:calc(max(0,1-(var(--toast-index)*0.08)))] [--height:var(--toast-frontmost-height,var(--toast-height))]",
          "z-[calc(1000-var(--toast-index))] h-(--height) [transform:translateY(calc(var(--toast-swipe-movement-y)+(var(--toast-index)*var(--peek))))_scale(var(--scale))]",
          "data-expanded:h-(--toast-height) data-expanded:[transform:translateY(calc(var(--toast-offset-y)+(var(--toast-index)*var(--gap))+var(--toast-swipe-movement-y)))]",
          "data-limited:opacity-0 data-starting-style:[transform:translateY(-150%)] data-ending-style:opacity-0 data-ending-style:[transform:translateY(-150%)]",
          "[transition:transform_400ms_cubic-bezier(0.22,1,0.36,1),opacity_300ms,height_150ms] motion-reduce:transition-none",
        )}
      >
        <BaseToast.Content
          className={cx(
            "flex h-full min-h-15 items-center gap-2 overflow-hidden rounded-full bg-popover/75 p-3 text-popover-foreground backdrop-blur-[60px] dark:bg-secondary/80",
            "transition-opacity duration-200 data-behind:opacity-0 data-expanded:opacity-100 motion-reduce:transition-none",
            ELEVATION_2,
          )}
        >
          {glyph == null ? null : (
            <span className="m-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground/5 dark:bg-foreground/12">
              <Glyph glyph={glyph} box={20} />
            </span>
          )}
          <div className={cx("flex min-w-0 flex-1 flex-col pe-2", glyph == null && "ps-2")}>
            <BaseToast.Title className="text-subheadline font-medium" />
            <BaseToast.Description className="text-subheadline font-medium text-muted-foreground" />
          </div>
          <BaseToast.Action
            className={cx(
              "mx-0.5 inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full bg-foreground/5 px-3 text-subheadline font-medium whitespace-nowrap text-foreground dark:bg-foreground/12",
              FILLED_HOVER,
              FOCUS_RING,
            )}
          />
          {persistent ? (
          <BaseToast.Close
            aria-label={t.data?.closeLabel ?? "Close"}
            className={cx(
              "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground",
              HOVER_FILL,
              FOCUS_RING,
            )}
          >
            <Glyph glyph={CloseGlyph} box={20} />
          </BaseToast.Close>
          ) : null}
        </BaseToast.Content>
      </BaseToast.Root>
    );
  });
}
