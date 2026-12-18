import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { provisionTinkerDatabase, TinkerDatabase } from "./src/tinker-database";
import { createWorker } from "./src/worker-runtime";
import { defineAction, z } from "./src/sdk";

type Value = { type: string; value?: string | number; base64?: string };
type Statement = { sql: string; args: Value[] };
type Condition = { type: "ok"; step: number } | { type: "not"; cond: Condition };

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function decode(value: Value): unknown {
  if (value.type === "null") return null;
  if (value.type === "integer") return Number(value.value);
  return value.value;
}

function encode(value: unknown): Value {
  if (value === null) return { type: "null" };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { type: "integer", value: String(value) } : { type: "float", value };
  }
  return { type: "text", value: String(value) };
}

/** A Hrana v3 pipeline endpoint over an in-memory SQLite database. */
function serveHrana() {
  const sqlite = new Database(":memory:");
  const execute = ({ sql, args }: Statement) => {
    const query = sqlite.query(sql);
    const rows = (query.values(...args.map(decode) as never[]) ?? []) as unknown[][];
    const changes = (sqlite.query("SELECT changes() AS n").get() as { n: number }).n;
    return {
      cols: query.columnNames.map(name => ({ name })),
      rows: rows.map(row => row.map(encode)),
      affected_row_count: changes,
      last_insert_rowid: null,
    };
  };
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    const { requests } = JSON.parse(String(init.body));
    const results = requests.filter((request: { type: string }) => request.type !== "close").map(
      (request: { type: string; stmt?: Statement; batch?: { steps: { stmt: Statement; condition?: Condition }[] } }) => {
        if (request.type === "execute") {
          try {
            return { type: "ok", response: { result: execute(request.stmt!) } };
          } catch (error) {
            return { type: "error", error: { message: String(error) } };
          }
        }
        const stepResults: unknown[] = [];
        const stepErrors: unknown[] = [];
        const holds = (condition: Condition): boolean => condition.type === "ok"
          ? stepResults[condition.step] !== null
          : !holds(condition.cond);
        for (const step of request.batch!.steps) {
          if (step.condition && !holds(step.condition)) {
            stepResults.push(null);
            stepErrors.push(null);
            continue;
          }
          try {
            stepResults.push(execute(step.stmt));
            stepErrors.push(null);
          } catch (error) {
            stepResults.push(null);
            stepErrors.push({ message: String(error) });
          }
        }
        return { type: "ok", response: { result: { step_results: stepResults, step_errors: stepErrors } } };
      },
    );
    return Response.json({ results });
  }) as typeof fetch;
  return sqlite;
}

test("provisioning creates protocol 1 shared state and applies each migration once", async () => {
  const sqlite = serveHrana();
  const database = new TinkerDatabase("libsql://space.example.test", "token");
  const migrations = [{
    name: "0000_init.sql",
    sql: "CREATE TABLE todos (id INTEGER PRIMARY KEY, title TEXT);\n--> statement-breakpoint\nCREATE INDEX todos_title ON todos (title);",
  }];

  await provisionTinkerDatabase(database, migrations);
  await provisionTinkerDatabase(database, migrations);

  expect(sqlite.query("SELECT id, version, accepting FROM __hatch_shared_state").all())
    .toEqual([{ id: 1, version: 1, accepting: 1 }]);
  expect(sqlite.query("SELECT name FROM __hatch_tinker_migrations").all())
    .toEqual([{ name: "0000_init.sql" }]);
  expect(sqlite.query("SELECT name FROM sqlite_master WHERE name = 'todos_title'").all()).toHaveLength(1);
});

test("statements answer like D1, and a failed batch commits nothing", async () => {
  const sqlite = serveHrana();
  sqlite.exec("CREATE TABLE todos (id INTEGER PRIMARY KEY, title TEXT NOT NULL)");
  const database = new TinkerDatabase("libsql://space.example.test", "token");

  const inserted = await database.prepare("INSERT INTO todos (title) VALUES (?)").bind("first").run();
  expect(inserted.meta.changes).toBe(1);
  expect(inserted.meta.size_after).toBeGreaterThan(0);
  expect(await database.prepare("SELECT id, title FROM todos").all())
    .toMatchObject({ results: [{ id: 1, title: "first" }], success: true });
  expect(await database.prepare("SELECT id, title FROM todos").raw()).toEqual([[1, "first"]]);
  expect(await database.prepare("SELECT title FROM todos WHERE id = ?").bind(1).first("title")).toBe("first");
  expect(await database.prepare("SELECT title FROM todos WHERE id = ?").bind(2).first()).toBeNull();

  await expect(database.batch([
    database.prepare("INSERT INTO todos (title) VALUES (?)").bind("second"),
    database.prepare("INSERT INTO todos (title) VALUES (?)").bind(null),
  ])).rejects.toThrow();
  expect(sqlite.query("SELECT title FROM todos").all()).toEqual([{ title: "first" }]);
});

test("on Tinker, a shadow over its database quota refuses a guest's writes and keeps its owner's cleanup", async () => {
  const sqlite = serveHrana();
  const worker = createWorker({
    add: defineAction({ request: z.object({}), response: z.boolean(), async handler(ctx) {
      await ctx.db().run("INSERT INTO entries VALUES ('guest')");
      return true;
    } }),
    clear: defineAction({ request: z.object({}), response: z.boolean(), async handler(ctx) {
      await ctx.db().run("DELETE FROM entries");
      return true;
    } }),
  }, "demo", {}, [{ name: "0000_init.sql", sql: "CREATE TABLE entries (value TEXT);" }]);
  const env = {
    TURSO_DB_URL: "libsql://space.example.test",
    TURSO_AUTH_TOKEN: "token",
    SPACE_SHORTCODE: "demo-123",
    SPACE_NEEDS_NO_AUTH: "true",
    SPACE_D1_QUOTA_BYTES: "1",
    ASSETS: { async fetch() { return new Response("app"); } },
  };
  const send = async (action: string, viewer: Record<string, string> = {}) => {
    const response = await worker.fetch(new Request("https://musewa-123.h.metaaiusercontent.com/actions", {
      method: "POST",
      headers: { "content-type": "application/json", ...viewer },
      body: JSON.stringify({ action, args: {} }),
    }), env as never, { waitUntil() {} });
    return { status: response.status, body: await response.json() as { code?: string } };
  };
  const signedIn = (isOwner: boolean) => ({
    "x-cloudflare-spaces-viewer-authenticated": "1",
    "x-cloudflare-spaces-share-id": "share-1",
    "x-cloudflare-spaces-space-slug": "demo",
    "x-cloudflare-spaces-space-id": "123",
    "x-cloudflare-spaces-is-owner": String(isOwner),
    "x-cloudflare-spaces-token-exp": "2000000000",
    "x-cloudflare-spaces-token-jti": "test-jti",
  });

  const guest = await send("add");
  expect(guest.status).toBe(403);
  expect(guest.body.code).toBe("storage_quota_exceeded");
  expect((await send("add", { "x-cloudflare-spaces-is-owner": "true" })).body.code).toBe("storage_quota_exceeded");
  expect((await send("add", signedIn(false))).body.code).toBe("storage_quota_exceeded");
  sqlite.exec("INSERT INTO entries VALUES ('kept')");
  expect((await send("clear", signedIn(true))).status).toBe(200);
  expect(sqlite.query("SELECT count(*) AS n FROM entries").get()).toEqual({ n: 0 });
});
