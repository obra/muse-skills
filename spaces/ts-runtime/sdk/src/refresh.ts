import { sql } from "drizzle-orm";
import { z } from "zod";

import type { PortableCtx } from "./server-contract";

export interface RefreshStatus {
  readonly key: string;
  /** When a refresh last saved data (ISO 8601), or null. */
  readonly asOf: string | null;
  readonly attemptedAt: string | null;
  readonly running: boolean;
  /** A background refresh ran past its time limit without a result; it may still finish. */
  readonly late: boolean;
  /** When the page should stop showing the refresh as running (ISO 8601), or null. */
  readonly runningUntil: string | null;
  /** Why the last refresh failed, as a sentence to show next to the stored data, or null. */
  readonly error: string | null;
  /**
   * Per item of a {@link refreshEach}, by item key: when it last fetched (null if it never has)
   * and why its last fetch failed. An item missing here or with a null `asOf` was never fetched,
   * so show it as not checked yet, never as "none".
   */
  readonly items: Readonly<Record<string, ItemStatus>>;
}

export interface ItemStatus {
  readonly asOf: string | null;
  readonly error: string | null;
}

interface CommonOptions<T> {
  /** Default 90 s; for {@link refreshEach}, for the whole run. */
  readonly timeoutMs?: number;
  /**
   * Default: null, an empty array or object, or an object that holds a list or object and whose
   * fields are all empty, zero, blank or false (a wrapped empty answer such as
   * `{ results: [], total: 0 }`) counts as no data.
   */
  readonly isEmpty?: (data: T) => boolean;
  /** What is refreshed in the failure sentence, such as "prices". Default: none. */
  readonly label?: string;
}

export interface RefreshDataOptions<T> extends CommonOptions<T> {
  readonly fetch: (signal: AbortSignal) => Promise<T>;
  /** Runs only after `fetch` returned data; put deletes here. */
  readonly save: (data: T) => Promise<void>;
}

/** The item's key in `status.items`, such as its ticker; required for object items. Default: the item. */
type ItemKeyOption<I> = [I] extends [string | number]
  ? { readonly itemKey?: (item: I) => string }
  : { readonly itemKey: (item: I) => string };

export type RefreshEachOptions<I, T> = CommonOptions<T> &
  ItemKeyOption<I> & {
    readonly items: readonly I[];
    readonly fetch: (item: I, signal: AbortSignal) => Promise<T>;
    /** Runs only for an item whose fetch returned data. */
    readonly save: (item: I, data: T) => Promise<void>;
    /** Refresh only these items, such as one just added: each item's own status is recorded, and
     *  the page's status (its time and failure) is left alone. */
    readonly onlyItems?: boolean;
  };

export interface BackgroundRefreshOptions {
  readonly message: string;
  /** The action the task calls with its results; it calls {@link finishBackgroundRefresh}. */
  readonly expectsAction: string;
  /** How long the page shows the refresh as running, at most (and by default) 5 minutes. */
  readonly timeoutMs?: number;
  readonly label?: string;
}

export interface FinishBackgroundRefreshOptions<T> extends Omit<CommonOptions<T>, "timeoutMs"> {
  readonly data: T;
  readonly save: (data: T) => Promise<void>;
}

type TaskResult = { ok: true; taskId: string } | { ok: false; error: string };
type BackgroundCtx = PortableCtx & {
  readonly agent: {
    spawnTask(message: string, options?: { expectsAction?: string }): Promise<TaskResult>;
    status?(taskId: string): Promise<{ status: string; returnContractStatus?: string }>;
  };
};

const FETCH_TIMEOUT_MS = 90_000;
const EACH_CONCURRENCY = 6;
const BACKGROUND_RUNNING_MAX_MS = 5 * 60_000;
/** How long after its running window a background task still counts as late rather than lost. */
const BACKGROUND_LATE_MAX_MS = 60 * 60_000;
const KEPT_DATA = "The data shown is from the last successful refresh.";
/** The code a shared copy's runtime refuses `ctx.tool` and `ctx.agent` with (worker-runtime.ts). */
const SHARED_COPY_REFUSAL = "shared_artifact_vm_capability_unavailable";

