import { afterEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import { spaceQueryClient } from "./src/client";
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
