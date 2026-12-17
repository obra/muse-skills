// The `observe` primitive behind `probe-ui.js`: one atomic look at a live
// artifact page.
//
// Why this exists at all: the previous verification path handed the builder a
// raw Playwright `page` and asked it to author test files. That makes the model
// *predict* a selector that will be both unique and visible in a rendered state
// it cannot see, and prediction is where it fails — a Tailwind responsive
// layout renders the same content twice (one copy hidden per breakpoint), so
// `getByText("…")` legitimately matches two nodes and which one is visible
// depends on the viewport the test will later run at.
//
// `observe` removes the prediction. It returns only nodes that are *currently
// visible and hit-testable at this viewport*, numbered, and `act` addresses them
// by number against a single-use snapshot id. There is nothing left to guess and
// no timeout for the model to write.
//
// Three channels come back from the SAME frame, because a tree captured at a
// different instant than its screenshot makes a reader hallucinate
// disagreements (a live timer reading 150:08 in the tree and 150:58 in the
// image is the same page, half a minute apart):
//   - `aria`   Playwright's accessibility snapshot — visible nodes only, so the
//              hidden breakpoint twin is simply absent. Identity + semantics.
//   - `nodes`  this module's hit-tested walk — instance numbering and geometry,
//              which the aria tree has no way to express.
//   - screenshot  the only channel that shows whether it *looks* right.

import type { Page } from "playwright";

/** Roles/tags worth offering the auditor as addressable targets. */
const NODE_SELECTOR = [
  "button",
  "a[href]",
  "input",
  "select",
  "textarea",
  "summary",
  "[role]",
  "[onclick]",
  "[contenteditable='true']",
  "h1",
  "h2",
  "h3",
  "li",
  "td",
  "th",
].join(",");

/** Attribute the walk stamps so `act` can re-find a node it offered. */
export const OBSERVE_ATTR = "data-hatch-obs";
/** Stamped by a `tapConfirm` walk on the place that takes the tap for each
 *  control in `tap_operated`: its index in that list. */
const TAP_PLACE_ATTR = "data-hatch-tap-place";

/** Tags that count as an interaction the artifact offers its user. */
const INTERACTIVE_TAGS = new Set([
  "button",
  "a",
  "input",
  "select",
  "textarea",
  "summary",
]);
const INTERACTIVE_ROLES = new Set([
  "button",
  "link",
  "checkbox",
  "radio",
  "switch",
  "tab",
  "menuitem",
  "combobox",
  "textbox",
  "slider",
  "option",
]);

/** How long a settle poll waits for the artifact's queries to go idle. */
export const SETTLE_POLL_TIMEOUT_MS = 8_000;
const SETTLE_POLL_INTERVAL_MS = 100;
/** Consecutive idle polls required before a frame is called settled. */
const SETTLE_STABLE_POLLS = 2;

/** Cap on nodes returned in one observe, so a dense grid can't flood context. */
export const MAX_OBSERVE_NODES = 120;
/** Bound on the clipping scan, which walks far more elements than the node list.
 *  Same reason the page-level probe is bounded: an unbounded per-element layout
 *  read is the one thing in this harness that can stall without limit. */
const MAX_CLIP_SCAN = 4000;
/** Ignore sub-pixel and rounding noise; report real loss only. */
const CLIP_MIN_PX = 3;
/** Content that runs up to the phone bar's height past the first screen still
 *  makes a one-screen page: at rest its last row sits under the bar, and
 *  nothing on the screen says there is more to scroll to. */
const ONE_SCREEN_SLACK_PX = 83;
/** A control running off the bottom of the screen that shows at least this
 *  much above the phone's bar can still be tapped (a minimum touch target). */
const MIN_TAP_PX = 44;

export interface ObservedNode {
  /** 1-based index the model passes back to `act`. */
  i: number;
  role: string | null;
  /** Accessible name, or trimmed text, capped. */
  name: string;
  tag: string;
  /** [x, y, w, h] in CSS px at the current viewport, rounded. */
  bbox: [number, number, number, number];
  enabled: boolean;
  /** True when this node is something a user can operate. */
  interactive: boolean;
  /** Present (true) only on a contenteditable editor, so a by-name `fill`
   *  treats it as a field. */
  editable?: true;
}

/** A visible element whose own text is cut off. */
export interface ClippedNode {
  tag: string;
  text: string;
  kind: "text_truncated" | "past_viewport";
  overflow_px: number;
  bbox: [number, number, number, number];
}