/** Fetches and saves `key`; on failure saves nothing, records it, and throws a sentence for the page. */
export async function refreshData<T>(ctx: PortableCtx, key: string, options: RefreshDataOptions<T>): Promise<RefreshStatus> {
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  const before = await readStatus(ctx, key);
  const kept = before?.as_of ? ` ${KEPT_DATA}` : "";
  await markRunning(ctx, key, timeoutMs, null);
  let data: T;
  try {
    data = await withTimeout(options.fetch, timeoutMs);
  } catch (error) {
    if (isSharedCopyRefusal(error)) throw await restoreStatus(ctx, key, before, error);
    throw await recordFailure(ctx, key, `${couldNotRefresh(options.label)}: ${failureReason(error)}.${kept}`, error);
  }
  if ((options.isEmpty ?? isEmptyData)(data)) {
    throw await recordFailure(ctx, key, `${couldNotRefresh(options.label)}: the source returned no data.${kept}`);
  }
  try {
    await options.save(data);
  } catch (error) {
    throw await recordFailure(ctx, key, `${couldNotRefresh(options.label)}: saving the new data failed.`, error);
  }
  return recordSuccess(ctx, key);
}

/** Like {@link refreshData} per item: items that fail keep their stored data, and the rest save. */
export async function refreshEach<I, T>(
  ctx: PortableCtx,
  key: string,
  options: RefreshEachOptions<I, T>,
): Promise<RefreshStatus> {
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  const isEmpty = options.isEmpty ?? isEmptyData;
  const before = await readStatus(ctx, key);
  const itemsBefore = await readItemStatuses(ctx, key);
  const deadline = Date.now() + timeoutMs;
  if (!options.onlyItems) await markRunning(ctx, key, timeoutMs, null);
  const keyOf = (options as { itemKey?: (item: I) => string }).itemKey ?? ((item: I) => String(item));
  let firstError: unknown;
  let refusal: unknown;
  const results = await mapLimited(options.items, EACH_CONCURRENCY, async (item) => {
    const reason = await (async (): Promise<string | null | typeof SKIPPED> => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return failureReason(new RefreshTimeout());
      try {
        const data = await withTimeout((signal) => options.fetch(item, signal), remaining);
        if (isEmpty(data)) return "the source returned no data";
        try {
          await options.save(item, data);
        } catch (error) {
          firstError ??= error;
          return "saving the new data failed";
        }
        return null;
      } catch (error) {
        if (isSharedCopyRefusal(error)) {
          refusal ??= error;
          return SKIPPED;
        }
        firstError ??= error;
        return failureReason(error);
      }
    })();
    if (reason === SKIPPED) return { item, reason: null };
    await writeItemStatus(ctx, key, keyOf(item), reason === null ? null : `Couldn't refresh: ${reason}.`);
    return { item, reason };
  });
  if (refusal !== undefined) throw options.onlyItems ? refusal : await restoreStatus(ctx, key, before, refusal);
  const failed = results.filter((result): result is { item: I; reason: string } => result.reason !== null);
  if (failed.length === 0) return options.onlyItems ? refreshStatus(ctx, key) : recordSuccess(ctx, key);
  const reason = failed.every((result) => result.reason === failed[0]?.reason) ? failed[0]?.reason : "some sources failed";
  const kept = failed.some((result) => itemsBefore[keyOf(result.item)]?.asOf)
    ? " The data shown for them is from the last successful refresh."
    : "";
  const message = `Couldn't refresh ${failed.length} of ${options.items.length} ${options.label ?? "items"}: ${reason}.${kept}`;
  if (options.onlyItems) throw new Error(message, { cause: firstError });
  throw await recordFailure(ctx, key, message, firstError);
}

/** Starts a background task for `key` and shows the refresh as running until its result arrives. */
export async function startBackgroundRefresh(
  ctx: BackgroundCtx,
  key: string,
  options: BackgroundRefreshOptions,
): Promise<RefreshStatus> {
  const before = await readStatus(ctx, key);
  const kept = before?.as_of ? ` ${KEPT_DATA}` : "";
  await markRunning(ctx, key, Math.min(options.timeoutMs ?? BACKGROUND_RUNNING_MAX_MS, BACKGROUND_RUNNING_MAX_MS), PENDING_TASK);
  let result: TaskResult;
  let cause: unknown;
  try {
    result = await ctx.agent.spawnTask(options.message, { expectsAction: options.expectsAction });
  } catch (error) {
    if (isSharedCopyRefusal(error)) throw await restoreStatus(ctx, key, before, error);
    cause = error;
    result = { ok: false, error: "" };
  }
  if (!result.ok) {
    cause ??= new Error(result.error);
    throw await recordFailure(ctx, key, `${couldNotRefresh(options.label)}: the background task could not start.${kept}`, cause);
  }
  const task = await ctx.agent.status?.(result.taskId).catch(() => undefined);
  if (task !== undefined && task.status !== "queued" && task.status !== "running") {
    // A reused task can deliver its result before this point; settle only a refresh still pending.
    const error =
      task.status === "completed" && task.returnContractStatus !== "unsatisfied"
        ? (before?.error ?? null)
        : `${couldNotRefresh(options.label)}: the background task ended without a result.${kept}`;
    await settlePendingTask(ctx, key, error);
  }
  return refreshStatus(ctx, key);
}

