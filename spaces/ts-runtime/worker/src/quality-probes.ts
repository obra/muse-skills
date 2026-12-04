/// <reference lib="dom" />
/// <reference lib="dom.iterable" />

import type { Page } from "playwright";

export interface DesktopLayoutAudit {
  viewport_width: number;
  content_span_px: number;
  width_utilization: number;
  narrow_column: boolean;
  wide_inputs: string[];
  tablet_overflow_px?: number;
}

export interface ContrastIssue {
  ratio: number;
  needed: number;
  element: string;
  font_size_px: number;
  foreground: string;
  background: string;
  count: number;
}

export interface ContrastAudit {
  light: ContrastIssue[];
  dark: ContrastIssue[];
  dark_frame: boolean;
}

export interface MobileErgonomicsAudit {
  small_text: string[];
  small_targets: string[];
  landscape_overflow_px?: number;
  landscape_header_ratio?: number;
}

export interface AccessibilityAudit {
  unnamed_controls: string[];
  unlabeled_inputs: string[];
  clickable_non_semantic: string[];
  hidden_focus_outline: string[];
}

export interface UiQualityAudit {
  desktop: string[];
  mobile: string[];
  raw_emoji_glyphs: string[];
  broken_images: string[];
}

const PROBE_TIMEOUT_MS = 5_000;
const NARROW_COLUMN_MIN_TEXT_CHARS = 40;
const NARROW_COLUMN_MAX_UTILIZATION = 0.56;
const MAX_CONTRAST_ISSUES = 8;
const MAX_MOBILE_ISSUES = 10;
const MAX_A11Y_ISSUES = 10;
const MAX_UI_QUALITY_ISSUES = 12;