/**
 * Why an interactive control cannot be operated at this viewport.
 *
 * This is the defect class that actually reached users, and
 * neither verification arm caught any of it. Every instance is mechanically
 * decidable in one in-page pass, which is why it belongs here rather than in a
 * model loop: the model spent 244 probe operations to cause 4 app edits, while
 * users reported these within 90 seconds of delivery.
 *
 *  - `occluded`    something is painted on top at the control's centre, so a
 *                  click lands on the occluder. A fixed FAB shearing the primary
 *                  empty-state CTA; a fixed pill covering the footer.
 *  - `invisible`   effective opacity is 0 up the ancestor chain, or an ancestor
 *                  is `visibility: hidden`. The `opacity-0 group-hover:opacity-100`
 *                  pattern lands here: on a phone there is no hover, so the
 *                  control does not exist for that user.
 *  - `clipped_off` the control lies outside an ancestor that cannot scroll to it
 *                  — `overflow: hidden`, or a scrollport with no scroll range in
 *                  that axis. A reps stepper pushed outside a `position: fixed`
 *                  strip is unreachable at any document scroll offset.
 *
 * Deliberately NOT a defect, because each of these would otherwise fire on a
 * correct artifact and the gate would be worthless:
 *  - a control inside a scrollport that CAN scroll to it (a carousel, a
 *    horizontally scrollable week strip) — reported as `needs_inner_scroll`,
 *    never blocking;
 *  - anything under an open dialog (`role=dialog`, `aria-modal`, or a
 *    fixed/absolute overlay covering >60% of the viewport) — covering the page is
 *    what a modal is for;
 *  - anything inside an `aria-hidden="true"` or `inert` subtree, which is the
 *    platform's marker for a closed off-canvas drawer. A drawer that omits it is
 *    an a11y bug on its own terms, so deferring here hides nothing real.
 */
export type UnreachableReason = "occluded" | "invisible" | "clipped_off";

/**
 * Marks the stand-in for the phone's own bottom bar that the audit's mobile
 * capture draws over the page. The attribute's value names the bar in a
 * finding; the finding's `phone_bar` says why the control stays under it.
 */
export const PHONE_BAR_ATTR = "data-hatch-phone-bar";

/**
 * Why a control under the phone's bottom bar cannot be tapped. Content under
 * the bar at rest on a page that scrolls through more content is not a
 * defect: the user scrolls it clear, as on any phone page.
 *  - `pinned`      it is fixed, or sticky to the bottom, so it never moves out.
 *  - `one_screen`  the page's content ends on the first screen, under the bar,
 *                  so the control rests there and scrolling only moves padding.
 */
export type PhoneBarCase = "pinned" | "one_screen";

export interface UnreachableControl {
  name: string;
  tag: string;
  reason: UnreachableReason;
  bbox: [number, number, number, number];
  /** For `occluded`: what is painted on top, to name the fix. */
  occluder?: string;
  /** For `occluded` by the phone's bottom bar: why it stays covered. */
  phone_bar?: PhoneBarCase;
  /** For `clipped_off`: the ancestor that cuts it, and by how much. */
  clipped_by?: string;
  overflow_px?: number;
}

export interface ObserveWalk {
  nodes: ObservedNode[];
  /** Count of interactive nodes present, BEFORE the MAX_OBSERVE_NODES cap. */
  interactive_nodes: number;
  /** Total candidates matched, so a truncated walk is honest about it. */
  total_candidates: number;
  truncated: boolean;
  /** Cut-off text found anywhere on the page, not just among act targets. */
  clipped: ClippedNode[];
  /** Interactive controls a user at this viewport cannot operate. */
  unreachable: UnreachableControl[];
  /** With `tapConfirm`: the controls left out of `unreachable` because a tap
   *  operates them, in the order their tap places are stamped. */
  tap_operated?: UnreachableControl[];
  /** Off-screen but reachable by scrolling an inner scrollport. Informational. */
  needs_inner_scroll: number;
}

/**
 * True when `name` is too generic to identify a control to a reader.
 *
 * An artifact whose inputs are accessibly named `-` (a real case: a weight
 * field and a reps field both named `-`) is broken for assistive tech and
 * unreportable by the auditor, so the walk flags it rather than silently
 * handing back two indistinguishable rows.
 */
export function isUselessName(name: string): boolean {
  const trimmed = name.trim();
  if (trimmed.length === 0) return true;
  // Punctuation-only names ("-", "—", "…", "*") carry no meaning.
  return !/[\p{L}\p{N}]/u.test(trimmed);
}

/**
 * The in-page walk, as a string so it can be `page.evaluate`d without bundling
 * a second copy of this module into the page. Returns `ObserveWalk`.
 *
 * A control that fails the visibility or hit test is CLASSIFIED, not dropped:
 * see `UnreachableControl`. Dropping it told the model nothing, which is how a
 * fixed FAB shearing the primary CTA and a stepper pushed outside a fixed strip
 * both shipped green.
 *
 * Visibility is decided three ways, because each alone lets something through:
 * a non-zero box (rules out `display:none` and collapsed containers), computed
 * `visibility`/`opacity` (rules out a painted-but-invisible node), and
 * `elementFromPoint` containment at the box centre (rules out anything covered
 * by an overlay, which is exactly the state a screenshot shows as "there" and a
 * click fails on).
 *
 * With `tapConfirm`, a control these rules would report is dropped when a tap
 * operates it: see the comment at `tapConfirm` in the script.
 */
