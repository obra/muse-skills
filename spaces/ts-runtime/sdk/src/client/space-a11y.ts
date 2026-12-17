const DIALOG_SELECTOR = '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"], dialog[open], [aria-modal="true"]';
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface TrackedDialog {
  element: HTMLElement;
  opener: HTMLElement | null;
}

let installed = false;

function hasZeroOpacityAncestor(el: HTMLElement): boolean {
  let cur: HTMLElement | null = el;
  while (cur) {
    if (parseFloat(window.getComputedStyle(cur).opacity) === 0) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function isRenderedElement(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement) || !el.isConnected) {
    return false;
  }
  if (el.closest('[aria-hidden="true"], [inert]') !== null) {
    return false;
  }
  const style = window.getComputedStyle(el);
  if (
    style.display === "none" ||
    style.visibility === "hidden" ||
    hasZeroOpacityAncestor(el)
  ) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width >= 1 && rect.height >= 1;
}

function isClippingOverflow(value: string): boolean {
  return value === "hidden" || value === "clip" || value === "auto" || value === "scroll";
}

function isFixedContainingBlock(style: CSSStyleDeclaration): boolean {
  if (
    style.transform !== "none" ||
    style.filter !== "none" ||
    style.perspective !== "none"
  ) {
    return true;
  }
  const backdrop =
    style.getPropertyValue("backdrop-filter") ||
    style.getPropertyValue("-webkit-backdrop-filter");
  if (backdrop && backdrop !== "none") {
    return true;
  }
  for (const prop of ["translate", "scale", "rotate"]) {
    const val = style.getPropertyValue(prop);
    if (val && val !== "none") {
      return true;
    }
  }
  if (/\b(?:paint|layout|strict|content)\b/.test(style.contain || "")) {
    return true;
  }
  if (/\b(?:transform|perspective|filter|backdrop-filter|translate|scale|rotate)\b/.test(style.willChange || "")) {
    return true;
  }
  return false;
}

function isNativeModalDialog(el: Element): boolean {
  if (!(el instanceof HTMLDialogElement) || !el.open) {
    return false;
  }
  try {
    return el.matches(":modal");
  } catch {
    return false;
  }
}

function isInViewport(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  let clipLeft = 0;
  let clipTop = 0;
  let clipRight = window.innerWidth;
  let clipBottom = window.innerHeight;
  if (!isNativeModalDialog(el)) {
    let seekingContainingBlock = window.getComputedStyle(el).position === "fixed";
    let cur: HTMLElement | null = el.parentElement;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const style = window.getComputedStyle(cur);
      const isModalTopLayer = isNativeModalDialog(cur);
      if (seekingContainingBlock) {
        if (isModalTopLayer) {
          break;
        }
        if (!isFixedContainingBlock(style)) {
          cur = cur.parentElement;
          continue;
        }
        seekingContainingBlock = false;
      }
      if (isClippingOverflow(style.overflowX) || isClippingOverflow(style.overflowY)) {
        const cr = cur.getBoundingClientRect();
        if (isClippingOverflow(style.overflowX)) {
          clipLeft = Math.max(clipLeft, cr.left);
          clipRight = Math.min(clipRight, cr.right);
        }
        if (isClippingOverflow(style.overflowY)) {
          clipTop = Math.max(clipTop, cr.top);
          clipBottom = Math.min(clipBottom, cr.bottom);
        }
      }
      if (isModalTopLayer) {
        break;
      }
      if (style.position === "fixed") {
        seekingContainingBlock = true;
      }
      cur = cur.parentElement;
    }
  }
  if (clipRight <= clipLeft || clipBottom <= clipTop) {
    return false;
  }
  return (
    rect.right > clipLeft &&
    rect.left < clipRight &&
    rect.bottom > clipTop &&
    rect.top < clipBottom
  );
}

function isVisibleElement(el: Element): el is HTMLElement {
  return isRenderedElement(el) && isInViewport(el);
}

function isInteractiveVisibleElement(el: Element): el is HTMLElement {
  if (!isVisibleElement(el)) return false;
  return window.getComputedStyle(el).pointerEvents !== "none";
}