export async function withProbeTimeout<T>(
  work: Promise<T>,
  label: string,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<T> {
  work.catch(() => {});
  if (timeoutMs <= 0) {
    throw new Error(`${label} timed out`);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs);
        (timer as unknown as { unref?: () => void }).unref?.();
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function classifyDesktopLayout(
  viewportWidth: number,
  contentSpanPx: number,
  bodyTextLength: number,
  wideInputs: string[] = [],
): DesktopLayoutAudit {
  const width = Math.max(0, Math.round(viewportWidth));
  const span = Math.max(0, Math.round(contentSpanPx));
  const utilization = width > 0 ? Number((span / width).toFixed(3)) : 0;
  const narrow =
    width >= 1000 &&
    bodyTextLength >= NARROW_COLUMN_MIN_TEXT_CHARS &&
    span > 0 &&
    utilization < NARROW_COLUMN_MAX_UTILIZATION;
  return {
    viewport_width: width,
    content_span_px: span,
    width_utilization: utilization,
    narrow_column: narrow,
    wide_inputs: wideInputs,
  };
}

export function emptyContrastAudit(): ContrastAudit {
  return { light: [], dark: [], dark_frame: false };
}

export function emptyAccessibilityAudit(): AccessibilityAudit {
  return {
    unnamed_controls: [],
    unlabeled_inputs: [],
    clickable_non_semantic: [],
    hidden_focus_outline: [],
  };
}

export function emptyUiQualityAudit(): UiQualityAudit {
  return { desktop: [], mobile: [], raw_emoji_glyphs: [], broken_images: [] };
}

export async function evaluateDesktopLayout(
  page: Page,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<DesktopLayoutAudit | null> {
  try {
    const raw = await withProbeTimeout(
      page.evaluate(() => {
        const W = document.documentElement.clientWidth;
        const H = window.innerHeight;
        const bodyTextLength = (document.body.innerText || "").trim().length;
        const cs = (e: Element) => window.getComputedStyle(e);
        let minLeft = W;
        let maxRight = 0;
        for (const e of document.querySelectorAll("body *")) {
          if (e.closest("svg") && e.tagName.toLowerCase() !== "svg") continue;
          const r = e.getBoundingClientRect();
          if (r.top >= H * 1.5 || r.bottom <= 0) continue;
          if (r.width >= W * 0.96 || r.width < 20 || r.height < 12) continue;
          const s = cs(e);
          if (s.visibility === "hidden" || s.display === "none" || parseFloat(s.opacity) <= 0.05) {
            continue;
          }
          if (r.left >= 0 && r.left < minLeft) minLeft = r.left;
          if (r.right <= W + 2 && r.right > maxRight) maxRight = r.right;
        }
        const span = maxRight > minLeft ? maxRight - minLeft : 0;
        const wideInputs: string[] = [];
        if (W >= 1200) {
          for (const inp of document.querySelectorAll(
            'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]), select',
          )) {
            if (wideInputs.length >= 6) break;
            const r = inp.getBoundingClientRect();
            const s = cs(inp);
            if (
              r.width > 720 &&
              r.height > 12 &&
              s.visibility !== "hidden" &&
              s.display !== "none"
            ) {
              const name = (
                inp.getAttribute("aria-label") ||
                inp.getAttribute("placeholder") ||
                inp.getAttribute("name") ||
                inp.tagName.toLowerCase()
              )
                .trim()
                .slice(0, 28);
              wideInputs.push(`${inp.tagName.toLowerCase()} "${name}" (${Math.round(r.width)}px wide)`);
            }
          }
        }
        return { viewportWidth: W, contentSpanPx: span, bodyTextLength, wideInputs };
      }),
      "desktop layout probe",
      timeoutMs,
    );
    return classifyDesktopLayout(
      raw.viewportWidth,
      raw.contentSpanPx,
      raw.bodyTextLength,
      raw.wideInputs,
    );
  } catch {
    return null;
  }
}

export async function evaluateContrast(
  page: Page,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<ContrastIssue[] | null> {
  try {
    return await withProbeTimeout(
      page.evaluate((cap: number) => {
        if (!document.body) return null;
        const cs = (e: Element) => window.getComputedStyle(e);
        const cv = document.createElement("canvas");
        cv.width = 1;
        cv.height = 1;
        const cx = cv.getContext("2d", { willReadFrequently: true });
        if (!cx) return null;
        const rgba = (c: string): [number, number, number, number] => {
          if (!c || c === "transparent") return [0, 0, 0, 0];
          cx.clearRect(0, 0, 1, 1);
          cx.fillStyle = "#000";
          cx.fillStyle = c;
          cx.fillRect(0, 0, 1, 1);
          const p = cx.getImageData(0, 0, 1, 1).data;
          return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, (p[3] ?? 0) / 255];
        };
        const over = (
          f: [number, number, number, number],
          b: [number, number, number, number],
        ): [number, number, number, number] => {
          const a = f[3];
          return [
            f[0] * a + b[0] * (1 - a),
            f[1] * a + b[1] * (1 - a),
            f[2] * a + b[2] * (1 - a),
            1,
          ];
        };
        const probe = document.createElement("div");
        probe.style.cssText = "background:Canvas;position:absolute;width:0;height:0";
        document.body.appendChild(probe);
        const canvasBg = rgba(cs(probe).backgroundColor);
        probe.remove();

        const bgOf = (el: Element | null): [number, number, number, number] | null => {
          const layers: [number, number, number, number][] = [];
          for (let cur: Element | null = el; cur; cur = cur.parentElement) {
            const s = cs(cur);
            if (s.backgroundImage !== "none") return null;
            const c = rgba(s.backgroundColor);
            if (c[3] > 0) {
              layers.push(c);
              if (c[3] >= 1) break;
            }
          }
          let base = canvasBg;
          for (let i = layers.length - 1; i >= 0; i--) {
            const layer = layers[i];
            if (layer) base = over(layer, base);
          }
          return base;
        };
        const lum = (c: [number, number, number, number]) => {
          const f = (v: number) => {
            const x = v / 255;
            return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
          };
          return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
        };
        const hex = (c: [number, number, number, number]) =>
          "#" +
          c
            .slice(0, 3)
            .map((v) => Math.round(v).toString(16).padStart(2, "0"))
            .join("");

        const seen = new Map<
          string,
          {
            ratio: number;
            needed: number;
            element: string;
            font_size_px: number;
            foreground: string;
            background: string;
            count: number;
          }
        >();

        for (const e of document.querySelectorAll("body *")) {
          const direct = [...e.childNodes]
            .filter((n) => n.nodeType === 3)
            .map((n) => n.textContent || "")
            .join("");
          if (!/\S/.test(direct)) continue;
          const r = e.getBoundingClientRect();
          const s = cs(e);
          if (r.width < 2 || r.height < 2 || s.visibility === "hidden" || parseFloat(s.opacity) === 0) {
            continue;
          }
          const bg = bgOf(e);
          if (!bg) continue;
          const fg = over(rgba(s.color), bg);
          const l1 = lum(fg);
          const l2 = lum(bg);
          const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          const px = parseFloat(s.fontSize);
          const large = px >= 24 || (px >= 18.66 && parseFloat(s.fontWeight) >= 700);
          const needed = large ? 3 : 4.5;
          if (ratio < needed) {
            const fgHex = hex(fg);
            const bgHex = hex(bg);
            const key = `${fgHex}|${bgHex}|${needed}`;
            const prev = seen.get(key);
            if (prev) {
              prev.count += 1;
            } else {
              const txt = ((e as HTMLElement).innerText || direct)
                .trim()
                .replace(/\s+/g, " ")
                .slice(0, 28);
              seen.set(key, {
                ratio: Number(ratio.toFixed(2)),
                needed,
                element: `${e.tagName.toLowerCase()} "${txt}"`,
                font_size_px: Math.round(px),
                foreground: fgHex,
                background: bgHex,
                count: 1,
              });
            }
          }
        }
        // Check SVG chart text and Recharts bar/sector fills against their container background
        for (const svgEl of document.querySelectorAll("svg text, .recharts-rectangle, .recharts-sector")) {
          const r = svgEl.getBoundingClientRect();
          const s = cs(svgEl);
          if (r.width < 2 || r.height < 2 || s.visibility === "hidden" || parseFloat(s.opacity) === 0) {
            continue;
          }
          const bg = bgOf(svgEl.closest("svg")?.parentElement || svgEl.parentElement);
          if (!bg) continue;
          const fill = s.fill && s.fill !== "none" ? s.fill : s.color;
          if (!fill || fill === "none" || fill.startsWith("url(")) continue;
          const fg = over(rgba(fill), bg);
          const l1 = lum(fg);
          const l2 = lum(bg);
          const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          const isText = svgEl.tagName.toLowerCase() === "text";
          const needed = isText ? 4.5 : 1.8;
          if (ratio < needed) {
            const fgHex = hex(fg);
            const bgHex = hex(bg);
            const key = `svg|${fgHex}|${bgHex}|${needed}`;
            const prev = seen.get(key);
            if (prev) {
              prev.count += 1;
            } else {
              const txt = isText
                ? (svgEl.textContent || "").trim().replace(/\s+/g, " ").slice(0, 28)
                : "chart series";
              seen.set(key, {
                ratio: Number(ratio.toFixed(2)),
                needed,
                element: isText ? `svg text "${txt}"` : `svg ${svgEl.tagName.toLowerCase()} "${txt}"`,
                font_size_px: isText ? Math.round(parseFloat(s.fontSize) || 12) : 0,
                foreground: fgHex,
                background: bgHex,
                count: 1,
              });
            }
          }
        }
        return [...seen.values()].sort((a, b) => a.ratio - b.ratio).slice(0, cap);
      }, MAX_CONTRAST_ISSUES),
      "contrast probe",
      timeoutMs,
    );
  } catch {
    return null;
  }
}

export async function evaluateMobileErgonomics(
  page: Page,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<MobileErgonomicsAudit | null> {
  try {
    return await withProbeTimeout(
      page.evaluate((cap: number) => {
        const cs = (e: Element) => window.getComputedStyle(e);
        const vis = (e: Element) => {
          if (e.closest("svg") && e.tagName.toLowerCase() !== "svg") return false;
          const r = e.getBoundingClientRect();
          const s = cs(e);
          return (
            r.width > 1 &&
            r.height > 1 &&
            s.visibility !== "hidden" &&
            s.display !== "none" &&
            parseFloat(s.opacity) > 0.05
          );
        };
        const small_text: string[] = [];
        const small_targets: string[] = [];
        const all = [...document.querySelectorAll("body *")].filter(vis);
        for (const e of all) {
          if (small_text.length >= cap) break;
          const hasDirect = [...e.childNodes].some(
            (n) => n.nodeType === 3 && (n.textContent || "").trim().length > 0,
          );
          if (!hasDirect) continue;
          const fs = parseFloat(cs(e).fontSize);
          if (fs > 0 && fs < 11.5) {
            const t = (e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 28);
            if (t) small_text.push(`${e.tagName.toLowerCase()} "${t}" (${fs.toFixed(1)}px)`);
          }
        }
        const CTL =
          'button,a[href],select,textarea,input:not([type="hidden"]),[role="button"],[role="tab"]';
        for (const e of all) {
          if (small_targets.length >= cap) break;
          if (!e.matches(CTL) || e.parentElement?.closest('button,[role="button"],a[href]')) {
            continue;
          }
          const r = e.getBoundingClientRect();
          const tag = e.tagName.toLowerCase();
          const inpType = (e.getAttribute("type") || "").toLowerCase();
          let hitW = r.width;
          let hitH = r.height;
          if (tag === "input" && (inpType === "checkbox" || inpType === "radio")) {
            const lbl = e.closest("label");
            if (lbl) {
              const lr = lbl.getBoundingClientRect();
              hitW = Math.max(hitW, lr.width);
              hitH = Math.max(hitH, lr.height);
            }
          }
          if (hitH < 30 || hitW < 28) {
            const name = (
              e.getAttribute("aria-label") ||
              (e as HTMLElement).innerText ||
              e.getAttribute("placeholder") ||
              ""
            )
              .trim()
              .replace(/\s+/g, " ")
              .slice(0, 26);
            small_targets.push(`${tag} "${name || "unnamed"}" (${Math.round(hitW)}x${Math.round(hitH)}px)`);
          }
        }
        return { small_text, small_targets };
      }, MAX_MOBILE_ISSUES),
      "mobile ergonomics probe",
      timeoutMs,
    );
  } catch {
    return null;
  }
}

export async function evaluateAccessibility(
  page: Page,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<AccessibilityAudit | null> {
  try {
    return await withProbeTimeout(
      page.evaluate((cap: number) => {
        const cs = (e: Element) => window.getComputedStyle(e);
        const vis = (e: Element) => {
          if (e.closest("svg") && e.tagName.toLowerCase() !== "svg") return false;
          const r = e.getBoundingClientRect();
          const s = cs(e);
          return (
            r.width > 1 &&
            r.height > 1 &&
            s.visibility !== "hidden" &&
            s.display !== "none" &&
            parseFloat(s.opacity) > 0.05
          );
        };
        const labelOf = (e: Element) => {
          const aria = e.getAttribute("aria-label") || "";
          const lblBy = e.getAttribute("aria-labelledby") || "";
          let lblTxt = "";
          if (lblBy) {
            lblTxt = lblBy
              .split(/\s+/)
              .map((id) => document.getElementById(id)?.textContent?.trim() || "")
              .join(" ")
              .trim();
          }
          const id = e.getAttribute("id");
          let htmlLbl = "";
          if (id) {
            const l = document.querySelector(`label[for="${CSS.escape(id)}"]`);
            if (l) htmlLbl = (l.textContent || "").trim();
          }
          const wrapLbl = e.closest("label")?.textContent?.trim() || "";
          const imgAlt = e.querySelector("img[alt]")?.getAttribute("alt") || "";
          const txt = ((e as HTMLElement).innerText || e.textContent || "").trim();
          const title = e.getAttribute("title") || "";
          return (aria || lblTxt || htmlLbl || wrapLbl || txt || imgAlt || title)
            .replace(/\s+/g, " ")
            .trim();
        };

        const unnamed_controls: string[] = [];
        const unlabeled_inputs: string[] = [];
        const clickable_non_semantic: string[] = [];
        const hidden_focus_outline: string[] = [];
        const all = [...document.querySelectorAll("body *")].filter(vis);
        const CTL =
          'button,a[href],select,textarea,input:not([type="hidden"]),[role="button"],[role="tab"]';

        for (const e of all) {
          const tag = e.tagName.toLowerCase();
          if (e.matches(CTL) && !e.parentElement?.closest('button,[role="button"],a[href]')) {
            const lbl = labelOf(e);
            const inlineStyle = (e.getAttribute("style") || "").toLowerCase();
            if (
              hidden_focus_outline.length < cap &&
              /outline\s*:\s*(none|0(?:px)?)(?:\s*;|\s*$)/.test(inlineStyle)
            ) {
              hidden_focus_outline.push(`${tag} "${(lbl || "unnamed").slice(0, 24)}"`);
            }
            if (tag === "input" || tag === "select" || tag === "textarea") {
              if (!lbl && unlabeled_inputs.length < cap) {
                const inpType = e.getAttribute("type") || "text";
                const ph = (e.getAttribute("placeholder") || "").slice(0, 24);
                unlabeled_inputs.push(`${tag}[type=${inpType}] placeholder="${ph}"`);
              }
            } else if (!lbl && unnamed_controls.length < cap) {
              unnamed_controls.push(`${tag}.${(e.className || "").toString().slice(0, 28)}`);
            }
          } else if (
            clickable_non_semantic.length < cap &&
            tag !== "button" &&
            tag !== "a" &&
            tag !== "input" &&
            tag !== "select" &&
            tag !== "textarea" &&
            tag !== "label" &&
            tag !== "summary" &&
            !e.getAttribute("role") &&
            !e.closest(
              'button,a,label,summary,[role="button"],[role="tab"],[role="option"],[role="menuitem"]',
            ) &&
            cs(e).cursor === "pointer"
          ) {
            const t = (e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 28);
            clickable_non_semantic.push(`${tag} "${t}"`);
          }
        }
        return { unnamed_controls, unlabeled_inputs, clickable_non_semantic, hidden_focus_outline };
      }, MAX_A11Y_ISSUES),
      "accessibility probe",
      timeoutMs,
    );
  } catch {
    return null;
  }
}

export async function evaluateUiQuality(
  page: Page,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<string[] | null> {
  try {
    return await withProbeTimeout(
      page.evaluate((cap: number) => {
        const H = window.innerHeight;
        const n = Math.round;
        const cs = (e: Element) => window.getComputedStyle(e);
        const rectMap = new Map<Element, DOMRect>();
        const R = (e: Element) => {
          let r = rectMap.get(e);
          if (!r) {
            r = e.getBoundingClientRect();
            rectMap.set(e, r);
          }
          return r;
        };
        const vis = (e: Element) => {
          if (e.parentElement?.closest("svg")) return false;
          const r = R(e);
          const s = cs(e);
          return (
            r.width > 1 &&
            r.height > 1 &&
            s.visibility !== "hidden" &&
            s.opacity !== "0" &&
            r.top < H * 3 &&
            r.bottom > -H
          );
        };
        const lab = (e: Element) => {
          const val = (e as HTMLInputElement).value;
          const ph = e.getAttribute("placeholder");
          const raw =
            (e as HTMLElement).innerText ||
            val ||
            ph ||
            e.getAttribute("aria-label") ||
            e.getAttribute("alt") ||
            "";
          return `${e.tagName.toLowerCase()} "${String(raw).trim().replace(/\s+/g, " ").slice(0, 24)}"`;
        };
        const CTL =
          "button,select,textarea,input:not([type=checkbox]):not([type=radio]):not([type=hidden]),[role=button],[role=tab]";
        const controls = [...document.querySelectorAll("body *")].filter(
          (e) => vis(e) && e.matches(CTL) && !e.parentElement?.closest("button,[role=button]"),
        );
        const out: string[] = [];
        for (let i = 0; i < controls.length && out.length < cap; i++) {
          const ci = controls[i];
          if (!ci) continue;
          const a = R(ci);
          for (let j = i + 1; j < controls.length && out.length < cap; j++) {
            const cj = controls[j];
            if (!cj) continue;
            const b = R(cj);
            const ov = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            const gap = Math.max(a.left, b.left) - Math.min(a.right, b.right);
            if (ov > 0.5 * Math.min(a.height, b.height) && gap >= -1 && gap < 48) {
              const dh = Math.abs(a.height - b.height);
              const dc = Math.abs((a.top + a.bottom - b.top - b.bottom) / 2);
              if (dh >= 4 || dc >= 3) {
                out.push(
                  `row mismatch: ${lab(ci)} (${n(a.height)}px) vs ${lab(cj)} (${n(b.height)}px), centers ${n(dc)}px apart`,
                );
              }
            }
          }
        }
        return out.slice(0, cap);
      }, MAX_UI_QUALITY_ISSUES),
      "ui quality probe",
      timeoutMs,
    );
  } catch {
    return null;
  }
}

export async function evaluateRawEmojiGlyphs(
  page: Page,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<string[] | null> {
  try {
    return await withProbeTimeout(
      page.evaluate((cap: number) => {
        const cs = (e: Element) => window.getComputedStyle(e);
        const emojiRe = /\p{Extended_Pictographic}/gu;
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return null;
        const notdefCache = new Map<string, Uint8ClampedArray>();
        const renderPixels = (glyph: string, font: string): Uint8ClampedArray => {
          ctx.clearRect(0, 0, 24, 24);
          ctx.fillStyle = "#000";
          ctx.textBaseline = "middle";
          ctx.textAlign = "center";
          ctx.font = font;
          ctx.fillText(glyph, 12, 12);
          return ctx.getImageData(0, 0, 24, 24).data;
        };
        const isMissingGlyph = (glyph: string, fontFamily: string): boolean => {
          const font = `16px ${fontFamily || "sans-serif"}`;
          let notdef = notdefCache.get(font);
          if (!notdef) {
            notdef = renderPixels("\u{10FFFD}", font);
            notdefCache.set(font, notdef);
          }
          const actual = renderPixels(glyph, font);
          let hasInk = false;
          let sameAsNotdef = true;
          for (let i = 3; i < actual.length; i += 4) {
            if ((actual[i] ?? 0) > 10) hasInk = true;
            if (Math.abs((actual[i] ?? 0) - (notdef[i] ?? 0)) > 16) {
              sameAsNotdef = false;
            }
          }
          return !hasInk || sameAsNotdef;
        };
        const out: string[] = [];
        for (const el of document.querySelectorAll("body *")) {
          if (out.length >= cap) break;
          if (el.closest("svg")) continue;
          const r = el.getBoundingClientRect();
          const s = cs(el);
          if (r.width < 1 || r.height < 1 || s.visibility === "hidden" || s.display === "none") {
            continue;
          }
          const direct = [...el.childNodes]
            .filter((node) => node.nodeType === 3)
            .map((node) => node.textContent || "")
            .join("");
          const matches = direct.match(emojiRe);
          if (!matches) continue;
          for (const glyph of matches) {
            if ((glyph.codePointAt(0) ?? 0) >= 0x2300 && isMissingGlyph(glyph, s.fontFamily)) {
              out.push(`${el.tagName.toLowerCase()} "${direct.trim().replace(/\s+/g, " ").slice(0, 28)}"`);
              break;
            }
          }
        }
        return out;
      }, 6),
      "raw emoji glyph probe",
      timeoutMs,
    );
  } catch {
    return null;
  }
}

export async function evaluateBrokenImages(
  page: Page,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<string[] | null> {
  try {
    return await withProbeTimeout(
      page.evaluate((cap: number) => {
        const cs = (e: Element) => window.getComputedStyle(e);
        const pageOrigin = window.location.origin;
        const out: string[] = [];
        for (const img of document.querySelectorAll("img")) {
          if (out.length >= cap) break;
          const s = cs(img);
          if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) <= 0.05) {
            continue;
          }
          const src = (img.getAttribute("src") || "").trim();
          const alt = (img.getAttribute("alt") || "").trim().slice(0, 28);
          if (src && !src.startsWith("data:") && !src.startsWith("blob:")) {
            try {
              const resolved = new URL(src, window.location.href);
              if (
                (resolved.protocol === "http:" || resolved.protocol === "https:") &&
                resolved.origin !== pageOrigin
              ) {
                continue;
              }
            } catch {
              // malformed URL falls through to broken check
            }
          }
          if (!src || (img.complete && img.naturalWidth === 0)) {
            const label = alt ? `alt="${alt}"` : src.slice(0, 40) || "(empty src)";
            out.push(`img (${label})`);
          }
        }
        return out;
      }, 6),
      "broken images probe",
      timeoutMs,
    );
  } catch {
    return null;
  }
}

export async function evaluateTabletOverflow(
  page: Page,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<number | null> {
  const original = page.viewportSize();
  try {
    return await withProbeTimeout(
      (async () => {
        await page.setViewportSize({ width: 1024, height: 768 });
        return await page.evaluate(() => {
          const cw = document.documentElement.clientWidth;
          const sw = document.documentElement.scrollWidth;
          return Math.max(0, Math.round(sw - cw));
        });
      })(),
      "tablet overflow probe",
      timeoutMs,
    );
  } catch {
    return null;
  } finally {
    if (original) {
      await withProbeTimeout(
        page.setViewportSize(original),
        "tablet viewport restore",
        Math.min(250, Math.max(1, timeoutMs)),
      ).catch(() => {});
    }
  }
}

export async function evaluateMobileLandscape(
  page: Page,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<{ landscape_overflow_px: number; landscape_header_ratio: number } | null> {
  const original = page.viewportSize();
  try {
    return await withProbeTimeout(
      (async () => {
        await page.setViewportSize({ width: 844, height: 390 });
        return await page.evaluate(() => {
          const cw = document.documentElement.clientWidth;
          const sw = document.documentElement.scrollWidth;
          const vh = window.innerHeight || 390;
          let maxTopChrome = 0;
          for (const el of document.querySelectorAll("header, nav, [role='banner'], body > *")) {
            const s = window.getComputedStyle(el);
            if (s.position !== "fixed" && s.position !== "sticky") continue;
            if (s.display === "none" || s.visibility === "hidden") continue;
            const r = el.getBoundingClientRect();
            if (r.top <= 12 && r.width >= cw * 0.5 && r.height > maxTopChrome && r.height < vh * 0.9) {
              maxTopChrome = r.height;
            }
          }
          return {
            landscape_overflow_px: Math.max(0, Math.round(sw - cw)),
            landscape_header_ratio: Number((maxTopChrome / vh).toFixed(3)),
          };
        });
      })(),
      "mobile landscape probe",
      timeoutMs,
    );
  } catch {
    return null;
  } finally {
    if (original) {
      await withProbeTimeout(
        page.setViewportSize(original),
        "mobile viewport restore",
        Math.min(250, Math.max(1, timeoutMs)),
      ).catch(() => {});
    }
  }
}