export function observeWalkScript(
  selector: string,
  attr: string,
  maxNodes: number,
  tapConfirm = false,
): string {
  return `(() => {
  // Clear the previous walk's numbering FIRST.
  //
  // The attribute is how \`act\` addresses a node, and it is set only on the
  // elements a walk emits. An element that was node 13 last walk and drops out of
  // this one — scrolled away, covered by a modal, unmounted-but-reused — keeps
  // \`13\`, so when this walk gives 13 to something else the locator matches two
  // elements and the act fails \`stale_node\`. That is the strict-mode ambiguity
  // this probe exists to remove, reintroduced by its own bookkeeping: in
  // production it cost 4 of one run's 14 batch calls, one of them abandoning a
  // 12-step flow at step 1.
  for (const stale of Array.from(document.querySelectorAll("[" + ${JSON.stringify(attr)} + "]"))) {
    stale.removeAttribute(${JSON.stringify(attr)});
  }
  const els = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
  const interactiveTags = new Set(${JSON.stringify([...INTERACTIVE_TAGS])});
  const interactiveRoles = new Set(${JSON.stringify([...INTERACTIVE_ROLES])});
  const out = [];
  const unreachable = [];
  // The element of each entry of unreachable, in the same order.
  const reportedEls = [];
  let needsInnerScroll = 0;
  let interactive = 0;
  let candidates = 0;

  const label = (el) => {
    const n = (
      el.getAttribute("aria-label") ||
      el.getAttribute("placeholder") ||
      el.getAttribute("title") ||
      (el.textContent || "")
    ).replace(/\\s+/g, " ").trim().slice(0, 80);
    return n || el.tagName.toLowerCase();
  };
  const brief = (el) => {
    if (el === null) return "unknown";
    const cls = (el.getAttribute("class") || "").split(/\\s+/).slice(0, 3).join(".");
    return el.tagName.toLowerCase() + (cls ? "." + cls : "");
  };
  // Effective, not own. getComputedStyle(el).opacity is the element's OWN
  // opacity: a child of an opacity-0 ancestor computes 1, and elementFromPoint
  // happily hits a fully transparent element. Checking only the element made the
  // walk report an 'opacity-0 group-hover:opacity-100' delete button as visible
  // AND interactive at 390px, manufacturing confidence about a control a phone
  // user cannot see.
  // aria-hidden / inert is the platform's own "not currently available" marker.
  // A closed off-canvas drawer sits outside the body's clip, so without this it
  // reports every one of its buttons as clipped_off on every audit.
  const inUnavailableSubtree = (el) => {
    for (let n = el; n !== null && n !== document.documentElement; n = n.parentElement) {
      if (n.getAttribute("aria-hidden") === "true") return true;
      if (n.hasAttribute("inert")) return true;
    }
    return false;
  };
  // An open dialog legitimately covers the page. Treating that as a defect would
  // flag every background control whenever an audit lands with a modal open.
  const isModalOverlay = (el) => {
    for (let n = el; n !== null && n !== document.documentElement; n = n.parentElement) {
      const role = n.getAttribute("role");
      if (role === "dialog" || role === "alertdialog") return true;
      if (n.getAttribute("aria-modal") === "true") return true;
      const b = n.getBoundingClientRect();
      const covers = (b.width * b.height) / Math.max(window.innerWidth * window.innerHeight, 1);
      const pos = getComputedStyle(n).position;
      if (covers > 0.6 && (pos === "fixed" || pos === "absolute")) return true;
    }
    return false;
  };
  const effectivelyInvisible = (el) => {
    for (let n = el; n !== null && n !== document.documentElement; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.visibility === "hidden" || s.display === "none") return true;
      if (Number(s.opacity) === 0) return true;
    }
    return false;
  };
  // The nearest ancestor that clips or scrolls, and whether it can reach the rect.
  const clipStatus = (el, r) => {
    const area = Math.max(r.width * r.height, 1);
    for (let n = el.parentElement; n !== null && n !== document.documentElement; n = n.parentElement) {
      const s = getComputedStyle(n);
      const ox = s.overflowX, oy = s.overflowY;
      const clipsX = ox === "hidden" || ox === "clip" || ox === "auto" || ox === "scroll";
      const clipsY = oy === "hidden" || oy === "clip" || oy === "auto" || oy === "scroll";
      if (!clipsX && !clipsY) continue;
      const b = n.getBoundingClientRect();
      // Fraction of the control the scrollport hides. A sliver left showing is as
      // unusable as none; a 2px trim is not a defect, so require most of it gone.
      const vw = Math.max(0, Math.min(r.right, b.right) - Math.max(r.left, b.left));
      const vh = Math.max(0, Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top));
      const hiddenFrac = 1 - (vw * vh) / area;
      if (hiddenFrac < 0.5) return null;
      const offX = r.right > b.right || r.left < b.left;
      const offY = r.bottom > b.bottom || r.top < b.top;
      const scrollableX = (ox === "auto" || ox === "scroll") && n.scrollWidth > n.clientWidth + 1;
      const scrollableY = (oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1;
      // A carousel the user can swipe to is not a defect; overflow hidden, or a
      // scrollport with no scroll range in the offending axis, is.
      if ((offX && scrollableX) || (offY && scrollableY)) {
        return { reachable: true, by: brief(n), px: 0 };
      }
      const px = Math.round(Math.max(
        r.right - b.right, b.left - r.left, r.bottom - b.bottom, b.top - r.top, 1));
      return { reachable: false, by: brief(n), px };
    }
    return null;
  };
  const probes = [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]];
  // Asked only with tapConfirm (the phone audit's last walk): would a tap
  // operate a control the rules below report? They judge a control where it
  // stands when the page loads, which reports controls a user operates fine: a
  // checkbox, radio, file or colour input hidden on purpose and operated
  // through its <label>, and a control under a pinned bar until the user
  // scrolls. Each place a user could tap for the control (its labels, then its
  // own box) is scrolled to the middle of the screen and tested there. The
  // page is left scrolled.
  const tapConfirm = ${JSON.stringify(tapConfirm)};
  // Inside a label these take the tap for themselves: HTML's interactive
  // content, and what holds a document of its own.
  const takesTap = "a[href],audio[controls],button,details,embed,iframe,img[usemap]," +
    "input:not([type=hidden]),label,object,select,textarea,video[controls]";
  // The next box up as the page is laid out: through slots and shadow hosts.
  const up = (n) => n.assignedSlot || n.parentElement || n.getRootNode().host;
  // True when a tap at (x, y) goes to el: it lands in el, or on a label that
  // passes it on to el.
  const tapGoesTo = (el, x, y) => {
    // What the tap lands on, through the shadow trees the page left open, and
    // everything that holds it, innermost first.
    let hit = document.elementFromPoint(x, y);
    while (hit && hit.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    const chain = [];
    for (let n = hit; n; n = up(n)) chain.push(n);
    if (chain.includes(el)) return true;
    // Only for these input types is one tap on the label the whole operation.
    const byLabel = el.localName === "input" && ["checkbox", "radio", "file", "color"].includes(el.type);
    const at = chain.findIndex((n) => n.localName === "label");
    if (!byLabel || at < 0 || chain[at].control !== el) return false;
    // Between the tap and the label, interactive content takes the tap for
    // itself, and a custom element with no open shadow tree may hold a closed one.
    return !chain.slice(0, at).some((n) => n.matches(takesTap) || (n.localName.includes("-") && !n.shadowRoot));
  };
  // True when a finger cannot scroll n along the axis ("X" or "Y"): overflow
  // hidden or clip. The root scrolls as the page, with the body's overflow
  // when it sets none of its own.
  const fingerLocked = (n, axis) => {
    const own = getComputedStyle(n)["overflow" + axis];
    const overflow = n === document.documentElement && own === "visible"
      ? getComputedStyle(document.body)["overflow" + axis]
      : own;
    return overflow === "hidden" || overflow === "clip";
  };
  // The place where a tap operates el, if there is one.
  const tapPlace = (el) => {
    if (el.matches(":disabled")) return undefined;
    const sized = (n) => {
      const r = n.getBoundingClientRect();
      return r.width >= 10 && r.height >= 10;
    };
    // A label without a box of its own (display: contents) is tapped on what it holds.
    const faces = Array.from(el.labels || []).map((l) =>
      sized(l) ? l : Array.from(l.querySelectorAll("*")).find((d) => d !== el && sized(d)));
    return [...faces, el].find((place) => {
      // Nothing is drawn there for a user to tap, or it is smaller than a
      // finger aims at.
      if (place === undefined || effectivelyInvisible(place) || !sized(place)) return false;
      // The browser scrolls the place to the middle of the screen. It also
      // scrolls what a finger cannot, so that is put back. A finger pans a box
      // only where touch-action leaves that direction to it on every box
      // around the place, up to that one. The place's own touch-action does
      // not count, because a swipe can start beside it.
      const held = [];
      for (let n = up(place); n; n = up(n)) held.push([n, n.scrollLeft, n.scrollTop]);
      place.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const pans = (n, axes) =>
        new RegExp("^(auto|manipulation)$|pan-(" + axes + ")").test(getComputedStyle(n).touchAction);
      let [panX, panY] = [true, true];
      for (const [n, left, top] of held) {
        panX = panX && pans(n, "x|left|right");
        panY = panY && pans(n, "y|up|down");
        n.scrollTo({
          left: panX && !fingerLocked(n, "X") ? n.scrollLeft : left,
          top: panY && !fingerLocked(n, "Y") ? n.scrollTop : top,
          behavior: "instant",
        });
      }
      // The walk's own five points; a majority must take the tap.
      const r = place.getBoundingClientRect();
      return probes.filter(([fx, fy]) => tapGoesTo(el, r.x + r.width * fx, r.y + r.height * fy)).length >= 3;
    });
  };
  const phoneBar = document.querySelector("[" + ${JSON.stringify(PHONE_BAR_ATTR)} + "]");
  const docScroller = document.scrollingElement || document.documentElement;
  const docScrolls = () => docScroller.scrollHeight > window.innerHeight + 1;
  const scrollsY = (n) => {
    const s = getComputedStyle(n);
    return (s.overflowY === "auto" || s.overflowY === "scroll") && n.scrollHeight > n.clientHeight + 1;
  };
  const pins = (s) => s.position === "fixed" || (s.position === "sticky" && s.bottom !== "auto");
  // A fixed element as tall as the screen is the page's own frame (the SDK
  // root is one), so what it holds scrolls or ends with the page.
  const pinnedToViewport = (el) => {
    for (let n = el; n !== null && n !== document.documentElement; n = n.parentElement) {
      if (n !== el && scrollsY(n)) return false;
      if (pins(getComputedStyle(n)) && n.getBoundingClientRect().height < window.innerHeight * 0.6) {
        return true;
      }
    }
    return false;
  };
  // Measured on text, controls and media, not boxes: the SDK root pads its
  // bottom, and a min-h-screen wrapper fills the screen with nothing in it.
  const contentBottoms = new Map();
  const contentBottom = (scroller) => {
    const known = contentBottoms.get(scroller);
    if (known !== undefined) return known;
    const start = scroller === docScroller ? document.body : scroller;
    let bottom = -Infinity;
    let scanned = 0;
    const consider = (b) => { if (b.width > 0 && b.height > 0) bottom = Math.max(bottom, b.bottom); };
    const walker = document.createTreeWalker(start, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => {
        if (n === phoneBar) return NodeFilter.FILTER_REJECT;
        const s = getComputedStyle(n);
        if (s.display === "none" || s.visibility === "hidden" || pins(s)) return NodeFilter.FILTER_REJECT;
        if (n !== start && scrollsY(n)) {
          consider(n.getBoundingClientRect());
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let n = walker.nextNode(); n !== null && scanned < ${MAX_CLIP_SCAN}; n = walker.nextNode()) {
      scanned += 1;
      const tag = n.tagName.toLowerCase();
      const own = Array.from(n.childNodes).some(
        (c) => c.nodeType === 3 && (c.textContent || "").trim().length > 0,
      );
      if (own || interactiveTags.has(tag) || ["img", "svg", "canvas", "video", "iframe"].includes(tag)) {
        consider(n.getBoundingClientRect());
      }
    }
    contentBottoms.set(scroller, bottom);
    return bottom;
  };
  const phoneBarCase = (el) => {
    if (pinnedToViewport(el)) return "pinned";
    let scroller = null;
    for (let n = el.parentElement; n !== null && n !== document.documentElement; n = n.parentElement) {
      if (scrollsY(n)) { scroller = n; break; }
    }
    if (scroller === null && docScrolls()) scroller = docScroller;
    if (scroller === null) return "one_screen";
    const visibleBottom = scroller === docScroller
      ? window.innerHeight
      : Math.min(scroller.getBoundingClientRect().bottom, window.innerHeight);
    return contentBottom(scroller) <= visibleBottom + ${ONE_SCREEN_SLACK_PX} ? "one_screen" : null;
  };
  for (const el of els) {
    // Chromium still returns boxes for content it does not render: the body of
    // a closed <details>, a hidden="until-found" panel, content-visibility: hidden.
    if (!el.checkVisibility()) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.bottom < 0 || r.top > window.innerHeight * 3) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none") continue;
    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute("role");
    const isInteractive =
      interactiveTags.has(tag) ||
      (role !== null && interactiveRoles.has(role)) ||
      el.hasAttribute("onclick") ||
      el.getAttribute("contenteditable") === "true";

    // Classify why a control is unusable rather than dropping it silently. A
    // dropped node tells the model nothing; "this button is under your fixed
    // FAB" tells it what to fix.
    // Not a defect and not a node: the author has marked this subtree
    // unavailable, so neither report it nor offer it as an act target.
    if (inUnavailableSubtree(el)) continue;
    if (effectivelyInvisible(el)) {
      if (isInteractive && unreachable.length < 25) {
        reportedEls.push(el);
        unreachable.push({ name: label(el), tag, reason: "invisible",
          bbox: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] });
      }
      continue;
    }
    const clip = clipStatus(el, r);
    // A control the page's scroller cuts off at the bottom of the screen is
    // reachable by scrolling, but what shows of it can sit under the bar at
    // rest: test it for the bar before counting it reachable.
    const barFirst = clip !== null && clip.reachable && phoneBar !== null &&
      r.top < window.innerHeight && r.bottom > window.innerHeight &&
      r.left >= -1 && r.right <= window.innerWidth + 1;
    if (clip !== null && !barFirst) {
      if (clip.reachable) {
        needsInnerScroll += 1;
      } else if (isInteractive && unreachable.length < 25) {
        reportedEls.push(el);
        unreachable.push({ name: label(el), tag, reason: "clipped_off",
          clipped_by: clip.by, overflow_px: clip.px,
          bbox: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] });
      }
      continue;
    }
    let hit = true;
    let occluder = null;
    let underBar = false;
    // A control running off the bottom of the screen is tested for the bar
    // only, which covers whatever part of it shows.
    const offBottom = phoneBar !== null && r.top < window.innerHeight && r.bottom > window.innerHeight;
    if (r.top >= 0 && (r.bottom <= window.innerHeight || offBottom)) {
      // Five samples, not one. The shipped defect was a fixed FAB shearing the
      // primary CTA: part covered, centre clear, invisible to a centre-only test.
      let covered = 0;
      let barCovered = 0;
      let modal = false;
      for (const [fx, fy] of probes) {
        const px = Math.min(Math.max(r.x + r.width * fx, 1), window.innerWidth - 1);
        const py = Math.min(Math.max(r.y + r.height * fy, 1), window.innerHeight - 1);
        const at = document.elementFromPoint(px, py);
        if (at === null || el.contains(at) || at.contains(el)) continue;
        if (phoneBar !== null && phoneBar.contains(at)) { barCovered += 1; continue; }
        if (modal) continue;
        if (isModalOverlay(at)) { modal = true; covered = 0; occluder = null; continue; }
        covered += 1;
        if (occluder === null) occluder = at;
      }
      // A majority covered is substantial; a clipped edge is not a defect.
      underBar = barCovered >= 3;
      // Off the bottom of the screen, what counts is how much of the control
      // shows above the bar to tap, not how much of its full box is below it.
      if (offBottom && underBar) underBar = phoneBar.getBoundingClientRect().top - r.top < ${MIN_TAP_PX};
      hit = covered < 3 && !underBar;
      if (offBottom && !underBar) hit = true;
      if (hit || underBar) occluder = null;
    }
    const barCase = !hit && underBar ? phoneBarCase(el) : null;
    if (underBar && barCase === null) hit = true;
    if (!hit) {
      if (isInteractive && unreachable.length < 25) {
        reportedEls.push(el);
        unreachable.push({ name: label(el), tag, reason: "occluded",
          occluder: barCase !== null ? phoneBar.getAttribute(${JSON.stringify(PHONE_BAR_ATTR)}) : brief(occluder),
          ...(barCase !== null ? { phone_bar: barCase } : {}),
          bbox: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] });
      }
      continue;
    }
    if (barFirst) {
      needsInnerScroll += 1;
      continue;
    }
    candidates += 1;
    if (isInteractive) interactive += 1;
    if (out.length >= ${maxNodes}) continue;
    const name = (
      el.getAttribute("aria-label") ||
      el.getAttribute("placeholder") ||
      el.getAttribute("title") ||
      (el.textContent || "")
    ).replace(/\\s+/g, " ").trim().slice(0, 80);
    const i = out.length + 1;
    el.setAttribute(${JSON.stringify(attr)}, String(i));
    out.push({
      i,
      role,
      name,
      tag,
      bbox: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      enabled: !(el.disabled === true || el.getAttribute("aria-disabled") === "true"),
      interactive: isInteractive,
      ...(el.getAttribute("contenteditable") === "true" ? { editable: true } : {}),
    });
  }
  // Second pass, wider scope: clipping lives on text-bearing spans, paragraphs
  // and table cells, which are not act targets and so are absent from the list
  // above. Every visual defect these audits historically missed was this shape —
  // a column truncated to "DA AP", a badge cut at its parent's edge, a heading
  // clipped at the viewport — so scan for it directly instead of leaving it to
  // whoever opens the screenshot.
  const clipped = [];
  let scanned = 0;
  for (const el of Array.from(document.body ? document.body.querySelectorAll("*") : [])) {
    if (scanned >= ${MAX_CLIP_SCAN}) break;
    scanned += 1;
    if (clipped.length >= 20) break;
    const own = Array.from(el.childNodes).some(
      (n) => n.nodeType === 3 && (n.textContent || "").trim().length > 0,
    );
    if (!own) continue;
    const r2 = el.getBoundingClientRect();
    if (r2.width <= 0 || r2.height <= 0) continue;
    const cs2 = getComputedStyle(el);
    if (cs2.visibility === "hidden" || cs2.display === "none") continue;
    const truncPx = el.clientWidth > 0 ? el.scrollWidth - el.clientWidth : 0;
    const pastPx = r2.right - window.innerWidth;
    const kind = truncPx >= ${CLIP_MIN_PX}
      ? "text_truncated"
      : pastPx >= ${CLIP_MIN_PX}
        ? "past_viewport"
        : null;
    if (kind === null) continue;
    clipped.push({
      tag: el.tagName.toLowerCase(),
      text: (el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 60),
      kind,
      overflow_px: Math.round(kind === "text_truncated" ? truncPx : pastPx),
      bbox: [Math.round(r2.x), Math.round(r2.y), Math.round(r2.width), Math.round(r2.height)],
    });
  }
  // A control cut off inside a box keeps its verdict, and a full list stays
  // whole, because past it the walk did not look. The place that takes the tap
  // is stamped, so that the caller can check that something is drawn there.
  const tapOperated = [];
  const confirmed = !tapConfirm || unreachable.length >= 25 ? unreachable : unreachable.filter((u, k) => {
    const place = u.reason === "clipped_off" ? undefined : tapPlace(reportedEls[k]);
    if (place === undefined) return true;
    place.setAttribute(${JSON.stringify(TAP_PLACE_ATTR)}, String(tapOperated.length));
    tapOperated.push(u);
    return false;
  });
  return {
    nodes: out,
    interactive_nodes: interactive,
    total_candidates: candidates,
    truncated: candidates > out.length,
    clipped,
    unreachable: confirmed,
    tap_operated: tapOperated,
    needs_inner_scroll: needsInnerScroll,
  };
})()`;
}

