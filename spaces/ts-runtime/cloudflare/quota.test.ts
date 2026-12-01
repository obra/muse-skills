import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { createWorker } from "./src/worker-runtime";
import { COUNT_PAGES_PER_REQUEST, createBlobUsage } from "./src/quota";
import { defineAction, z } from "./src/sdk";

const databases: Database[] = [];
afterEach(() => { for (const db of databases.splice(0)) db.close(); });

type Stored = { key: string; size: number; etag: string; uploaded: Date; bytes: Uint8Array };

function memoryBucket() {
  const objects = new Map<string, Stored>();
  const meta = (object: Stored) => ({ ...object, writeHttpMetadata() {} });
  return {
    objects,
    async put(key: string, value: Uint8Array | string) {
      const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
      const object = { key, size: bytes.byteLength, etag: crypto.randomUUID(), uploaded: new Date(), bytes };
      objects.set(key, object);
      return meta(object);
    },
    async get(key: string) { const o = objects.get(key); return o ? { ...meta(o), body: new Response(o.bytes).body } : null; },
    async head(key: string) { const o = objects.get(key); return o ? meta(o) : null; },
    async delete(key: string) { objects.delete(key); },
    async list({ prefix = "", cursor }: { prefix?: string; cursor?: string } = {}) {
      // Two objects per page, so initial counting must follow cursors.
      const keys = [...objects.keys()].filter(key => key.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      const page = keys.slice(start, start + 2);
      const next = start + 2 < keys.length ? String(start + 2) : undefined;
      return { objects: page.map(key => meta(objects.get(key)!)), truncated: next !== undefined, cursor: next };
    },
  };
}

function fixture(env: Record<string, string> = {}) {
  const sqlite = new Database(":memory:");
  databases.push(sqlite);
  sqlite.exec(`CREATE TABLE __hatch_shared_state (id INTEGER PRIMARY KEY, version INTEGER, accepting INTEGER);
    INSERT INTO __hatch_shared_state VALUES (1, 1, 1);
    CREATE TABLE __hatch_shared_invocations (id TEXT PRIMARY KEY, kind TEXT, started_at_ms INTEGER);
    CREATE TABLE entries (value TEXT);`);
  const size = { bytes: 4096 };
  type Statement = ReturnType<typeof statement>;
  function statement(sql: string) {
    let values: (string | number | null)[] = [];
    return {
      bind(...args: unknown[]) { values = args as typeof values; return this; },
      async run() { return { success: true, meta: { size_after: size.bytes, ...sqlite.prepare(sql).run(...values) } }; },
      async first<T>() { return sqlite.prepare(sql).get(...values) as T | null; },
      async all<T>() { return { success: true, results: sqlite.prepare(sql).all(...values) as T[], meta: { size_after: size.bytes } }; },
      async raw() { return sqlite.prepare(sql).values(...values); },
    };
  }
  const db = {
    prepare: statement,
    async batch(statements: Statement[]) {
      sqlite.exec("BEGIN");
      try { const results = await Promise.all(statements.map(s => s.all())); sqlite.exec("COMMIT"); return results; }
      catch (error) { sqlite.exec("ROLLBACK"); throw error; }
    },
  };
  const bucket = memoryBucket();
  const pending: Promise<unknown>[] = [];
  const hatch = { async checkUpload() { return { verdict: "allow", checkId: "check-1", receipt: null }; } };
  return {
    sqlite, size, bucket, pending,
    env: { DB: db, BUCKET: bucket, SPACE_SHORTCODE: "demo-123", ASSETS: { async fetch() { return new Response("app"); } }, ...env },
    execution: { waitUntil(promise: Promise<unknown>) { pending.push(promise); }, props: { HATCH: hatch } },
  };
}

function call(action: string, args: unknown, isOwner = false) {
  return new Request("https://demo-123.example/actions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-cloudflare-spaces-viewer-authenticated": "1",
      "x-cloudflare-spaces-share-id": "share-1",
      "x-cloudflare-spaces-space-slug": "demo",
      "x-cloudflare-spaces-space-id": "123",
      "x-cloudflare-spaces-is-owner": String(isOwner),
      "x-cloudflare-spaces-token-exp": "2000000000",
      "x-cloudflare-spaces-token-jti": "test-jti",
    },
    body: JSON.stringify({ action, args }),
  });
}