/** Saves a background task's results; empty results are recorded as a failure and not saved. */
export async function finishBackgroundRefresh<T>(
  ctx: PortableCtx,
  key: string,
  options: FinishBackgroundRefreshOptions<T>,
): Promise<RefreshStatus> {
  const before = await readStatus(ctx, key);
  if ((options.isEmpty ?? isEmptyData)(options.data)) {
    await recordFailure(ctx, key, `${couldNotRefresh(options.label)}: the background task found no data.${before?.as_of ? ` ${KEPT_DATA}` : ""}`);
    return refreshStatus(ctx, key);
  }
  try {
    await options.save(options.data);
  } catch {
    await recordFailure(ctx, key, `${couldNotRefresh(options.label)}: saving the new data failed.`);
    return refreshStatus(ctx, key);
  }
  // No page's mutation waits on this action, so tell open pages; only after a success, which
  // moves `asOf`, so a page that refreshes stale data on read doesn't start another task.
  invalidateOpenPages(ctx);
  return recordSuccess(ctx, key);
}

/** The response schema for {@link refreshStatus}'s result: `status: refreshStatusSchema`. */
export const refreshStatusSchema = z.object({
  key: z.string(),
  asOf: z.string().nullable(),
  attemptedAt: z.string().nullable(),
  running: z.boolean(),
  late: z.boolean(),
  runningUntil: z.string().nullable(),
  error: z.string().nullable(),
  items: z.record(z.string(), z.object({ asOf: z.string().nullable(), error: z.string().nullable() })),
}) satisfies z.ZodType<RefreshStatus>;

/** Return this from the action that reads the refreshed data. */
export async function refreshStatus(ctx: PortableCtx, key: string): Promise<RefreshStatus> {
  const row = await readStatus(ctx, key);
  const items = await readItemStatuses(ctx, key);
  if (row === null) return { key, asOf: null, attemptedAt: null, running: false, late: false, runningUntil: null, error: null, items };
  const until = row.running_until === null ? null : Date.parse(row.running_until);
  const now = Date.now();
  const running = until !== null && until > now;
  let error = row.error;
  const late = !running && until !== null && error === null && row.task_id !== null && now - until < BACKGROUND_LATE_MAX_MS;
  if (!running && until !== null && error === null) {
    const kept = row.as_of ? ` ${KEPT_DATA}` : "";
    error = late ? `The refresh is taking longer than usual.${kept}` : `The last refresh didn't finish.${kept}`;
  }
  return { key, asOf: row.as_of, attemptedAt: row.attempted_at, running, late, runningUntil: running ? row.running_until : null, error, items };
}

function isEmptyData(data: unknown): boolean {
  if (data === null || data === undefined) return true;
  if (Array.isArray(data)) return data.length === 0;
  if (typeof data !== "object" || Object.getPrototypeOf(data) !== Object.prototype) return false;
  const values = Object.values(data);
  if (!values.some((value) => value !== null && typeof value === "object")) return values.length === 0;
  return values.every((value) => value === 0 || value === "" || value === false || isEmptyData(value));
}

const SKIPPED = Symbol("skipped");
const PENDING_TASK = "pending";

function couldNotRefresh(label: string | undefined): string {
  return label ? `Couldn't refresh ${label}` : "Couldn't refresh";
}

function isSharedCopyRefusal(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === SHARED_COPY_REFUSAL;
}

function invalidateOpenPages(ctx: PortableCtx): void {
  (ctx as { invalidateQueries?: () => void }).invalidateQueries?.();
}

async function mapLimited<I, R>(items: readonly I[], limit: number, fn: (item: I) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index] as I);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

class RefreshTimeout extends Error {}