/**
 * Freeze the clock and the RNG for the life of the page.
 *
 * A third of shipped artifacts render live time. Without this, every screenshot
 * of those differs from the last one for reasons that mean nothing — which
 * destroys round-to-round screenshot comparison and makes any assertion about a
 * displayed time permanently unsatisfiable (a test waiting for "25:00" on a
 * countdown is waiting for text that will never appear again once it ticks).
 *
 * Installed as an init script so it lands before artifact code runs.
 */
export function freezeTimeScript(epochMs: number): string {
  return `(() => {
  const FIXED = ${epochMs};
  const RealDate = Date;
  class FrozenDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) { super(FIXED); } else { super(...args); }
    }
    static now() { return FIXED; }
  }
  // Keep instanceof and the prototype chain intact for libraries that check.
  Object.defineProperty(FrozenDate, "name", { value: "Date" });
  globalThis.Date = FrozenDate;
  if (globalThis.performance) {
    let t = 0;
    globalThis.performance.now = () => (t += 16);
  }
  // Deterministic LCG so seeded shuffles/ids repeat across audit rounds.
  let seed = 0x2f6e2b1;
  Math.random = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
})()`;
}

/**
 * How far the daemon's clock is from this process's, or null when they agree.
 *
 * Evals run the daemon at a scenario date under libfaketime. Chromium hangs with
 * libfaketime loaded, so the daemon starts this harness without it, on the real
 * clock, and passes its own clock at spawn in HATCH_SPACES_PAGE_EPOCH_MS. Pages
 * rendered for the builder are shifted by this offset so they show the scenario
 * date, not the real one. Read once at startup; the spawn-to-read delay is the
 * harness's boot time.
 */
