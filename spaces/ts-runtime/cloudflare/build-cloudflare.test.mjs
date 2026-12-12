import { afterEach, test } from "bun:test";
import { Database } from "bun:sqlite";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildCloudflareArtifacts } from "./build-cloudflare.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tempRoot = path.join(__dirname, ".tmp-tests");
const activeDirs = [];

afterEach(async () => {
  for (const dir of activeDirs.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

async function makeSpace({
  actionsSource,
  schemaSource = defaultSchemaSource,
  iconSource,
  jpgIconSource,
  webpIconSource,
  indexHtml = "<div></div>",
  spaceJson,
}) {
  await fs.mkdir(tempRoot, { recursive: true });
  const root = await fs.mkdtemp(path.join(tempRoot, "space-"));
  activeDirs.push(root);
  await fs.mkdir(path.join(root, "server", "src"), { recursive: true });
  await fs.mkdir(path.join(root, "client", "dist", "assets"), { recursive: true });
  await fs.mkdir(path.join(root, "drizzle"), { recursive: true });
  await fs.writeFile(
    path.join(root, "package.json"),
    JSON.stringify(
      {
        name: "daily-journal",
        type: "module",
        hatch: {
          slug: "daily-journal",
          name: "Daily Journal",
        },
      },
      null,
      2,
    ),
  );
  await fs.writeFile(path.join(root, "server", "src", "schema.ts"), schemaSource);
  await fs.writeFile(path.join(root, "server", "src", "actions.ts"), actionsSource);
  if (spaceJson !== undefined) {
    await fs.writeFile(path.join(root, "space.json"), JSON.stringify(spaceJson));
  }
  await fs.writeFile(path.join(root, "client", "dist", "index.html"), indexHtml);
  await fs.writeFile(path.join(root, "client", "dist", "assets", "app.js"), "export {};");
  if (iconSource !== undefined) {
    await fs.writeFile(path.join(root, "icon.png"), iconSource);
  }
  if (jpgIconSource !== undefined) {
    await fs.writeFile(path.join(root, "icon.jpg"), jpgIconSource);
  }
  if (webpIconSource !== undefined) {
    await fs.writeFile(path.join(root, "icon.webp"), webpIconSource);
  }
  await fs.writeFile(
    path.join(root, "drizzle", "0001_create_entries.sql"),
    "CREATE TABLE entries (id text primary key, title text not null);",
  );
  return root;
}

const defaultSchemaSource = `
import { sqliteTable, text } from "drizzle-orm/sqlite-core";

export const entries = sqliteTable("entries", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
});
`;

test("built Cloudflare worker refuses VM-backed ctx capabilities without calling the VM", async () => {
  const spaceDir = await makeSpace({
    actionsSource: `
import {
  defineAction,
  definePrivilegedContracts,
  z,
  type ActionsModule,
} from "@hatch/space-sdk";

const privileged = definePrivilegedContracts({
  readCalendar: {
    request: z.object({}),
    response: z.object({ events: z.array(z.string()) }),
  },
});

export const Actions = {
  searchNews: defineAction({
    request: z.object({}),
    response: z.object({ engine: z.string() }),
    async handler(ctx) {
      const result = await ctx.tool.web_search("latest AI news", { language_code: "en" });
      return { engine: result.search_engines?.[0] ?? "" };
    },
  }),
  summarize: defineAction({
    request: z.object({}),
    response: z.object({ summary: z.string() }),
    async handler(ctx) {
      return await ctx.inference.complete("Summarize.", {
        schema: z.object({ summary: z.string() }),
      });
    },
  }),
  research: defineAction({
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const result = await ctx.agent.spawnTask("Research this.");
      return { ok: result.ok };
    },
  }),
  syncCalendar: defineAction({
    request: z.object({}),
    response: z.object({ count: z.number() }),
    privileged: [privileged.readCalendar],
    async handler(ctx) {
      const result = await ctx.executePrivileged(privileged.readCalendar, {});
      return { count: result.events.length };
    },
  }),
} satisfies ActionsModule;
`,
  });
  const { workerPath } = await buildCloudflareArtifacts({
    spaceDir,
    outDir: path.join(spaceDir, "cloudflare-dist"),
  });
  const workerModule = await import(
    `${pathToFileURL(workerPath).href}?vm-capabilities-test=${Date.now()}`
  );
  assert.equal(typeof workerModule.default?.fetch, "function");

  const outboundRequests = [];
  const sqlite = new Database(":memory:");
  sqlite.exec(`CREATE TABLE __hatch_shared_state (id INTEGER PRIMARY KEY, version INTEGER, accepting INTEGER);
    INSERT INTO __hatch_shared_state VALUES (1, 1, 1);
    CREATE TABLE __hatch_shared_invocations (id TEXT PRIMARY KEY, kind TEXT, started_at_ms INTEGER);`);
  const db = { prepare(sql) {
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async run() { return sqlite.prepare(sql).run(...values); },
      async first() { return sqlite.prepare(sql).get(...values); },
      async all() { return { success: true, results: sqlite.prepare(sql).all(...values), meta: {} }; },
    };
  } };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    outboundRequests.push(request.url);
    return new Response(null, { status: 500 });
  };

  try {
    const now = Date.now();
    for (const action of ["searchNews", "summarize", "research", "syncCalendar"]) {
      const response = await workerModule.default.fetch(
        new Request("https://space.example/actions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-cloudflare-spaces-viewer-authenticated": "1",
            "x-cloudflare-spaces-share-id": "share-1",
            "x-cloudflare-spaces-space-slug": "daily-journal",
            "x-cloudflare-spaces-space-id": "space-1",
            "x-cloudflare-spaces-viewer-fbid": "viewer-1",
            "x-cloudflare-spaces-owner-fbid": "viewer-1",
            "x-cloudflare-spaces-is-owner": "true",
            "x-cloudflare-spaces-token-exp": String(now + 60_000),
            "x-cloudflare-spaces-token-jti": "token-1",
          },
          body: JSON.stringify({
            action,
            actionCallId: "action-invocation-1",
            args: {},
          }),
        }),
        {
          SPACE_SHORTCODE: "daily-journal-space-1",
          DB: db,
          ASSETS: { fetch: async () => new Response(null, { status: 404 }) },
          BUCKET: {},
        },
        { waitUntil() {} },
      );
      assert.equal(response.status, 403, action);
      const body = await response.json();
      assert.match(body.error, /not available in shared web artifacts/, action);
      assert.equal(body.code, "shared_artifact_vm_capability_unavailable", action);
    }
  } finally {
    globalThis.fetch = originalFetch;
    sqlite.close();
  }

  assert.deepEqual(outboundRequests, []);
});