async function withTimeout<T>(fetch: (signal: AbortSignal) => Promise<T>, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new RefreshTimeout());
    }, timeoutMs);
  });
  try {
    return await Promise.race([fetch(controller.signal), timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

function failureReason(error: unknown): string {
  return error instanceof RefreshTimeout ? "the source took too long to respond" : "the data couldn't be fetched";
}

interface StatusRow {
  as_of: string | null;
  attempted_at: string | null;
  running_until: string | null;
  error: string | null;
  task_id: string | null;
}

function markRunning(ctx: PortableCtx, key: string, forMs: number, taskId: string | null): Promise<void> {
  const now = Date.now();
  return writeStatus(ctx, key, {
    attemptedAt: new Date(now).toISOString(),
    runningUntil: new Date(now + forMs).toISOString(),
    error: null,
    taskId,
  });
}

async function recordFailure(ctx: PortableCtx, key: string, message: string, cause?: unknown): Promise<Error> {
  await writeStatus(ctx, key, { runningUntil: null, error: message, taskId: null });
  return new Error(message, { cause });
}

async function recordSuccess(ctx: PortableCtx, key: string): Promise<RefreshStatus> {
  await writeStatus(ctx, key, { asOf: new Date().toISOString(), runningUntil: null, error: null, taskId: null });
  return refreshStatus(ctx, key);
}

async function writeStatus(
  ctx: PortableCtx,
  key: string,
  update: { asOf?: string; attemptedAt?: string; runningUntil: string | null; error: string | null; taskId: string | null },
): Promise<void> {
  try {
    const db = ctx.db();
    await db.run(sql`CREATE TABLE IF NOT EXISTS hatch_refresh_status (
      key TEXT PRIMARY KEY NOT NULL, as_of TEXT, attempted_at TEXT, running_until TEXT, error TEXT, task_id TEXT)`);
    await db.run(sql`INSERT INTO hatch_refresh_status (key, as_of, attempted_at, running_until, error, task_id)
      VALUES (${key}, ${update.asOf ?? null}, ${update.attemptedAt ?? null}, ${update.runningUntil}, ${update.error}, ${update.taskId})
      ON CONFLICT(key) DO UPDATE SET
        as_of = COALESCE(excluded.as_of, hatch_refresh_status.as_of),
        attempted_at = COALESCE(excluded.attempted_at, hatch_refresh_status.attempted_at),
        running_until = excluded.running_until,
        error = excluded.error,
        task_id = excluded.task_id`);
  } catch {}
}

async function writeItemStatus(ctx: PortableCtx, key: string, item: string, error: string | null): Promise<void> {
  try {
    const db = ctx.db();
    await db.run(sql`CREATE TABLE IF NOT EXISTS hatch_refresh_items (
      key TEXT NOT NULL, item TEXT NOT NULL, as_of TEXT, error TEXT, PRIMARY KEY (key, item))`);
    await db.run(sql`INSERT INTO hatch_refresh_items (key, item, as_of, error)
      VALUES (${key}, ${item}, ${error === null ? new Date().toISOString() : null}, ${error})
      ON CONFLICT(key, item) DO UPDATE SET
        as_of = COALESCE(excluded.as_of, hatch_refresh_items.as_of),
        error = excluded.error`);
  } catch {}
}

/** Puts the status row back as it was (a shared copy's refusal is not a failed refresh) and returns `error`. */
async function restoreStatus(ctx: PortableCtx, key: string, before: StatusRow | null, error: unknown): Promise<unknown> {
  try {
    const db = ctx.db();
    if (before === null) {
      await db.run(sql`DELETE FROM hatch_refresh_status WHERE key = ${key}`);
    } else {
      await db.run(sql`UPDATE hatch_refresh_status SET as_of = ${before.as_of}, attempted_at = ${before.attempted_at},
        running_until = ${before.running_until}, error = ${before.error}, task_id = ${before.task_id} WHERE key = ${key}`);
    }
  } catch {}
  return error;
}

async function settlePendingTask(ctx: PortableCtx, key: string, error: string | null): Promise<void> {
  try {
    await ctx.db().run(sql`UPDATE hatch_refresh_status SET running_until = NULL, error = ${error}, task_id = NULL
      WHERE key = ${key} AND task_id = ${PENDING_TASK}`);
  } catch {}
}

async function readItemStatuses(ctx: PortableCtx, key: string): Promise<Record<string, ItemStatus>> {
  try {
    const rows = await ctx.db().all<{ item: string; as_of: string | null; error: string | null }>(
      sql`SELECT item, as_of, error FROM hatch_refresh_items WHERE key = ${key}`,
    );
    return Object.fromEntries(rows.map((row) => [row.item, { asOf: row.as_of, error: row.error }]));
  } catch {
    return {};
  }
}

async function readStatus(ctx: PortableCtx, key: string): Promise<StatusRow | null> {
  try {
    const rows = await ctx.db().all<StatusRow>(
      sql`SELECT as_of, attempted_at, running_until, error, task_id FROM hatch_refresh_status WHERE key = ${key}`,
    );
    return rows[0] ?? null;
  } catch {
    return null;
  }
}