export const SCENARIO_CLOCK_OFFSET_MS: number | null = (() => {
  const raw = Number((process.env.HATCH_SPACES_PAGE_EPOCH_MS ?? "").trim());
  return Number.isFinite(raw) && raw > 0 ? raw - Date.now() : null;
})();

/**
 * Shift the page's wall clock by `offsetMs` while leaving it running, unlike
 * `freezeTimeScript`. Only `Date` moves; timers and `performance.now()` keep
 * their real behavior. `Date()` called as a function and subclasses still work.
 *
 * Installed as an init script so it lands before artifact code runs.
 */
export function shiftTimeScript(offsetMs: number): string {
  return `(() => {
  const OFFSET = ${offsetMs};
  const RealDate = Date;
  const now = () => RealDate.now() + OFFSET;
  function ShiftedDate(...args) {
    if (!new.target) return new RealDate(now()).toString();
    return Reflect.construct(RealDate, args.length === 0 ? [now()] : args, new.target);
  }
  ShiftedDate.prototype = RealDate.prototype;
  ShiftedDate.now = now;
  ShiftedDate.parse = RealDate.parse;
  ShiftedDate.UTC = RealDate.UTC;
  Object.defineProperty(ShiftedDate, "name", { value: "Date" });
  globalThis.Date = ShiftedDate;
})()`;
}