function isEnabledFocusable(el: HTMLElement): boolean {
  if (!isRenderedElement(el)) return false;
  if (window.getComputedStyle(el).pointerEvents === "none") return false;
  if (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") {
    return false;
  }
  return true;
}

function isManagedByBaseUi(el: HTMLElement): boolean {
  return (
    el.hasAttribute("data-base-ui-focusable") ||
    el.hasAttribute("data-floating-ui-focusable") ||
    el.hasAttribute("data-popup") ||
    el.closest("[data-base-ui-portal], [data-floating-ui-portal]") !== null ||
    el.querySelector("[data-base-ui-focusable], [data-floating-ui-focusable]") !== null
  );
}

function isVisibleModalDialog(el: Element): el is HTMLElement {
  if (!isInteractiveVisibleElement(el) || isManagedByBaseUi(el)) return false;
  if (el instanceof HTMLDialogElement) {
    if (!isNativeModalDialog(el)) return false;
  } else if (el.getAttribute("aria-modal") !== "true") {
    return false;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width < 140 || rect.height < 64) return false;
  const focusables = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  if (focusables.length > 0 && !focusables.some(isInteractiveVisibleElement)) {
    return false;
  }
  return true;
}

function visibleDialogs(): HTMLElement[] {
  return Array.from(document.querySelectorAll(DIALOG_SELECTOR)).filter(isVisibleModalDialog);
}

function visibleFocusables(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isRenderedElement);
}

function focusDialog(dialog: HTMLElement): void {
  const active = document.activeElement;
  if (dialog.contains(active)) {
    return;
  }
  const explicitAutofocus = dialog.querySelector("[autofocus]");
  if (explicitAutofocus && isRenderedElement(explicitAutofocus)) {
    explicitAutofocus.focus();
    return;
  }
  const focusables = visibleFocusables(dialog).filter(isEnabledFocusable);
  const preferred =
    focusables.find((el) => el.matches("input, textarea, select")) ??
    focusables.find((el) => !el.matches('[data-dismiss="modal"]')) ??
    focusables[0];
  if (preferred) {
    preferred.focus();
    return;
  }
  if (!dialog.hasAttribute("tabindex")) {
    dialog.setAttribute("tabindex", "-1");
  }
  dialog.focus({ preventScroll: true });
}

function dismissDialogFallback(dialog: HTMLElement): void {
  if (!isVisibleModalDialog(dialog) || dialog instanceof HTMLDialogElement) {
    return;
  }
  const explicitDismiss = dialog.querySelector('[data-dismiss="modal"]');
  if (explicitDismiss && isRenderedElement(explicitDismiss)) {
    explicitDismiss.click();
  }
}

