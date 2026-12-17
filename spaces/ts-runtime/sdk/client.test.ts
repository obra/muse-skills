import { afterEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import { spaceQueryClient } from "./src/client";
import { installSpaceA11y } from "./src/client/space-a11y";
import { createSpaceViewerStore } from "./src/client/viewer";

afterEach(() => {
  spaceQueryClient.clear();
});

test("fire-and-forget mutation refetches active queries and evicts inactive queries", async () => {
  let activeCalls = 0;
  let inactiveCalls = 0;

  await spaceQueryClient.fetchQuery({
    queryKey: ["board", "b"],
    queryFn: async () => ({ rev: ++inactiveCalls }),
  });

  const observer = new QueryObserver(spaceQueryClient, {
    queryKey: ["board", "a"],
    queryFn: async () => ({ rev: ++activeCalls }),
  });
  const unsub = observer.subscribe(() => {});
  await new Promise((r) => setTimeout(r, 20));
  expect(activeCalls).toBe(1);
  expect(inactiveCalls).toBe(1);

  const mutation = spaceQueryClient.getMutationCache().build(spaceQueryClient, {
    mutationFn: async () => ({ ok: true }),
  });
  await mutation.execute(undefined);
  await new Promise((r) => setTimeout(r, 20));

  expect(activeCalls).toBe(2);
  expect(inactiveCalls).toBe(1);
  expect(spaceQueryClient.getQueryData(["board", "b"])).toBeUndefined();

  await spaceQueryClient.ensureQueryData({
    queryKey: ["board", "b"],
    queryFn: async () => ({ rev: ++inactiveCalls }),
  });
  expect(inactiveCalls).toBe(2);

  unsub();
});

test("mutation with onSuccess preserves functional setQueryData updates and evicts untouched inactive queries", async () => {
  let activeCalls = 0;
  let otherCalls = 0;

  await spaceQueryClient.fetchQuery({
    queryKey: ["boards"],
    queryFn: async () => ({ count: ++otherCalls }),
  });
  await spaceQueryClient.fetchQuery({
    queryKey: ["inactive-patched"],
    queryFn: async () => ({ count: 10 }),
  });

  const observer = new QueryObserver(spaceQueryClient, {
    queryKey: ["board", "a"],
    queryFn: async () => ({ rev: ++activeCalls }),
  });
  const unsub = observer.subscribe(() => {});
  await new Promise((r) => setTimeout(r, 20));
  expect(activeCalls).toBe(1);

  const mutation = spaceQueryClient.getMutationCache().build(spaceQueryClient, {
    mutationFn: async () => ({ rev: 99 }),
    onSuccess: (data) => {
      spaceQueryClient.setQueryData(["board", "a"], data);
      spaceQueryClient.setQueryData<{ count: number }>(["inactive-patched"], (prev) =>
        prev ? { count: prev.count + 1 } : { count: 1 },
      );
    },
  });
  await mutation.execute(undefined);
  await new Promise((r) => setTimeout(r, 20));

  expect(activeCalls).toBe(1);
  expect(spaceQueryClient.getQueryData(["board", "a"])).toEqual({ rev: 99 });
  expect(spaceQueryClient.getQueryState(["board", "a"])?.isInvalidated).toBe(false);
  expect(spaceQueryClient.getQueryData(["inactive-patched"])).toEqual({ count: 11 });
  expect(spaceQueryClient.getQueryData(["boards"])).toBeUndefined();

  unsub();
  expect(spaceQueryClient.getQueryData(["board", "a"])).toEqual({ rev: 99 });
});

test("late mutation callbacks (async options.onSettled and per-call mutate onSuccess) see inactive cached data before eviction", async () => {
  await spaceQueryClient.fetchQuery({
    queryKey: ["notes"],
    queryFn: async () => [1, 2],
  });
  await spaceQueryClient.fetchQuery({
    queryKey: ["settled-list"],
    queryFn: async () => ({ items: ["a"] }),
  });
  await spaceQueryClient.fetchQuery({
    queryKey: ["untouched"],
    queryFn: async () => ({ stale: true }),
  });

  const observer = new MutationObserver(spaceQueryClient, {
    mutationFn: async () => 3,
    onSettled: async () => {
      await new Promise((r) => setTimeout(r, 15));
      spaceQueryClient.setQueryData<{ items: string[] }>(["settled-list"], (prev) => ({
        items: [...prev!.items, "b"],
      }));
    },
  });
  const unsub = observer.subscribe(() => {});

  await observer.mutate(undefined, {
    onSuccess: (added) => {
      spaceQueryClient.setQueryData<number[]>(["notes"], (old = []) => [...old, added]);
    },
  });

  expect(observer.getCurrentResult().status).toBe("success");
  expect(spaceQueryClient.getQueryData(["notes"])).toEqual([1, 2, 3]);
  expect(spaceQueryClient.getQueryData(["settled-list"])).toEqual({ items: ["a", "b"] });
  expect(spaceQueryClient.getQueryData(["untouched"])).toBeUndefined();

  unsub();
});

test("switching away from a saved view and returning does not synchronously serve stale pre-save data", async () => {
  const server: Record<string, { phone: string }> = {
    a: { phone: "" },
    b: { phone: "999-0000" },
  };
  let releaseSecondFetchA: (() => void) | null = null;
  let fetchACount = 0;
  const fetchRecord = async (id: string) => {
    if (id === "a" && ++fetchACount === 2) {
      await new Promise<void>((resolve) => {
        releaseSecondFetchA = resolve;
      });
    }
    return { ...server[id]! };
  };

  const observer = new QueryObserver(spaceQueryClient, {
    queryKey: ["resume", "a"],
    queryFn: () => fetchRecord("a"),
  });
  const unsub = observer.subscribe(() => {});
  await new Promise((r) => setTimeout(r, 10));
  expect(observer.getCurrentResult().data).toEqual({ phone: "" });

  const save = spaceQueryClient.getMutationCache().build(spaceQueryClient, {
    mutationFn: async (phone: string) => {
      server.a = { phone };
      return { ok: true };
    },
    onSuccess: () => {
      // Mirrors generated Space editors that only set a save banner or invalidate the sidebar list.
    },
  });
  await save.execute("555-0100");

  expect(observer.getCurrentResult().data).toEqual({ phone: "" });

  observer.setOptions({
    queryKey: ["resume", "b"],
    queryFn: () => fetchRecord("b"),
  });
  await new Promise((r) => setTimeout(r, 10));
  expect(observer.getCurrentResult().data).toEqual({ phone: "999-0000" });

  observer.setOptions({
    queryKey: ["resume", "a"],
    queryFn: () => fetchRecord("a"),
  });
  expect(observer.getCurrentResult().data).toBeUndefined();
  expect(releaseSecondFetchA).not.toBeNull();

  releaseSecondFetchA!();
  await new Promise((r) => setTimeout(r, 10));
  expect(observer.getCurrentResult().data).toEqual({ phone: "555-0100" });

  unsub();
});

test("read-only switching between views without a mutation keeps the 30s cache hit", async () => {
  let fetchesA = 0;
  const observer = new QueryObserver(spaceQueryClient, {
    queryKey: ["resume", "a"],
    queryFn: async () => ({ rev: ++fetchesA }),
  });
  const unsub = observer.subscribe(() => {});
  await new Promise((r) => setTimeout(r, 20));
  expect(fetchesA).toBe(1);

  observer.setOptions({
    queryKey: ["resume", "b"],
    queryFn: async () => ({ rev: 1 }),
  });
  await new Promise((r) => setTimeout(r, 20));

  observer.setOptions({
    queryKey: ["resume", "a"],
    queryFn: async () => ({ rev: ++fetchesA }),
  });
  expect(observer.getCurrentResult().data).toEqual({ rev: 1 });
  expect(fetchesA).toBe(1);

  unsub();
});

test("mutation with meta.skipAutoInvalidate opts out of cache invalidation and eviction", async () => {
  await spaceQueryClient.fetchQuery({
    queryKey: ["boards"],
    queryFn: async () => ({ count: 1 }),
  });

  const mutation = spaceQueryClient.getMutationCache().build(spaceQueryClient, {
    mutationFn: async () => ({ ok: true }),
    meta: { skipAutoInvalidate: true },
  });
  await mutation.execute(undefined);

  expect(spaceQueryClient.getQueryData(["boards"])).toEqual({ count: 1 });
  expect(spaceQueryClient.getQueryState(["boards"])?.isInvalidated).toBe(false);
});

test("SDK stylesheet themes default white Recharts tooltips in dark mode without clobbering custom styles", () => {
  const css = readFileSync(join(import.meta.dir, "styles.css"), "utf8");
  expect(css).toContain('.recharts-default-tooltip:is(');
  expect(css).toContain('[style*="background-color: rgb(255, 255, 255)"]');
  expect(css).toContain('background-color: var(--surface, #1a1a1a) !important;');
  expect(css).toContain(':root[data-hatch-host-theme][data-hatch-color-scheme="dark"]');
});

function viewerStoreWithFetch(answer: () => Response) {
  const original = globalThis.fetch;
  let reads = 0;
  globalThis.fetch = (async () => {
    reads += 1;
    return answer();
  }) as unknown as typeof fetch;
  const store = createSpaceViewerStore({ isKnownCall: () => false, refresh: () => {} });
  return { store, reads: () => reads, restore: () => (globalThis.fetch = original) };
}

const viewerBody = {
  ok: true,
  result: {
    you: { id: "muse1you", name: null, role: "use", owner: false },
    host: { id: "muse1host", name: null, role: "edit", owner: true },
    present: [],
    changes: [],
    cursor: "c1",
  },
};

test("viewer reads at most once per short window, however often the page asks", async () => {
  const viewer = viewerStoreWithFetch(() => Response.json(viewerBody));
  try {
    await viewer.store.get();
    for (let i = 0; i < 5; i += 1) {
      const unsubscribe = viewer.store.subscribe(() => {});
      unsubscribe();
      await viewer.store.get();
    }
    expect(viewer.reads()).toBe(1);
    expect(viewer.store.current()?.host.id).toBe("muse1host");
  } finally {
    viewer.restore();
  }
});

test("viewer backs off a 429, honoring Retry-After, and keeps the last context", async () => {
  let busy = false;
  const viewer = viewerStoreWithFetch(() =>
    busy
      ? Response.json(
          { error: { code: "peer_artifact_over_quota" } },
          { status: 429, headers: { "retry-after": "120" } },
        )
      : Response.json(viewerBody),
  );
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    await viewer.store.get();
    busy = true;
    now += 3_000;
    await viewer.store.get();
    expect(viewer.reads()).toBe(2);
    now += 60_000;
    await viewer.store.get();
    expect(viewer.reads()).toBe(2);
    expect(viewer.store.current()?.host.id).toBe("muse1host");
    now += 61_000;
    await viewer.store.get();
    expect(viewer.reads()).toBe(3);
  } finally {
    Date.now = realNow;
    viewer.restore();
  }
});