/** One settle attempt's outcome. `in_flight` is null when the page exposes no SDK
 *  hook and the attempt waited on Playwright's network idle instead. */
export interface SettleResult {
  settled: boolean;
  settle_ms: number;
  in_flight: number | null;
}

/** Poll the SDK's in-flight count (`window.__hatchAuditSettle`, installed by
 *  `installAuditSettleProbe`) until it holds at zero for `SETTLE_STABLE_POLLS`
 *  polls or `timeoutMs` elapses. Null when the page exposes no hook. */
export async function pollSdkIdle(
  page: Page,
  timeoutMs: number,
): Promise<SettleResult | null> {
  const startedAt = Date.now();
  const probe = async (): Promise<number | null> => {
    try {
      return (await page.evaluate(
        "typeof window.__hatchAuditSettle === 'function' ? window.__hatchAuditSettle() : null",
      )) as number | null;
    } catch {
      // A navigation mid-poll invalidates the context; treat as unknown.
      return null;
    }
  };

  const first = await probe();
  if (first === null) return null;

  let idleStreak = 0;
  let last = first;
  while (Date.now() - startedAt < timeoutMs) {
    last = (await probe()) ?? 0;
    idleStreak = last === 0 ? idleStreak + 1 : 0;
    if (idleStreak >= SETTLE_STABLE_POLLS) {
      return { settled: true, settle_ms: Date.now() - startedAt, in_flight: 0 };
    }
    await page.waitForTimeout(SETTLE_POLL_INTERVAL_MS);
  }
  return { settled: false, settle_ms: Date.now() - startedAt, in_flight: last };
}