export function installSpaceA11y(): void {
  if (installed || typeof window === "undefined" || typeof document === "undefined") {
    return;
  }
  installed = true;

  const origScrollTo = window.scrollTo.bind(window);
  window.scrollTo = ((...args: unknown[]) => {
    const root = document.querySelector("[data-generated-space-root]");
    if (
      root instanceof HTMLElement &&
      root.scrollHeight > root.clientHeight &&
      document.documentElement.scrollHeight <= window.innerHeight + 2
    ) {
      if (args.length === 1 && typeof args[0] === "object" && args[0] !== null) {
        root.scrollTo(args[0] as ScrollToOptions);
        return;
      }
      if (args.length >= 2 && typeof args[0] === "number" && typeof args[1] === "number") {
        root.scrollTo(args[0], args[1]);
        return;
      }
    }
    if (args.length === 1 && typeof args[0] === "object" && args[0] !== null) {
      origScrollTo(args[0] as ScrollToOptions);
    } else if (args.length >= 2 && typeof args[0] === "number" && typeof args[1] === "number") {
      origScrollTo(args[0], args[1]);
    }
  }) as typeof window.scrollTo;

  const stack: TrackedDialog[] = [];
  let lastOutsideOpener: HTMLElement | null = null;
  let activeFileLabels: HTMLLabelElement[] = [];
  let scheduledSync = false;

  const clearFileFocusLabels = (): void => {
    for (const label of activeFileLabels) {
      delete label.dataset.hatchFocusVisible;
    }
    activeFileLabels = [];
  };

  const syncFileInputFocus = (target: EventTarget | null): void => {
    clearFileFocusLabels();
    if (!(target instanceof HTMLInputElement) || target.type !== "file") {
      return;
    }
    let focusVisible = false;
    try {
      focusVisible = target.matches(":focus-visible");
    } catch {
      focusVisible = false;
    }
    if (!focusVisible || !target.labels) {
      return;
    }
    for (const label of Array.from(target.labels)) {
      if (isVisibleElement(label) && !label.contains(target)) {
        label.dataset.hatchFocusVisible = "1";
        activeFileLabels.push(label);
      }
    }
  };

  const rememberOutsideFocus = (event: FocusEvent): void => {
    syncFileInputFocus(event.target);
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      active !== document.documentElement &&
      active.closest(DIALOG_SELECTOR) === null
    ) {
      lastOutsideOpener = active;
    }
  };

  const rememberPointerOpener = (event: PointerEvent): void => {
    const target = event.target;
    if (target instanceof Element) {
      const closest = target.closest(FOCUSABLE_SELECTOR);
      if (closest instanceof HTMLElement && closest.closest(DIALOG_SELECTOR) === null) {
        lastOutsideOpener = closest;
        return;
      }
    }
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      active !== document.documentElement &&
      active.closest(DIALOG_SELECTOR) === null
    ) {
      lastOutsideOpener = active;
    }
  };

  document.addEventListener("focusin", rememberOutsideFocus, true);
  document.addEventListener("focusout", clearFileFocusLabels, true);
  document.addEventListener("pointerdown", rememberPointerOpener, true);

  const syncDialogs = (): void => {
    const current = visibleDialogs();
    const currentSet = new Set(current);

    for (let i = stack.length - 1; i >= 0; i--) {
      const entry = stack[i];
      if (!entry) continue;
      if (!currentSet.has(entry.element)) {
        stack.splice(i, 1);
        const active = document.activeElement;
        const focusLost =
          !active ||
          active === document.body ||
          active === document.documentElement ||
          !active.isConnected;
        if (focusLost && entry.opener && isEnabledFocusable(entry.opener)) {
          entry.opener.focus({ preventScroll: true });
        }
      }
    }

    const trackedSet = new Set(stack.map((item) => item.element));
    for (const dlg of current) {
      if (!trackedSet.has(dlg)) {
        const active = document.activeElement;
        const opener =
          active instanceof HTMLElement &&
          active !== document.body &&
          active !== document.documentElement &&
          !dlg.contains(active)
            ? active
            : lastOutsideOpener && !dlg.contains(lastOutsideOpener)
              ? lastOutsideOpener
              : null;
        stack.push({ element: dlg, opener });
        window.requestAnimationFrame(() => {
          if (isVisibleModalDialog(dlg)) {
            focusDialog(dlg);
          }
        });
      }
    }
    const syncDialogScrollPanels = (dialogs: HTMLElement[]): void => {
      const viewportH = window.innerHeight;
      if (viewportH < 200) return;
      const activePanels = new Set<HTMLElement>();
      for (const dlg of dialogs) {
        const panel = dlg.classList.contains("fixed")
          ? Array.from(dlg.children).find(
              (child): child is HTMLElement =>
                child instanceof HTMLElement &&
                child.matches("div, form, section, article") &&
                !child.classList.contains("absolute") &&
                child.getAttribute("aria-hidden") !== "true" &&
                isVisibleElement(child),
            )
          : dlg;
        if (!panel) continue;
        activePanels.add(panel);
        const wasScrolled = panel.dataset.hatchDialogScroll === "1";
        if (wasScrolled) {
          delete panel.dataset.hatchDialogScroll;
        }
        const style = window.getComputedStyle(panel);
        const alreadyScrollable =
          style.overflowY === "auto" || style.overflowY === "scroll";
        if (!alreadyScrollable && panel.getBoundingClientRect().height > viewportH + 2) {
          panel.dataset.hatchDialogScroll = "1";
        }
      }
      for (const prev of Array.from(document.querySelectorAll('[data-hatch-dialog-scroll="1"]'))) {
        if (prev instanceof HTMLElement && !activePanels.has(prev)) {
          delete prev.dataset.hatchDialogScroll;
        }
      }
    };
    syncDialogScrollPanels(current);
  };

  const syncOversizedStickies = (): void => {
    const viewportH = window.innerHeight;
    if (viewportH < 320) return;
    const candidates = document.querySelectorAll(
      '[class*="sticky"], [data-hatch-unstick="1"]',
    );
    for (const node of Array.from(candidates)) {
      if (!(node instanceof HTMLElement) || !node.isConnected) continue;
      if (
        node.matches("header, nav, thead, tr, th, footer") ||
        node.closest(DIALOG_SELECTOR) !== null
      ) {
        continue;
      }
      const wasUnstuck = node.dataset.hatchUnstick === "1";
      if (wasUnstuck) {
        delete node.dataset.hatchUnstick;
      }
      const style = window.getComputedStyle(node);
      if (style.position !== "sticky") {
        continue;
      }
      if (style.top === "auto") {
        continue;
      }
      const topInset = Number.parseFloat(style.top);
      if (!Number.isFinite(topInset)) {
        continue;
      }
      const topOffset = Math.max(0, topInset);
      const height = node.getBoundingClientRect().height;
      const isScrollableSelf =
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        node.scrollHeight > node.clientHeight + 2;
      if (!isScrollableSelf && height > viewportH - topOffset + 2) {
        node.dataset.hatchUnstick = "1";
      }
    }
  };

  const syncOverflowTables = (): void => {
    const activeParents = new Set<HTMLElement>();
    for (const table of Array.from(document.querySelectorAll("table"))) {
      if (!(table instanceof HTMLTableElement) || !table.isConnected || !isVisibleElement(table)) {
        continue;
      }
      const parent = table.parentElement;
      if (
        !(parent instanceof HTMLElement) ||
        parent === document.body ||
        parent === document.documentElement ||
        activeParents.has(parent)
      ) {
        continue;
      }
      const wasScrolled = parent.dataset.hatchTableScroll === "1";
      if (wasScrolled) {
        delete parent.dataset.hatchTableScroll;
      }
      const style = window.getComputedStyle(parent);
      const alreadyScrollable =
        style.overflowX === "auto" || style.overflowX === "scroll";
      if (!alreadyScrollable && table.scrollWidth > parent.clientWidth + 2) {
        parent.dataset.hatchTableScroll = "1";
        activeParents.add(parent);
      }
    }
    for (const prev of Array.from(document.querySelectorAll('[data-hatch-table-scroll="1"]'))) {
      if (prev instanceof HTMLElement && !activeParents.has(prev)) {
        delete prev.dataset.hatchTableScroll;
      }
    }
  };

  const scheduleSync = (): void => {
    if (scheduledSync) return;
    scheduledSync = true;
    window.requestAnimationFrame(() => {
      scheduledSync = false;
      syncDialogs();
      syncOversizedStickies();
      syncOverflowTables();
    });
  };

  window.addEventListener("resize", scheduleSync, { passive: true });

  document.addEventListener(
    "keydown",
    (event: KeyboardEvent) => {
      if (event.key !== "Tab") {
        return;
      }
      syncDialogs();
      const top = stack[stack.length - 1];
      if (!top || !isVisibleElement(top.element)) {
        return;
      }
      const dlg = top.element;
      const focusables = visibleFocusables(dlg);
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) {
        event.preventDefault();
        focusDialog(dlg);
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      if (!active || !dlg.contains(active) || active === dlg) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    },
    true,
  );

  document.addEventListener(
    "keydown",
    (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) {
        return;
      }
      syncDialogs();
      const top = stack[stack.length - 1];
      if (!top || !isVisibleElement(top.element)) {
        return;
      }
      const dlg = top.element;
      window.setTimeout(() => {
        dismissDialogFallback(dlg);
        syncDialogs();
      }, 0);
    },
    false,
  );

  const observer = new MutationObserver(() => {
    scheduleSync();
  });

  const startObserving = (): void => {
    if (!document.body) return;
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open", "hidden", "aria-hidden", "style", "class", "data-state"],
    });
    syncDialogs();
    syncOversizedStickies();
    syncOverflowTables();
  };

  if (document.body) {
    startObserving();
  } else {
    document.addEventListener("DOMContentLoaded", startObserving, { once: true });
  }
}