test("viewer still clears its context while connections are unavailable", async () => {
  let unavailable = false;
  const viewer = viewerStoreWithFetch(() =>
    unavailable
      ? Response.json({ error: { code: "peer_operation_unavailable" } }, { status: 503 })
      : Response.json(viewerBody),
  );
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  try {
    await viewer.store.get();
    unavailable = true;
    now += 3_000;
    await viewer.store.get();
    expect(viewer.store.current()).toBeNull();
    now += 3_000;
    await viewer.store.get();
    expect(viewer.reads()).toBe(2);
  } finally {
    Date.now = realNow;
    viewer.restore();
  }
});


type Listener = (event: unknown) => void;

class FakeElement {
  tagName: string;
  id = "";
  className = "";
  attrs = new Map<string, string>();
  dataset: Record<string, string> = {};
  children: FakeElement[] = [];
  parentElement: FakeElement | null = null;
  isConnected = true;
  rect = { left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 };
  styleProps: Record<string, string> = {
    display: "block",
    visibility: "visible",
    opacity: "1",
    position: "static",
    pointerEvents: "auto",
    overflowX: "visible",
    overflowY: "visible",
    transform: "none",
    filter: "none",
    perspective: "none",
    contain: "none",
    willChange: "auto",
  };
  focused = false;
  scrollHeight = 100;
  clientHeight = 100;
  scrollWidth = 100;
  clientWidth = 100;
  private doc: FakeDocument;

