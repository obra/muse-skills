// Actions for this artifact. One file, one exported `Actions` map.
//
// Each action has a zod Request/Response schema, a one-sentence
// `description` for the user's agent, and a handler. The handler
// receives a typed `ctx` (see `@hatch/space-sdk`) with:
//   ctx.db<typeof schema>()  — drizzle-orm DB instance, typed by your schema
//   ctx.tool                 — direct calls: web search, search verticals,
//                             generate_media, saved_product_lists (see `SpaceToolClient`)
//   ctx.agent.spawnTask      — background agent task for reading full pages,
//                             multi-step browsing, or agent-only tools;
//                             results arrive through `expectsAction`
//   ctx.inference            — direct model-only inference for bounded
//                             transformations: extraction, classification,
//                             summarization, formatting, JSON generation
//   ctx.blobs                — placeholder blob storage API for action-owned
//                             binary data (put/getUrl/delete/head/list)
//   ctx.emit                 — streaming responses (defineStreamingAction only)
//   ctx.invalidateQueries    — notify all clients to refetch data after writes
//
// `satisfies ActionsModule` enforces that every value in `Actions` is a real
// action (not a stray helper) without widening the type — call-site typing
// on the client stays precise per-action.
//
// The client picks up types from this file via
// `import type { Actions } from "../../server/src/actions"`.

import {
  defineAction,
  refreshEach,
  refreshStatus,
  refreshStatusSchema,
  z,
  type ActionsModule,
  type Ctx,
} from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

// Data fetched from outside the artifact (prices, scores, feeds) is saved only
// through `refreshEach` (one fetch per item, as here) or `refreshData` (one
// source): a failed or empty fetch keeps the stored rows and records why, per
// item in `status.items[key]`. The read returns `refreshStatus(ctx, key)`. If
// the artifact shows no outside data, delete `entry_details`, `refreshEntries`,
// `lookUp`, `fetchDetails` and the `status`, `key`, `details`, `lookupError` fields.
const DETAILS_REFRESH = "details";
const itemKey = (entry: { id: number }) => `entry-${entry.id}`;

export const Actions = {
  listEntries: defineAction({
    description:
      "Lists the most recent entries, newest first, with the details last looked up for each and which lookups failed.",
    request: z.object({
      limit: z.number().int().positive().max(100).default(20),
    }),
    response: z.object({
      entries: z.array(
        z.object({
          id: z.number(),
          key: z.string(),
          text: z.string(),
          details: z.array(z.string()),
          created_at: z.string(),
        }),
      ),
      status: refreshStatusSchema,
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.entries)
        .orderBy(desc(schema.entries.id))
        .limit(args.limit);
      const details = await db.select().from(schema.entryDetails).orderBy(asc(schema.entryDetails.id));
      return {
        entries: rows.map((row) => ({
          id: row.id,
          key: itemKey(row),
          text: row.text,
          details: details.filter((d) => d.entryId === row.id).map((d) => d.text),
          created_at: row.createdAt.toISOString(),
        })),
        status: await refreshStatus(ctx, DETAILS_REFRESH),
      };
    },
  }),

  addEntry: defineAction({
    description:
      "Adds one entry and looks up its details; the entry is kept even when the lookup fails, and `lookupError` says why.",
    request: z.object({ text: z.string().min(1) }),
    response: z.object({ id: z.number(), lookupError: z.string().nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [inserted] = await db.insert(schema.entries).values({ text: args.text }).returning();
      if (!inserted) {
        throw new Error("addEntry: insert returned no rows");
      }
      // Only the new entry is looked up; a failure is recorded, never "not found".
      const status = await lookUp(ctx, [inserted], true).catch(() => refreshStatus(ctx, DETAILS_REFRESH));
      // Notify all clients to refetch after this write.
      ctx.invalidateQueries();
      return { id: inserted.id, lookupError: status.items[itemKey(inserted)]?.error ?? null };
    },
  }),

  refreshEntries: defineAction({
    description:
      "Looks up every entry's details again; entries whose lookup fails keep their stored details, and the failure is recorded.",
    request: z.object({}),
    response: z.object({ status: refreshStatusSchema }),
    async handler(ctx) {
      const entries = await ctx.db<typeof schema>().select().from(schema.entries);
      const status = await lookUp(ctx, entries);
      ctx.invalidateQueries();
      return { status };
    },
  }),
} satisfies ActionsModule;

function lookUp(ctx: Ctx, entries: (typeof schema.entries.$inferSelect)[], onlyItems = false) {
  const db = ctx.db<typeof schema>();
  return refreshEach(ctx, DETAILS_REFRESH, {
    items: entries,
    onlyItems,
    itemKey,
    label: "entries",
    fetch: (entry, signal) => fetchDetails(entry.text, signal),
    // One batch is one transaction: a failed insert keeps the old details.
    save: (entry, lines) =>
      db
        .batch([
          db.delete(schema.entryDetails).where(eq(schema.entryDetails.entryId, entry.id)),
          db.insert(schema.entryDetails).values(lines.map((text) => ({ entryId: entry.id, text }))),
        ])
        .then(() => undefined),
  });
}

// Replace with the real source: pass `signal` on and throw when it fails.
async function fetchDetails(text: string, signal: AbortSignal): Promise<string[]> {
  signal.throwIfAborted();
  throw new Error(`No source connected yet for ${text}`);
}