const actions = {
  add: defineAction({ request: z.object({ value: z.string() }), response: z.boolean(), async handler(ctx, { value }) {
    await ctx.db().run(`INSERT INTO entries VALUES ('${value.replace(/'/g, "")}')`);
    return true;
  } }),
  clear: defineAction({ request: z.object({}), response: z.boolean(), async handler(ctx) {
    await ctx.db().run("DELETE FROM entries");
    return true;
  } }),
  count: defineAction({ request: z.object({}), response: z.number(), async handler(ctx) {
    const rows = await ctx.db().all<{ n: number }>("SELECT count(*) AS n FROM entries");
    return rows[0]!.n;
  } }),
  putBlob: defineAction({ request: z.object({ key: z.string(), size: z.number() }), response: z.boolean(),
    async handler(ctx, { key, size }) { await ctx.blobs.put(key, "x".repeat(size)); return true; } }),
  deleteBlob: defineAction({ request: z.object({ key: z.string() }), response: z.boolean(),
    async handler(ctx, { key }) { await ctx.blobs.delete(key); return true; } }),
};

const entries = (f: ReturnType<typeof fixture>) =>
  (f.sqlite.query("SELECT count(*) AS n FROM entries").get() as { n: number }).n;

test("a share over its database quota stays readable while only its owner can write", async () => {
  const f = fixture({ SPACE_D1_QUOTA_BYTES: "10000" });
  const worker = createWorker(actions, "demo");
  const send = async (request: Request) => {
    const response = await worker.fetch(request, f.env as never, f.execution as never);
    return { status: response.status, body: await response.json() };
  };
  expect((await send(call("add", { value: "under" }))).status).toBe(200);

  f.size.bytes = 10000;
  const refused = await send(call("add", { value: "over" }));
  expect(refused.status).toBe(403);
  expect(refused.body).toEqual({ error: "This app is out of storage space. Its owner can free some up.",
    code: "storage_quota_exceeded" });
  expect(entries(f)).toBe(1);
  expect(await send(call("count", {}))).toEqual({ status: 200, body: { data: 1, version: 1 } });
  // A blob put records its size in D1, so it stops at the database quota too.
  expect((await send(call("putBlob", { key: "k", size: 1 }))).body.code).toBe("storage_quota_exceeded");
  expect((await send(call("putBlob", { key: "k", size: 1 }, true))).status).toBe(200);
  // Deleting is a write too: only the owner can free space.
  expect((await send(call("clear", {}))).status).toBe(403);
  expect((await send(call("add", { value: "owner" }, true))).status).toBe(200);
  expect((await send(call("clear", {}, true))).status).toBe(200);
  expect(entries(f)).toBe(0);
  expect(f.sqlite.query("SELECT count(*) AS n FROM __hatch_shared_invocations").get()).toEqual({ n: 0 });

  f.size.bytes = 9999;
  expect((await send(call("add", { value: "again" }))).status).toBe(200);
});

test("blob writes stop at the quota and deleting, even repeatedly or concurrently, frees each blob once", async () => {
  const f = fixture({ SPACE_R2_QUOTA_BYTES: "100" });
  // Seeded at publication, before the worker ever counted.
  f.bucket.objects.set("blobs/public/seed-a", { key: "blobs/public/seed-a", size: 20, etag: "a", uploaded: new Date(), bytes: new Uint8Array(20) });
  f.bucket.objects.set("blobs/private/seed-b", { key: "blobs/private/seed-b", size: 20, etag: "b", uploaded: new Date(), bytes: new Uint8Array(20) });
  f.bucket.objects.set("blobs/private/seed-c", { key: "blobs/private/seed-c", size: 10, etag: "c", uploaded: new Date(), bytes: new Uint8Array(10) });
  const worker = createWorker(actions, "demo");
  const send = async (action: string, args: unknown) => {
    const response = await worker.fetch(call(action, args), f.env as never, f.execution as never);
    return { status: response.status, body: await response.json() as { code?: string } };
  };
  const stored = () => [...f.bucket.objects.values()].filter(o => o.key.startsWith("blobs/"))
    .reduce((sum, o) => sum + o.size, 0);

  expect((await send("putBlob", { key: "a", size: 40 })).status).toBe(200);
  const full = await send("putBlob", { key: "b", size: 11 });
  expect(full.status).toBe(403);
  expect(full.body.code).toBe("storage_quota_exceeded");
  expect(f.bucket.objects.has("blobs/private/b")).toBe(false);
  expect(stored()).toBe(90);
  // Replacing a blob counts only its new size.
  expect((await send("putBlob", { key: "a", size: 50 })).status).toBe(200);
  expect((await send("putBlob", { key: "a", size: 51 })).status).toBe(403);

  // A blob deleted many times at once is released once, so the freed space
  // never exceeds what it held.
  const deletes = await Promise.all(Array.from({ length: 5 }, () => send("deleteBlob", { key: "a" })));
  expect(deletes.every(d => d.status === 200)).toBe(true);
  expect((await send("putBlob", { key: "c", size: 50 })).status).toBe(200);
  expect((await send("putBlob", { key: "d", size: 1 })).status).toBe(403);
  expect(stored()).toBe(100);
});