/**
 * Wait for the artifact's own data layer to go idle.
 *
 * 95 of 96 shipped artifacts import the SDK's single `spaceQueryClient`, so
 * "is this app done loading" is a question the platform can answer instead of
 * one the model has to guess with a sleep. When the hook is absent fall back to
 * Playwright's network idle.
 *
 * Returns how long settling took and whether it actually reached idle, so a
 * caller can report "still fetching after 8s" as a finding rather than silently
 * screenshotting a spinner. The fallback is as honest: `settled` is false when
 * idle did not arrive inside the window, because a swallowed timeout once read
 * as settled and sent a loading frame downstream with no signal that it was one.
 */
export async function settlePage(
  page: Page,
  networkIdleFallbackMs: number,
): Promise<SettleResult> {
  const startedAt = Date.now();
  const sdk = await pollSdkIdle(page, SETTLE_POLL_TIMEOUT_MS);
  if (sdk !== null) return sdk;

  let idle = true;
  await page
    .waitForLoadState("networkidle", { timeout: networkIdleFallbackMs })
    .catch(() => {
      idle = false;
    });
  return { settled: idle, settle_ms: Date.now() - startedAt, in_flight: null };
}

/** Run the walk against a live page. `tapConfirm` drops reported controls a
 *  tap operates (see observeWalkScript). */