test("view-only recipients run actions read-only on the read-only action path", async () => {
  const spaceDir = await makeSpace({
    actionsSource: `
import { eq, sql } from "drizzle-orm";
import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { entries } from "./schema";

export const Actions = {
  listEntries: defineAction({
    request: z.object({}),
    response: z.object({ titles: z.array(z.string()) }),
    async handler(ctx) {
      const rows = await ctx.db().select().from(entries);
      return { titles: rows.map(row => row.title) };
    },
  }),
  findEntry: defineAction({
    request: z.object({ title: z.string() }),
    response: z.object({ found: z.boolean() }),
    async handler(ctx, args) {
      const rows = await ctx.db().select().from(entries).where(eq(entries.title, args.title));
      return { found: rows.length > 0 };
    },
  }),
  addEntry: defineAction({
    request: z.object({ title: z.string() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await ctx.db().insert(entries).values({ id: args.title, title: args.title });
      return { ok: true };
    },
  }),
  listEntriesAfterSchemaCheck: defineAction({
    request: z.object({}),
    response: z.object({ columns: z.array(z.string()), titles: z.array(z.string()) }),
    async handler(ctx) {
      // A builder seed helper's load-time check: read the schema, then the rows.
      const columns = await ctx.db().all<{ name: string }>(sql\`PRAGMA table_info(entries)\`);
      const rows = await ctx.db().select().from(entries);
      return { columns: columns.map(column => column.name), titles: rows.map(row => row.title) };
    },
  }),
  runSql: defineAction({
    request: z.object({ statement: z.string() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await ctx.db().run(sql.raw(args.statement));
      return { ok: true };
    },
  }),
  saveBlob: defineAction({
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      await ctx.blobs.put("note.txt", "hello");
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
`,
  });
  const { workerPath } = await buildCloudflareArtifacts({
    spaceDir,
    outDir: path.join(spaceDir, "cloudflare-dist"),
  });
  const workerModule = await import(
    `${pathToFileURL(workerPath).href}?read-only-test=${Date.now()}`
  );

  const sqlite = new Database(":memory:");
  sqlite.exec(`CREATE TABLE __hatch_shared_state (id INTEGER PRIMARY KEY, version INTEGER, accepting INTEGER);
    INSERT INTO __hatch_shared_state VALUES (1, 1, 1);
    CREATE TABLE __hatch_shared_invocations (id TEXT PRIMARY KEY, kind TEXT, started_at_ms INTEGER);
    CREATE TABLE entries (id text primary key, title text not null);
    INSERT INTO entries VALUES ('milk', 'milk');`);
  // Like D1, a statement needs exactly as many bindings as it has parameters.
  const statement = (sql, values) => {
    const prepared = sqlite.prepare(sql);
    if (prepared.paramsCount !== values.length) throw new Error("Wrong number of parameter bindings for SQL query.");
    return prepared;
  };
  const db = { prepare(sql) {
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async run() { return statement(sql, values).run(...values); },
      async first() { return statement(sql, values).get(...values); },
      async all() { return { success: true, results: statement(sql, values).all(...values), meta: {} }; },
      async raw() { return statement(sql, values).values(...values); },
    };
  } };
  const checks = [];
  const mutations = [];
  const env = {
    SPACE_SLUG: "daily-journal",
    SPACE_SHORTCODE: "daily-journal-space-1",
    DB: db,
    ASSETS: { fetch: async () => new Response(null, { status: 404 }) },
    BUCKET: {
      async put(...args) { mutations.push(["put", ...args]); },
      async delete(...args) { mutations.push(["delete", ...args]); },
      async head() { return null; },
      async list() { return { objects: [] }; },
    },
  };
  // The dispatcher's viewer headers for a recipient who is not the owner.
  const call = (pathname, action, args) => workerModule.default.fetch(
    new Request(`https://space.example${pathname}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-cloudflare-spaces-viewer-authenticated": "1",
        "x-cloudflare-spaces-share-id": "share-1",
        "x-cloudflare-spaces-space-slug": "daily-journal",
        "x-cloudflare-spaces-space-id": "space-1",
        "x-cloudflare-spaces-viewer-fbid": "viewer-2",
        "x-cloudflare-spaces-owner-fbid": "viewer-1",
        "x-cloudflare-spaces-is-owner": "false",
        "x-cloudflare-spaces-token-exp": String(Date.now() + 60_000),
        "x-cloudflare-spaces-token-jti": "token-2",
      },
      body: JSON.stringify({ action, args }),
    }),
    env,
    { waitUntil() {}, props: { HATCH: { async checkUpload(request) {
      checks.push(request);
      return { verdict: "allow", checkId: "checked", receipt: null };
    } } } },
  );
  const titles = () => sqlite.prepare("SELECT title FROM entries ORDER BY title").values().flat();

  try {
    const readOnlyPath = "/__hatch/read-only-actions";
    const listed = await call(readOnlyPath, "listEntries", {});
    assert.equal(listed.status, 200, await listed.clone().text());
    assert.deepEqual((await listed.json()).data, { titles: ["milk"] });
    const found = await call(readOnlyPath, "findEntry", { title: "milk" });
    assert.equal(found.status, 200, await found.clone().text());
    assert.deepEqual((await found.json()).data, { found: true });

    // Schema lookups are reads: seed helpers run them before loading rows.
    const checked = await call(readOnlyPath, "listEntriesAfterSchemaCheck", {});
    assert.equal(checked.status, 200, await checked.clone().text());
    assert.deepEqual((await checked.json()).data, { columns: ["id", "title"], titles: ["milk"] });
    for (const statement of ["PRAGMA main.index_list('entries')", "pragma table_list;"]) {
      const read = await call(readOnlyPath, "runSql", { statement });
      assert.equal(read.status, 200, `${statement}: ${await read.text()}`);
    }

    for (const [action, args] of [
      ["addEntry", { title: "eggs" }],
      ["runSql", { statement: "WITH doomed AS (SELECT 1) DELETE FROM entries" }],
      // SQLite reads the CTE name as one identifier and runs the DELETE.
      ["runSql", { statement: "WITH \u00e9SELECT AS (SELECT 1) DELETE FROM entries" }],
      ["runSql", { statement: "/* SELECT */ UPDATE entries SET title = 'select'" }],
      ["runSql", { statement: "PRAGMA user_version = 1" }],
      ["saveBlob", {}],
    ]) {
      const denied = await call(readOnlyPath, action, args);
      assert.equal(denied.status, 403, `${action} ${JSON.stringify(args)}: ${await denied.text()}`);
    }
    assert.deepEqual(titles(), ["milk"]);
    assert.equal(sqlite.prepare("PRAGMA user_version").get().user_version, 0);
    assert.deepEqual(checks, []);
    assert.deepEqual(mutations, []);

    // A use grant arrives on /actions, where the same write succeeds.
    const added = await call("/actions", "addEntry", { title: "eggs" });
    assert.equal(added.status, 200, await added.clone().text());
    assert.deepEqual(titles(), ["eggs", "milk"]);
    const saved = await call("/actions", "saveBlob", {});
    assert.equal(saved.status, 200, await saved.clone().text());
    assert.equal(checks.length, 1);
    assert.deepEqual(mutations.map(([method, key]) => [method, key]).sort(), [
      ["delete", "blobs/public/note.txt"], ["put", "blobs/private/note.txt"],
    ]);
  } finally {
    sqlite.close();
  }
});

test("a share that space.json marks read-only lets nobody write, whatever the manifest's size", async () => {
  const actionsSource = `
import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { entries } from "./schema";

export const Actions = {
  addEntry: defineAction({
    request: z.object({ title: z.string() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await ctx.db().insert(entries).values({ id: args.title, title: args.title });
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
`;
  const addEntry = async (spaceDir) => {
    const { workerPath } = await buildCloudflareArtifacts({
      spaceDir,
      outDir: path.join(spaceDir, "cloudflare-dist"),
    });
    const workerModule = await import(`${pathToFileURL(workerPath).href}?share-read-only-test=${Date.now()}`);
    const sqlite = new Database(":memory:");
    sqlite.exec(`CREATE TABLE __hatch_shared_state (id INTEGER PRIMARY KEY, version INTEGER, accepting INTEGER);
      INSERT INTO __hatch_shared_state VALUES (1, 1, 1);
      CREATE TABLE __hatch_shared_invocations (id TEXT PRIMARY KEY, kind TEXT, started_at_ms INTEGER);
      CREATE TABLE entries (id text primary key, title text not null);`);
    const db = { prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async run() { return sqlite.prepare(sql).run(...values); },
        async first() { return sqlite.prepare(sql).get(...values); },
        async all() { return { success: true, results: sqlite.prepare(sql).all(...values), meta: {} }; },
        async raw() { return sqlite.prepare(sql).values(...values); },
      };
    } };
    try {
      const response = await workerModule.default.fetch(
        new Request("https://space.example/actions", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-cloudflare-spaces-viewer-authenticated": "1",
            "x-cloudflare-spaces-share-id": "share-1",
            "x-cloudflare-spaces-space-slug": "daily-journal",
            "x-cloudflare-spaces-space-id": "space-1",
            "x-cloudflare-spaces-viewer-fbid": "viewer-1",
            "x-cloudflare-spaces-owner-fbid": "viewer-1",
            "x-cloudflare-spaces-is-owner": "true",
            "x-cloudflare-spaces-token-exp": String(Date.now() + 60_000),
            "x-cloudflare-spaces-token-jti": "token-1",
          },
          body: JSON.stringify({ action: "addEntry", args: { title: "eggs" } }),
        }),
        {
          SPACE_SLUG: "daily-journal",
          SPACE_SHORTCODE: "daily-journal-space-1",
          DB: db,
          ASSETS: { fetch: async () => new Response(null, { status: 404 }) },
          BUCKET: { async head() { return null; }, async list() { return { objects: [] }; } },
        },
        { waitUntil() {}, props: {} },
      );
      const titles = sqlite.prepare("SELECT title FROM entries").values().flat();
      return { status: response.status, titles };
    } finally {
      sqlite.close();
    }
  };
  const padding = "x".repeat(64 * 1024);

  const marked = await makeSpace({
    actionsSource,
    spaceJson: { runtime: "typescript", padding, shareReadOnly: true },
  });
  assert.deepEqual(await addEntry(marked), { status: 403, titles: [] });

  const unmarked = await makeSpace({ actionsSource, spaceJson: { runtime: "typescript", padding } });
  assert.deepEqual(await addEntry(unmarked), { status: 200, titles: ["eggs"] });

  const unreadable = await makeSpace({ actionsSource });
  await fs.writeFile(path.join(unreadable, "space.json"), '{"shareReadOnly": true');
  await assert.rejects(
    buildCloudflareArtifacts({ spaceDir: unreadable, outDir: path.join(unreadable, "cloudflare-dist") }),
    /read-only mark cannot be read/,
  );
});

test("preserves root PNG and WebP icons in Cloudflare assets and favicon links", async () => {
  for (const extension of ["png", "webp"]) {
    const iconBytes = Buffer.from(`original ${extension} icon`);
    const spaceDir = await makeSpace({
      iconSource: extension === "png" ? iconBytes : undefined,
      webpIconSource: extension === "webp" ? iconBytes : undefined,
      indexHtml: "<html><head><title>Daily Journal</title></head><body></body></html>",
      actionsSource: `
import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";

export const Actions = {
  ping: defineAction({
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler() {
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
`,
    });
    const { manifestPath } = await buildCloudflareArtifacts({
      spaceDir,
      outDir: path.join(spaceDir, "cloudflare-dist"),
    });

    const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    const iconFile = manifest.clientFiles.find((file) => file.path === `assets/icon.${extension}`);
    assert.equal(iconFile.contentType, `image/${extension}`);
    assert.deepEqual(Buffer.from(iconFile.contentBase64, "base64"), iconBytes);

    const indexFile = manifest.clientFiles.find((file) => file.path === "index.html");
    const indexHtml = Buffer.from(indexFile.contentBase64, "base64").toString("utf8");
    assert.ok(indexHtml.includes(`<link rel="icon" type="image/${extension}" href="./assets/icon.${extension}">`));
  }
});

test("rejects Node runtime imports during Worker typecheck", async () => {
  const spaceDir = await makeSpace({
    actionsSource: `
import { readFileSync } from "node:fs";
import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";

export const Actions = {
  readLocalFile: defineAction({
    request: z.object({ path: z.string() }),
    response: z.object({ contents: z.string() }),
    async handler(_ctx, args) {
      return { contents: readFileSync(args.path, "utf8") };
    },
  }),
} satisfies ActionsModule;
`,
  });

  await assert.rejects(
    () =>
      buildCloudflareArtifacts({
        spaceDir,
        outDir: path.join(spaceDir, "cloudflare-dist"),
      }),
    /Cannot find module 'node:fs'/,
  );
});

test("builds privileged actions from the generated contract without the VM handlers", async () => {
  const spaceDir = await makeSpace({
    actionsSource: `
import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { privileged } from "@space/privileged";

export const Actions = {
  countNotes: defineAction({
    request: z.object({}),
    response: z.object({ count: z.number() }),
    privileged: [privileged.readNotes],
    async handler(ctx) {
      const { notes } = await ctx.executePrivileged(privileged.readNotes, {});
      return { count: notes.length };
    },
  }),
} satisfies ActionsModule;
`,
  });
  const contract = `{
  readNotes: {
    request: z.object({}),
    response: z.object({ notes: z.array(z.string()) }),
  },
}`;
  await fs.writeFile(
    path.join(spaceDir, "server", "src", "privileged.ts"),
    `
import { readFileSync } from "node:fs";
import { definePrivilegedContracts, definePrivilegedHandlers, z } from "@hatch/space-sdk";

export const privileged = definePrivilegedContracts(${contract});

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  readNotes() {
    return { notes: readFileSync(\`\${process.env.HOME}/vm-only-notes.txt\`, "utf8").split("\\n") };
  },
});
`,
  );
  await fs.mkdir(path.join(spaceDir, "server", ".generated"));
  await fs.writeFile(
    path.join(spaceDir, "server", ".generated", "privileged.contract.ts"),
    `import { definePrivilegedContracts, z } from "@hatch/space-sdk";

export const privileged = definePrivilegedContracts(${contract});
`,
  );

  const { workerPath } = await buildCloudflareArtifacts({
    spaceDir,
    outDir: path.join(spaceDir, "cloudflare-dist"),
  });
  assert.doesNotMatch(await fs.readFile(workerPath, "utf8"), /vm-only-notes/);
});

test("rejects unbranded hand-authored action objects during typecheck", async () => {
  const spaceDir = await makeSpace({
    actionsSource: `
import { z, type ActionsModule } from "@hatch/space-sdk";

export const Actions = {
  unbranded: {
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler() {
      return { ok: true };
    },
  },
} satisfies ActionsModule;
`,
  });

  await assert.rejects(
    () =>
      buildCloudflareArtifacts({
        spaceDir,
        outDir: path.join(spaceDir, "cloudflare-dist"),
      }),
    /Property '__brand' is missing/,
  );
});

test("rejects transaction use from the portable DB type", async () => {
  const spaceDir = await makeSpace({
    actionsSource: `
import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import * as schema from "./schema";

export const Actions = {
  writeEntry: defineAction({
    request: z.object({ title: z.string() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await ctx.db<typeof schema>().transaction(async () => args.title);
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
`,
  });

  await assert.rejects(
    () =>
      buildCloudflareArtifacts({
        spaceDir,
        outDir: path.join(spaceDir, "cloudflare-dist"),
      }),
    /Property 'transaction' does not exist/,
  );
});

test("a published saved-products page localizes the owner's saved copy for every viewer and never writes", async () => {
  const messages = {
    currentPrice: "Aktueller Preis",
    lastCheckedPrice: "Zuletzt geprüfter Preis",
    savedPrice: "Gespeicherter Preis",
    snapshotNotice: "Stand vom letzten Besuch des Eigentümers. Die Preise können sich geändert haben.",
    unavailableNotice: "In dieser Kopie sind keine gespeicherten Produkte verfügbar.",
    ownerSharedCopyNotice: "Dies ist deine geteilte Kopie. Öffne den ursprünglichen Space in Muse, um deine gespeicherten Produkte live zu sehen.",
  };
  const spaceDir = await makeSpace({
    actionsSource: `
import { savedProductsAction, type ActionsModule } from "@hatch/space-sdk";

export const Actions = {
  getProducts: savedProductsAction({ messages: ${JSON.stringify(messages)} }),
} satisfies ActionsModule;
`,
    // What space.json declares when the Space is published.
    spaceJson: { runtime: "typescript", savedProductLists: ["Kitchen"] },
  });
  const { workerPath } = await buildCloudflareArtifacts({
    spaceDir,
    outDir: path.join(spaceDir, "cloudflare-dist"),
  });
  const workerModule = await import(`${pathToFileURL(workerPath).href}?saved-products-test=${Date.now()}`);

  const sqlite = new Database(":memory:");
  sqlite.exec(`CREATE TABLE __hatch_shared_state (id INTEGER PRIMARY KEY, version INTEGER, accepting INTEGER);
    INSERT INTO __hatch_shared_state VALUES (1, 1, 1);
    CREATE TABLE __hatch_shared_invocations (id TEXT PRIMARY KEY, kind TEXT, started_at_ms INTEGER);
    CREATE TABLE entries (id text primary key, title text not null);`);
  const db = { prepare(sql) {
    let values = [];
    return {
      bind(...args) { values = args; return this; },
      async run() { return sqlite.prepare(sql).run(...values); },
      async first() { return sqlite.prepare(sql).get(...values); },
      async all() { return { success: true, results: sqlite.prepare(sql).all(...values), meta: {} }; },
      async raw() { return sqlite.prepare(sql).values(...values); },
    };
  } };
  const mutations = [];
  const env = {
    SPACE_SLUG: "daily-journal",
    SPACE_SHORTCODE: "daily-journal-space-1",
    DB: db,
    ASSETS: { fetch: async () => new Response(null, { status: 404 }) },
    BUCKET: {
      async head() { return null; },
      async get() { return null; },
      async put(...args) { mutations.push(["put", ...args]); },
      async delete(...args) { mutations.push(["delete", ...args]); },
    },
  };
  const call = (pathname, isOwner) => workerModule.default.fetch(
    new Request(`https://space.example${pathname}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-cloudflare-spaces-viewer-authenticated": "1",
        "x-cloudflare-spaces-share-id": "share-1",
        "x-cloudflare-spaces-space-slug": "daily-journal",
        "x-cloudflare-spaces-space-id": "space-1",
        "x-cloudflare-spaces-viewer-fbid": isOwner ? "viewer-1" : "viewer-2",
        "x-cloudflare-spaces-owner-fbid": "viewer-1",
        "x-cloudflare-spaces-is-owner": isOwner ? "true" : "false",
        "x-cloudflare-spaces-token-exp": String(Date.now() + 60_000),
        "x-cloudflare-spaces-token-jti": "token-1",
      },
      body: JSON.stringify({ action: "getProducts", args: {} }),
    }),
    env,
    { waitUntil() {}, props: { HATCH: { async checkUpload() { return { verdict: "allow", checkId: "checked", receipt: null }; } } } },
  );
  const viewers = [["/actions", true], ["/actions", false], ["/__hatch/read-only-actions", false], ["/__hatch/read-only-actions", true]];
  const tables = () => sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'hatch_saved_products'").all();

  try {
    for (const [pathname, isOwner] of viewers) {
      const response = await call(pathname, isOwner);
      assert.equal(response.status, 200, await response.clone().text());
      assert.deepEqual((await response.json()).data, {
        lists: [],
        snapshotAt: null,
        notice: isOwner ? messages.ownerSharedCopyNotice : messages.unavailableNotice,
      });
    }
    assert.deepEqual(tables(), []);

    // The copy the owner's last live read saved, carried over at publication.
    const product = (citation, price) => ({
      type: "catalog", citation_id: citation, url: `https://example.com/${citation}`, name: `Item ${citation}`, price,
    });
    // The owner's last read predates dropping Garden from the declaration.
    const garden = { list: "Garden", missing: false, items: [
      { product: product("g1", "$3.00"), image: null, imageKey: null, imageVersion: null,
        savedAt: "2026-11-01T00:00:00Z", price: "saved" },
    ] };
    const lists = { lists: [garden, { list: "Kitchen", missing: false, items: [
      { product: product("c1", "$5.00"), image: null, imageKey: `saved-products/${"a".repeat(64)}.img`,
        imageVersion: "v1", savedAt: "2026-11-01T00:00:00Z", price: "current" },
      { product: product("c2", "$7.00"), image: null, imageKey: null, imageVersion: null,
        savedAt: "2026-11-01T00:00:00Z", price: "saved" },
    ] }] };
    sqlite.exec(`CREATE TABLE hatch_saved_products (selection TEXT PRIMARY KEY NOT NULL, revision INTEGER NOT NULL,
      started_ms INTEGER NOT NULL, read_at TEXT NOT NULL, fingerprint TEXT NOT NULL, lists TEXT NOT NULL)`);
    sqlite.prepare("INSERT INTO hatch_saved_products VALUES ('declared', 3, 1, '2026-11-02T00:00:00.000Z', 'f', ?)")
      .run(JSON.stringify(lists));

    for (const [pathname, isOwner] of viewers) {
      const response = await call(pathname, isOwner);
      assert.equal(response.status, 200, await response.clone().text());
      const data = (await response.json()).data;
      assert.deepEqual(data.lists.map(list => list.list), ["Kitchen"]);
      assert.deepEqual(
        data.lists[0].items.map(item => [item.product.citation_id, item.priceLabel, item.image]),
        // The published copy holds no photo at c1's key, so it shows none rather than a broken one.
        [["c1", messages.lastCheckedPrice, null], ["c2", messages.savedPrice, null]],
      );
      assert.equal(data.snapshotAt, "2026-11-02T00:00:00.000Z");
      assert.equal(data.notice, isOwner ? messages.ownerSharedCopyNotice : messages.snapshotNotice);
    }
    assert.deepEqual(sqlite.prepare("SELECT revision FROM hatch_saved_products").all(), [{ revision: 3 }]);
    assert.deepEqual(mutations, []);
  } finally {
    sqlite.close();
  }
});