test("concurrent blob writes cannot together exceed the quota", async () => {
  const f = fixture({ SPACE_R2_QUOTA_BYTES: "100" });
  const worker = createWorker(actions, "demo");
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) =>
    worker.fetch(call("putBlob", { key: `k${i}`, size: 30 }), f.env as never, f.execution as never)));
  expect(results.filter(r => r.status === 200).length).toBe(3);
  expect(results.filter(r => r.status === 403).length).toBe(7);
  expect([...f.bucket.objects.values()].reduce((sum, o) => sum + o.size, 0)).toBe(90);
});

test("a failed blob write leaves the count matching what is stored", async () => {
  const f = fixture({ SPACE_R2_QUOTA_BYTES: "100" });
  const worker = createWorker(actions, "demo");
  const put = f.bucket.put;
  f.bucket.put = async () => { throw new Error("R2 unavailable"); };
  expect((await worker.fetch(call("putBlob", { key: "lost", size: 90 }), f.env as never, f.execution as never)).status).toBe(409);
  f.bucket.put = put;
  expect((await worker.fetch(call("putBlob", { key: "kept", size: 100 }), f.env as never, f.execution as never)).status).toBe(200);
});

test("a put that lands while a delete of the same key runs keeps its charge", async () => {
  const f = fixture();
  const usage = createBlobUsage(f.env.DB, f.bucket, 100);
  await f.bucket.put("blobs/private/a", new Uint8Array(10));
  expect(await usage.reserve("a", 10)).toBe(true);
  // The delete has removed the object from R2 but not yet its row when a
  // new put of the same key reserves, writes and records its size.
  await f.bucket.delete("blobs/private/a");
  expect(await usage.reserve("a", 20)).toBe(true);
  await f.bucket.put("blobs/private/a", new Uint8Array(20));
  await usage.stored("a", 20);
  await usage.deleted("a");
  expect(f.sqlite.query("SELECT bytes FROM __hatch_blob_sizes WHERE key = 'a'").get()).toEqual({ bytes: 20 });
  expect(await usage.reserve("b", 81)).toBe(false);
});

test("overlapping public and private puts of one key count both copies R2 keeps", async () => {
  const f = fixture();
  const usage = createBlobUsage(f.env.DB, f.bucket, 25);
  // Each put deleted the other visibility before either wrote, so both copies remain.
  expect(await usage.reserve("a", 10)).toBe(true);
  expect(await usage.reserve("a", 10)).toBe(true);
  await f.bucket.put("blobs/public/a", new Uint8Array(10));
  await f.bucket.put("blobs/private/a", new Uint8Array(10));
  await usage.stored("a", 10);
  // A settlement that read R2 before the second copy landed cannot lower the count.
  await f.bucket.delete("blobs/private/a");
  await usage.stored("a", 10);
  await f.bucket.put("blobs/private/a", new Uint8Array(10));
  expect(f.sqlite.query("SELECT bytes FROM __hatch_blob_sizes WHERE key = 'a'").get()).toEqual({ bytes: 20 });
  expect(await usage.reserve("b", 6)).toBe(false);
  expect(await usage.reserve("b", 5)).toBe(true);
});

test("existing blobs are counted a few list pages per upload, never all in one request", async () => {
  const f = fixture();
  // The memory bucket lists two objects per page.
  const seeded = COUNT_PAGES_PER_REQUEST * 2 * 3;
  for (let i = 0; i < seeded; i++) await f.bucket.put(`blobs/private/seed-${String(i).padStart(3, "0")}`, new Uint8Array(1));
  const lists = { calls: 0 };
  const list = f.bucket.list.bind(f.bucket);
  f.bucket.list = async options => { lists.calls++; return list(options); };
  const usage = createBlobUsage(f.env.DB, f.bucket, seeded + 1);
  const counted = () => (f.sqlite.query("SELECT count(*) AS n FROM __hatch_blob_sizes WHERE key LIKE 'seed-%'").get() as { n: number }).n;
  expect(await usage.reserve("a", 1)).toBe(true);
  expect(lists.calls).toBe(COUNT_PAGES_PER_REQUEST);
  // The first page is the empty public prefix.
  expect(counted()).toBe((COUNT_PAGES_PER_REQUEST - 1) * 2);
  // Uploads keep succeeding while the count catches up, and the quota applies once it has.
  for (let i = 0; i < 3 && counted() < seeded; i++) await usage.reserve("a", 1);
  expect(counted()).toBe(seeded);
  expect(await usage.reserve("b", 1)).toBe(false);
  const settled = lists.calls;
  await usage.reserve("a", 1);
  expect(lists.calls).toBe(settled);
});