export async function observeNodes(page: Page, tapConfirm = false): Promise<ObserveWalk> {
  return (await page.evaluate(
    observeWalkScript(NODE_SELECTOR, OBSERVE_ATTR, MAX_OBSERVE_NODES, tapConfirm),
  )) as ObserveWalk;
}

/**
 * The controls of a `tapConfirm` walk whose tap place draws nothing: hiding the
 * place leaves its screenshot the same, so a user has nothing to aim at (label
 * text in the page's colour, an empty label). A place that cannot be
 * photographed, or is not reached within five seconds, is not proven drawn, so
 * its control stays reported too.
 */
export async function undrawnTapPlaces(page: Page, walk: ObserveWalk): Promise<UnreachableControl[]> {
  const undrawn: UnreachableControl[] = [];
  const deadline = performance.now() + 5_000;
  const limit = { timeout: 1_000 };
  const places = walk.tap_operated ?? [];
  for (const [i, control] of places.entries()) {
    if (performance.now() > deadline) return [...undrawn, ...places.slice(i)];
    const place = page.locator(`[${TAP_PLACE_ATTR}="${i}"]`);
    const shot = () => place.screenshot({ animations: "disabled", scale: "css", ...limit });
    const opacity = (value: string) =>
      place.evaluate((el, v) => (el as HTMLElement).style.setProperty("opacity", v, "important"), value, limit);
    try {
      // Back to the middle of the screen, where the walk tested the tap.
      // Playwright's own scroll stops as soon as the place is on screen, which
      // can be under a pinned bar, and then both pictures show the bar.
      await place.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }), undefined, limit);
      const shown = await shot();
      await opacity("0");
      const hidden = await shot();
      // Shown again, or a place inside this one would be photographed hidden.
      await opacity("");
      if (shown.equals(hidden)) undrawn.push(control);
    } catch {
      undrawn.push(control);
    }
  }
  return undrawn;
}

/**
 * Playwright's accessibility snapshot of the visible tree.
 *
 * Best-effort: an `ariaSnapshot` failure must degrade the look, never fail it —
 * the numbered walk above is what `act` binds to, so a missing tree costs
 * semantics, not addressability.
 */
export async function ariaSnapshot(page: Page): Promise<string | null> {
  try {
    return await page.locator("body").ariaSnapshot();
  } catch {
    return null;
  }
}

/** Cut-off text the walk measured, reported as findings rather than left for
 *  whoever opens the screenshot to notice. */
export function clippedNodes(walk: ObserveWalk): ClippedNode[] {
  return (walk.clipped ?? []).filter((c) => c.text.trim().length > 0);
}

/** Names in the walk that no reader could act on, for the a11y finding. */
export function unnamedInteractiveNodes(walk: ObserveWalk): ObservedNode[] {
  return walk.nodes.filter((n) => n.interactive && isUselessName(n.name));
}