  constructor(doc: FakeDocument, tag: string) {
    this.doc = doc;
    this.tagName = tag.toUpperCase();
  }

  get classList() {
    return {
      contains: (cls: string) => this.className.split(/\s+/).includes(cls),
    };
  }

  appendChild(child: FakeElement): FakeElement {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
    if (name === "id") this.id = value;
    if (name === "class") this.className = value;
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name);
  }

  getBoundingClientRect() {
    return this.rect;
  }

  contains(other: unknown): boolean {
    if (other === this) return true;
    for (const child of this.children) {
      if (child.contains(other)) return true;
    }
    return false;
  }

  focus(): void {
    this.focused = true;
    this.doc.activeElement = this;
  }

  matches(selector: string): boolean {
    return selector.split(",").some((part) => this.matchSimple(part.trim()));
  }

  private matchSimple(sel: string): boolean {
    if (sel.includes(":not(")) {
      const base = sel.split(":not(")[0]!.trim();
      if (base && !this.matchSimple(base)) return false;
      const negs = Array.from(sel.matchAll(/:not\(([^)]+)\)/g)).map((m) => m[1]!.trim());
      return !negs.some((n) => this.matchSimple(n));
    }
    if (sel.startsWith("[") && sel.endsWith("]")) {
      const parts = sel.slice(1, -1).split("][");
      return parts.every((p) => {
        const eq = p.indexOf("=");
        if (eq === -1) return this.hasAttribute(p);
        const k = p.slice(0, eq);
        const v = p.slice(eq + 1).replace(/^["']|["']$/g, "");
        return this.getAttribute(k) === v;
      });
    }
    if (sel.includes("[")) {
      const idx = sel.indexOf("[");
      const tagPart = sel.slice(0, idx);
      const attrPart = sel.slice(idx);
      return (!tagPart || this.matchSimple(tagPart)) && this.matchSimple(attrPart);
    }
    if (sel.startsWith(".")) {
      return this.classList.contains(sel.slice(1));
    }
    return this.tagName === sel.toUpperCase();
  }

  closest(selector: string): FakeElement | null {
    let cur: FakeElement | null = this;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = [];
    const walk = (node: FakeElement) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

class FakeDocument {
  documentElement: FakeElement;
  body: FakeElement;
  activeElement: FakeElement | null = null;
  listeners = new Map<string, Listener[]>();

  constructor() {
    this.documentElement = new FakeElement(this, "html");
    this.body = new FakeElement(this, "body");
    this.documentElement.appendChild(this.body);
    this.activeElement = this.body;
  }

  addEventListener(type: string, fn: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  dispatch(type: string, event: unknown): void {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(event);
    }
  }

  querySelectorAll(selector: string): FakeElement[] {
    return this.documentElement.querySelectorAll(selector);
  }

  querySelector(selector: string): FakeElement | null {
    return this.documentElement.querySelector(selector);
  }
}

const origWindow = globalThis.window;
const origDocument = globalThis.document;
const origHTMLElement = globalThis.HTMLElement;
const origElement = globalThis.Element;
const origHTMLDialogElement = globalThis.HTMLDialogElement;
const origHTMLTableElement = globalThis.HTMLTableElement;
const origHTMLInputElement = globalThis.HTMLInputElement;
const origMutationObserver = globalThis.MutationObserver;

test("fixed inset-0 page layout is never promoted to a modal and does not trap focus away from nav", () => {
  try {
  const doc = new FakeDocument();
  const rafQueue: Array<() => void> = [];
  let observerCallback: (() => void) | null = null;

  class FakeDialog extends FakeElement {}
  class FakeTable extends FakeElement {}
  class FakeInput extends FakeElement {
    type = "text";
  }
  class FakeObserver {
    constructor(cb: () => void) {
      observerCallback = cb;
    }
    observe(): void {}
  }

  const fakeWin = {
    innerWidth: 1280,
    innerHeight: 800,
    scrollTo: () => {},
    addEventListener: () => {},
    requestAnimationFrame: (cb: () => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    },
    setTimeout: (cb: () => void) => {
      cb();
      return 1;
    },
    getComputedStyle: (el: FakeElement) => ({
      ...el.styleProps,
      getPropertyValue: (prop: string) => el.styleProps[prop] ?? "",
    }),
  };

  (globalThis as Record<string, unknown>).window = fakeWin;
  (globalThis as Record<string, unknown>).document = doc;
  (globalThis as Record<string, unknown>).Element = FakeElement;
  (globalThis as Record<string, unknown>).HTMLElement = FakeElement;
  (globalThis as Record<string, unknown>).HTMLDialogElement = FakeDialog;
  (globalThis as Record<string, unknown>).HTMLTableElement = FakeTable;
  (globalThis as Record<string, unknown>).HTMLInputElement = FakeInput;
  (globalThis as Record<string, unknown>).MutationObserver = FakeObserver;

  const nav = doc.body.appendChild(new FakeElement(doc, "nav"));
  const home = nav.appendChild(new FakeElement(doc, "a"));
  home.setAttribute("href", "#");
  const menu = nav.appendChild(new FakeElement(doc, "button"));

  const shell = doc.body.appendChild(new FakeElement(doc, "div"));
  shell.setAttribute("class", "fixed inset-0");
  shell.styleProps.position = "fixed";
  shell.rect = { left: 0, top: 40, right: 1280, bottom: 800, width: 1280, height: 760 };
  shell.appendChild(new FakeElement(doc, "main"));
  const form = shell.appendChild(new FakeElement(doc, "form"));
  const msg = form.appendChild(new FakeInput(doc, "input"));
  msg.setAttribute("id", "msg");
  const send = form.appendChild(new FakeElement(doc, "button"));

  installSpaceA11y();
  while (rafQueue.length > 0) rafQueue.shift()!();

  expect(shell.getAttribute("role")).toBeNull();
  expect(shell.getAttribute("aria-modal")).toBeNull();
  expect(doc.activeElement).toBe(doc.body);
  expect(msg.focused).toBe(false);

  send.focus();
  let tabPrevented = false;
  doc.dispatch("keydown", {
    key: "Tab",
    shiftKey: false,
    preventDefault: () => {
      tabPrevented = true;
    },
  });
  expect(tabPrevented).toBe(false);

  menu.focus();
  expect(doc.activeElement).toBe(menu);

  const modal = doc.body.appendChild(new FakeElement(doc, "div"));
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.rect = { left: 320, top: 160, right: 960, bottom: 640, width: 640, height: 480 };
  const modalInput = modal.appendChild(new FakeInput(doc, "input"));
  modalInput.rect = { left: 360, top: 220, right: 920, bottom: 260, width: 560, height: 40 };
  const modalSave = modal.appendChild(new FakeElement(doc, "button"));
  modalSave.rect = { left: 820, top: 560, right: 920, bottom: 600, width: 100, height: 40 };

  observerCallback?.();
  while (rafQueue.length > 0) rafQueue.shift()!();

  expect(doc.activeElement).toBe(modalInput);

  modalSave.focus();
  let modalTabPrevented = false;
  doc.dispatch("keydown", {
    key: "Tab",
    shiftKey: false,
    preventDefault: () => {
      modalTabPrevented = true;
    },
  });
  expect(modalTabPrevented).toBe(true);
  expect(doc.activeElement).toBe(modalInput);
  } finally {
    (globalThis as Record<string, unknown>).window = origWindow;
    (globalThis as Record<string, unknown>).document = origDocument;
    (globalThis as Record<string, unknown>).HTMLElement = origHTMLElement;
    (globalThis as Record<string, unknown>).Element = origElement;
    (globalThis as Record<string, unknown>).HTMLDialogElement = origHTMLDialogElement;
    (globalThis as Record<string, unknown>).HTMLTableElement = origHTMLTableElement;
    (globalThis as Record<string, unknown>).HTMLInputElement = origHTMLInputElement;
    (globalThis as Record<string, unknown>).MutationObserver = origMutationObserver;
  }
});
