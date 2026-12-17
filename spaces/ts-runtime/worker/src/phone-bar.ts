/// <reference lib="dom" />
// The phone's own bottom bar, drawn over the audit's mobile capture. Muse on
// iPhone shows a Space under the app's tab bar, which covers the bottom 83 px
// of its web view whenever the page's document does not scroll (every
// scaffolded TypeScript Space: its root scrolls, not the document); the app
// tells the page with `--bottom-padding` and the bottom safe-area inset, both
// 83 px. A page whose document scrolls gets a shorter web view that ends at the
// tab bar and no insets. Android's navigation bar covers 24-48 px of every
// page. A bare capture shows a control left under the bar as fine, and a phone
// user cannot tap it.

import type { BrowserContext, CDPSession, Page } from "playwright";
import { PHONE_BAR_ATTR } from "./probe-ui-observe";

export const PHONE_BAR_PX = 83;

/**
 * Muse on iPhone shows a Space in a web view 758 px tall (an iPhone 17 Pro
 * under the app's header). The capture renders at this height when it draws
 * the bar: a page sized to the screen ends higher than at 844, so a control
 * that clears the bar there can sit under it in the app.
 */
export const PHONE_BAR_VIEW_HEIGHT = 758;

/** How a finding names the bar. */
const PHONE_BAR_LABEL = "the phone's bottom bar";

/**
 * How the capture treated the phone's bar, for the audit's diagnostics:
 * - `app_shell`: the document does not scroll, so the bar was drawn;
 * - `scrolling_document`: iPhone ends this page's web view at its tab bar,
 *   so the capture went back to the plain view;
 * - `inset_not_applied`: Chromium accepted the inset override but the page
 *   does not read it, so `pb-safe` would be 0 and every padded bar flagged;
 * - `mode_probe_failed`: the check for the two above threw or timed out, so
 *   the capture went back to the plain view;
 * - `leave_failed`: the resize back to the plain view did not finish in
 *   time, so the capture may keep part of the phone view;
 * - `unsupported`: Chromium refused the override;
 * - `draw_failed`: the bar could not be added to the page, so the capture
 *   kept the phone view without it.
 */
export type PhoneBarMode =
  | "app_shell"
  | "scrolling_document"
  | "inset_not_applied"
  | "mode_probe_failed"
  | "leave_failed"
  | "unsupported"
  | "draw_failed";

/** Init script: the host variable as the app sets it on `<html>`. */
export const PHONE_BAR_HOST_SCRIPT = `(() => {
  const apply = () => {
    if (!document.documentElement) return false;
    document.documentElement.style.setProperty("--bottom-padding", "${PHONE_BAR_PX}px");
    return true;
  };
  if (!apply()) {
    const watch = new MutationObserver(() => { if (apply()) watch.disconnect(); });
    watch.observe(document, { childList: true });
  }
})()`;

const insets = (bottom: number) => ({
  top: 0,
  topMax: 0,
  left: 0,
  leftMax: 0,
  right: 0,
  rightMax: 0,
  bottom,
  bottomMax: bottom,
});

/**
 * Report the bar's height as the bottom safe-area inset, as iOS does. Null
 * when this Chromium refuses; the session is kept to undo the override.
 */
export async function emulatePhoneBottomInset(context: BrowserContext, page: Page): Promise<CDPSession | null> {
  try {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: insets(PHONE_BAR_PX) });
    return cdp;
  } catch {
    return null;
  }
}

/**
 * Whether the loaded page gets the bar, decided the way Muse on iPhone
 * decides it, plus a check that the page really reads the emulated inset.
 */
export async function phoneBarPageMode(page: Page): Promise<PhoneBarMode> {
  const mode = await page.evaluate((px) => {
    const probe = document.createElement("div");
    probe.style.cssText =
      "position: fixed; left: 0; bottom: 0; width: 1px; height: env(safe-area-inset-bottom, 0px); visibility: hidden; pointer-events: none";
    document.documentElement.appendChild(probe);
    const inset = Math.round(probe.getBoundingClientRect().height);
    probe.remove();
    if (inset !== px) return "inset_not_applied";
    const doc = document.scrollingElement ?? document.documentElement;
    return doc.scrollHeight > window.innerHeight + 1 ? "scrolling_document" : "app_shell";
  }, PHONE_BAR_PX);
  return mode as PhoneBarMode;
}

/** Undo the phone view: no inset, no host variable, the plain mobile height. */
export async function leavePhoneBarView(cdp: CDPSession, page: Page, height: number): Promise<void> {
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: insets(0) }).catch(() => {});
  await page.evaluate(() => document.documentElement.style.removeProperty("--bottom-padding"));
  const size = page.viewportSize();
  await page.setViewportSize({ width: size?.width ?? 390, height });
}

/** Draw the bar above everything the page paints, so `elementFromPoint` hits it. */
export async function drawPhoneBar(page: Page): Promise<void> {
  await page.evaluate(
    ({ attr, px, label }) => {
      const bar = document.createElement("div");
      bar.setAttribute(attr, label);
      bar.setAttribute("aria-hidden", "true");
      bar.style.cssText = [
        "display: block !important",
        "position: fixed !important",
        "left: 0 !important",
        "right: 0 !important",
        "bottom: 0 !important",
        `height: ${px}px !important`,
        "margin: 0 !important",
        "transform: none !important",
        "z-index: 2147483647 !important",
        "pointer-events: auto !important",
        "background: rgba(60, 60, 67, 0.55) !important",
      ].join("; ");
      document.documentElement.appendChild(bar);
    },
    { attr: PHONE_BAR_ATTR, px: PHONE_BAR_PX, label: PHONE_BAR_LABEL },
  );
}

export async function removePhoneBar(page: Page): Promise<void> {
  await page.evaluate((attr) => document.querySelector(`[${attr}]`)?.remove(), PHONE_BAR_ATTR);
}
