import { describe, expect, test } from "bun:test";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

import type { PortableCtx } from "../../sdk/src/server-contract";
import { sql } from "drizzle-orm";
import { finishBackgroundRefresh, refreshData, refreshEach, refreshStatus, startBackgroundRefresh } from "../../sdk/src/refresh";

function ctxWithDb(agent?: unknown): PortableCtx & { agent: never; invalidations: number } {
  const db = drizzle(createClient({ url: ":memory:" }));
  const ctx = {
    db: () => db,
    agent,
    invalidations: 0,
    invalidateQueries() {
      ctx.invalidations++;
    },
  };
  return ctx as unknown as PortableCtx & { agent: never; invalidations: number };
}

const sharedCopyRefusal = Object.assign(new Error("ctx.tool.web_search is not available in shared web artifacts"), {
  code: "shared_artifact_vm_capability_unavailable",
});

describe("refresh helpers", () => {
  test("a wrapped empty response or a failed save keeps the stored data and records the failure", async () => {
    const ctx = ctxWithDb();
    let saves = 0;
    await expect(
      refreshData(ctx, "books", { label: "books", fetch: async () => ({ results: [], total: 0 }), save: async () => void saves++ }),
    ).rejects.toThrow("the source returned no data");
    expect(saves).toBe(0);
    await refreshData(ctx, "books", { fetch: async () => ({ price: 12, history: [] }), save: async () => void saves++ });
    await refreshData(ctx, "score", { fetch: async () => ({ home: 0, away: 0 }), save: async () => void saves++ });
    expect(saves).toBe(2);
    const refusal = new Error("view only");
    const thrown = await refreshData(ctx, "books", { fetch: async () => [1], save: () => Promise.reject(refusal) }).catch((e) => e);
    expect(thrown.cause).toBe(refusal);
    await expect(
      refreshData(ctx, "books", { label: "books", fetch: async () => [1], save: () => Promise.reject(new Error("disk full")) }),
    ).rejects.toThrow("Couldn't refresh books: saving the new data failed.");
    const status = await refreshStatus(ctx, "books");
    expect(status.running).toBe(false);
    expect(status.error).toContain("saving the new data failed");
  });

  test("a failed, empty or slow fetch saves nothing and keeps the last refresh time", async () => {
    const ctx = ctxWithDb();
    const first = await refreshData(ctx, "prices", { fetch: async () => [1], save: async () => {} });
    let saves = 0;
    const save = async () => void saves++;
    await expect(refreshData(ctx, "prices", { label: "prices", fetch: async () => [], save })).rejects.toThrow(
      "Couldn't refresh prices: the source returned no data. The data shown is from the last successful refresh.",
    );
    await expect(refreshData(ctx, "prices", { fetch: () => Promise.reject(new Error("HTTP 403 KEY")), save })).rejects.toThrow(
      "Couldn't refresh: the data couldn't be fetched.",
    );
    await expect(refreshData(ctx, "prices", { fetch: () => new Promise(() => {}), save, timeoutMs: 20 })).rejects.toThrow(
      "the source took too long to respond",
    );
    expect(saves).toBe(0);
    const status = await refreshStatus(ctx, "prices");
    expect(status.asOf).toBe(first.asOf);
    expect(status.error).toContain("took too long");
  });

  test("refreshEach saves the items that returned data and keeps the others", async () => {
    const ctx = ctxWithDb();
    const saved: string[] = [];
    await expect(
      refreshEach(ctx, "states", {
        label: "states",
        items: ["WA", "OR", "NY"],
        fetch: async (state) => (state === "NY" ? Promise.reject(new Error("503")) : state === "OR" ? [] : [1]),
        save: async (state) => void saved.push(state),
      }),
    ).rejects.toThrow("Couldn't refresh 2 of 3 states: some sources failed.");
    expect(saved).toEqual(["WA"]);
    const status = await refreshStatus(ctx, "states");
    expect(status.asOf).toBeNull();
    expect(status.items.WA?.asOf).not.toBeNull();
    expect(status.items.NY).toEqual({ asOf: null, error: "Couldn't refresh: the data couldn't be fetched." });
    expect(status.items.OR?.asOf).toBeNull();
  });

  test("a background refresh runs until its results save, at most 5 minutes, and never saves empty results", async () => {
    const ctx = ctxWithDb({ spawnTask: async () => ({ ok: true, taskId: "t1" }) });
    expect((await startBackgroundRefresh(ctx, "calendar", { message: "Sync", expectsAction: "saveBusy" })).running).toBe(true);
    let saves = 0;
    expect((await finishBackgroundRefresh(ctx, "calendar", { data: [], save: async () => void saves++ })).error).toContain("found no data");
    const done = await finishBackgroundRefresh(ctx, "calendar", { data: ["busy"], save: async () => void saves++ });
    expect(saves).toBe(1);
    expect(done.asOf).not.toBeNull();

    const reused = ctxWithDb({
      spawnTask: async () => ({ ok: true, taskId: "t0" }),
      status: async () => ({ status: "completed", returnContractStatus: "satisfied" }),
    });
    await finishBackgroundRefresh(reused, "calendar", { data: [], save: async () => {} });
    const kept = await startBackgroundRefresh(reused, "calendar", { message: "Sync", expectsAction: "saveBusy" });
    expect(kept.running).toBe(false);
    expect(kept.error).toContain("found no data");

    await startBackgroundRefresh(ctx, "calendar", { message: "Sync", expectsAction: "saveBusy", timeoutMs: 1 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const late = await refreshStatus(ctx, "calendar");
    expect(late.running).toBe(false);
    expect(late.late).toBe(true);
    expect(late.error).toContain("taking longer than usual");
  });

  test("a shared copy's refusal leaves the status as it was", async () => {
    const ctx = ctxWithDb({ spawnTask: () => Promise.reject(sharedCopyRefusal) });
    const refused = () => Promise.reject(sharedCopyRefusal);
    await expect(refreshData(ctx, "prices", { fetch: refused, save: async () => {} })).rejects.toBe(sharedCopyRefusal);
    expect(await refreshStatus(ctx, "prices")).toMatchObject({ asOf: null, attemptedAt: null, running: false, error: null });
    const first = await refreshData(ctx, "prices", { fetch: async () => [1], save: async () => {} });
    await expect(refreshData(ctx, "prices", { fetch: refused, save: async () => {} })).rejects.toBe(sharedCopyRefusal);
    await expect(refreshEach(ctx, "prices", { items: ["A", "B"], fetch: refused, save: async () => {} })).rejects.toBe(sharedCopyRefusal);
    await expect(startBackgroundRefresh(ctx, "prices", { message: "Sync", expectsAction: "save" })).rejects.toBe(sharedCopyRefusal);
    const after = await refreshStatus(ctx, "prices");
    expect(after).toMatchObject({ asOf: first.asOf, attemptedAt: first.attemptedAt, running: false, error: null, items: {} });
  });

  test("the failure says the old data is shown only when there is old data", async () => {
    const ctx = ctxWithDb();
    const fail = () => Promise.reject(new Error("503"));
    const firstTry = await refreshData(ctx, "news", { label: "news", fetch: fail, save: async () => {} }).catch((e) => e);
    expect(firstTry.message).toBe("Couldn't refresh news: the data couldn't be fetched.");
    await refreshData(ctx, "news", { fetch: async () => [1], save: async () => {} });
    const later = await refreshData(ctx, "news", { label: "news", fetch: fail, save: async () => {} }).catch((e) => e);
    expect(later.message).toContain("The data shown is from the last successful refresh.");
    const saveFailed = await refreshData(ctx, "news", { label: "news", fetch: async () => [1], save: fail }).catch((e) => e);
    expect(saveFailed.message).toBe("Couldn't refresh news: saving the new data failed.");
  });

  test("refreshEach keeps one deadline for the whole run, and a partial or subset refresh leaves other items and open pages alone", async () => {
    const ctx = ctxWithDb();
    const started = Date.now();
    await expect(
      refreshEach(ctx, "slow", { items: Array.from({ length: 8 }, (_, i) => `s${i}`), fetch: () => new Promise(() => {}), save: async () => {}, timeoutMs: 40 }),
    ).rejects.toThrow("Couldn't refresh 8 of 8 items: the source took too long to respond.");
    expect(Date.now() - started).toBeLessThan(400);

    await expect(
      refreshEach(ctx, "tickers", { items: ["A", "B"], fetch: async (t) => (t === "B" ? Promise.reject(new Error("503")) : [1]), save: async () => {} }),
    ).rejects.toThrow("Couldn't refresh 1 of 2 items");
    // A partial failure leaves `asOf` where it was, so telling open pages would let a page that
    // refreshes stale data on read start the same refresh again.
    expect(ctx.invalidations).toBe(0);
    await refreshEach(ctx, "tickers", { items: [{ symbol: "A" }], itemKey: (row) => row.symbol, fetch: async () => [1], save: async () => {} });
    expect(Object.keys((await refreshStatus(ctx, "tickers")).items).sort()).toEqual(["A", "B"]);

    await expect(
      refreshEach(ctx, "added", { items: ["A", "B"], fetch: async (t) => (t === "B" ? Promise.reject(new Error("503")) : [1]), save: async () => {} }),
    ).rejects.toThrow("Couldn't refresh 1 of 2 items");
    const added = await refreshEach(ctx, "added", { items: ["C"], onlyItems: true, fetch: async () => [1], save: async () => {} });
    expect(added.error).toContain("Couldn't refresh 1 of 2 items");
    expect(added.asOf).toBeNull();
    expect(added.items.C?.asOf).not.toBeNull();
    await expect(
      refreshEach(ctx, "added", { items: ["D"], onlyItems: true, fetch: () => Promise.reject(new Error("503")), save: async () => {} }),
    ).rejects.toThrow("Couldn't refresh 1 of 1 items");
    expect((await refreshStatus(ctx, "added")).error).toContain("Couldn't refresh 1 of 2 items");
    const afterRemoval = await refreshEach(ctx, "added", { items: ["A", "C"], fetch: async () => [1], save: async () => {} });
    expect(afterRemoval.error).toBeNull();
    expect(afterRemoval.asOf).not.toBeNull();
  });

  test("only a saved background result tells open pages, a lost task stops counting as late, and a reused task keeps a newer result", async () => {
    const ctx = ctxWithDb({ spawnTask: async () => ({ ok: true, taskId: "t1" }) });
    await startBackgroundRefresh(ctx, "calendar", { message: "Sync", expectsAction: "saveBusy" });
    await finishBackgroundRefresh(ctx, "calendar", { data: [], save: async () => {} });
    expect(ctx.invalidations).toBe(0);
    await finishBackgroundRefresh(ctx, "calendar", { data: ["busy"], save: async () => {} });
    expect(ctx.invalidations).toBe(1);

    await startBackgroundRefresh(ctx, "calendar", { message: "Sync", expectsAction: "saveBusy" });
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
    await ctx.db().run(sql`UPDATE hatch_refresh_status SET running_until = ${twoHoursAgo} WHERE key = 'calendar'`);
    const lost = await refreshStatus(ctx, "calendar");
    expect(lost.late).toBe(false);
    expect(lost.error).toBe("The last refresh didn't finish. The data shown is from the last successful refresh.");

    const raced = ctxWithDb({
      spawnTask: async () => {
        await finishBackgroundRefresh(raced, "calendar", { data: [], save: async () => {} });
        return { ok: true, taskId: "t2" };
      },
      status: async () => ({ status: "completed", returnContractStatus: "satisfied" }),
    });
    const kept = await startBackgroundRefresh(raced, "calendar", { message: "Sync", expectsAction: "saveBusy" });
    expect(kept.error).toContain("found no data");
  });
});
