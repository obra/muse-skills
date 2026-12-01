// Per-share storage quotas. They sit well below Cloudflare's hard limits
// (10 GB per D1 database) so admission, deploys and deletes keep working once
// a share is full; at the hard limit the admission write itself fails and the
// whole app stops answering. CP may override either quota per share through a
// plain-text binding.
const DEFAULT_DATABASE_QUOTA_BYTES = 1024 ** 3;
const DEFAULT_BLOB_QUOTA_BYTES = 2 * 1024 ** 3;

export const STORAGE_QUOTA_CODE = "storage_quota_exceeded";
export const STORAGE_QUOTA_MESSAGE = "This app is out of storage space. Its owner can free some up.";

type Statement = {
  bind(...values: unknown[]): Statement;
  run(): Promise<unknown>;
  first<T>(): Promise<T | null>;
};

export type QuotaDatabase = {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown>;
};

type ListedObject = { key: string; size: number };

export type QuotaBucket = {
  head(key: string): Promise<{ size: number } | null>;
  list(options?: { prefix?: string; cursor?: string }): Promise<{
    objects: ListedObject[];
    truncated?: boolean;
    cursor?: string;
  }>;
};

export type QuotaEnv = {
  SPACE_D1_QUOTA_BYTES?: string;
  SPACE_R2_QUOTA_BYTES?: string;
};

function quotaBytes(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return value !== undefined && Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function databaseQuotaBytes(env: QuotaEnv): number {
  return quotaBytes(env.SPACE_D1_QUOTA_BYTES, DEFAULT_DATABASE_QUOTA_BYTES);
}

export function blobQuotaBytes(env: QuotaEnv): number {
  return quotaBytes(env.SPACE_R2_QUOTA_BYTES, DEFAULT_BLOB_QUOTA_BYTES);
}

const BLOB_PREFIXES = ["blobs/public/", "blobs/private/"] as const;
// Pages of up to 1,000 objects each. Existing blobs are counted a few pages per
// upload, so a large bucket never puts one action request near the Worker's
// subrequest or time limits.
export const COUNT_PAGES_PER_REQUEST = 4;

type CountState = { prefix_index: number; cursor: string | null };

/**
 * Records each stored blob's size by logical key, so concurrent or repeated
 * puts and deletes of one key never count it twice or release it twice. Every
 * write re-asserts the size R2 holds, so races err toward over-counting, which
 * the owner repairs by deleting the key again.
 */
export function createBlobUsage(db: QuotaDatabase, bucket: QuotaBucket, quota: number) {
  let tables: Promise<void> | null = null;

  function ensureTables(): Promise<void> {
    tables ??= (async () => {
      await db.prepare(`CREATE TABLE IF NOT EXISTS __hatch_blob_sizes (
        key TEXT PRIMARY KEY, bytes INTEGER NOT NULL)`).run();
      // prefix_index reaches BLOB_PREFIXES.length once every existing blob is counted.
      await db.prepare(`CREATE TABLE IF NOT EXISTS __hatch_blob_count (
        id INTEGER PRIMARY KEY CHECK (id = 1), prefix_index INTEGER NOT NULL, cursor TEXT)`).run();
      await db.prepare("INSERT OR IGNORE INTO __hatch_blob_count (id, prefix_index, cursor) VALUES (1, 0, NULL)").run();
    })().catch(error => { tables = null; throw error; });
    return tables;
  }

  // Blobs seeded at publication, or written before quotas, start counted. Until
  // the count finishes the quota only sees part of them, so it can admit puts
  // past the quota; it never refuses one it would admit once counting is done.
  async function advanceCount(): Promise<void> {
    await ensureTables();
    const state = await db.prepare("SELECT prefix_index, cursor FROM __hatch_blob_count WHERE id = 1")
      .first<CountState>();
    if (!state || state.prefix_index >= BLOB_PREFIXES.length) return;
    let prefixIndex = state.prefix_index;
    let cursor = state.cursor ?? undefined;
    for (let page = 0; page < COUNT_PAGES_PER_REQUEST && prefixIndex < BLOB_PREFIXES.length; page++) {
      const prefix = BLOB_PREFIXES[prefixIndex]!;
      const listed = await bucket.list({ prefix, cursor });
      if (listed.objects.length > 0) {
        await db.batch(listed.objects.map(object =>
          db.prepare("INSERT OR IGNORE INTO __hatch_blob_sizes (key, bytes) VALUES (?, ?)")
            .bind(object.key.slice(prefix.length), object.size)));
      }
      if (listed.truncated === true && listed.cursor) {
        cursor = listed.cursor;
      } else {
        prefixIndex += 1;
        cursor = undefined;
      }
    }
    // A concurrent request that already moved the count on keeps its progress.
    await db.prepare(`UPDATE __hatch_blob_count SET prefix_index = ?, cursor = ?
      WHERE id = 1 AND prefix_index = ? AND cursor IS ?`)
      .bind(prefixIndex, cursor ?? null, state.prefix_index, state.cursor).run();
  }

  async function record(key: string, bytes: number): Promise<void> {
    await db.prepare(`INSERT INTO __hatch_blob_sizes (key, bytes) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET bytes = excluded.bytes`).bind(key, bytes).run();
  }

  async function stored(key: string): Promise<number | null> {
    const [publicObject, privateObject] = await Promise.all(
      BLOB_PREFIXES.map(prefix => bucket.head(`${prefix}${key}`)));
    if (!publicObject && !privateObject) return null;
    return (publicObject?.size ?? 0) + (privateObject?.size ?? 0);
  }

  return {
    /** Records `bytes` for `key` unless that would put the share over quota. */
    async reserve(key: string, bytes: number): Promise<boolean> {
      await advanceCount();
      // Shrinking a blob is always allowed, even over a lowered quota.
      const reserved = await db.prepare(`INSERT INTO __hatch_blob_sizes (key, bytes)
        SELECT ?1, ?2 WHERE ?2 <= COALESCE((SELECT bytes FROM __hatch_blob_sizes WHERE key = ?1), 0)
          OR (SELECT COALESCE(SUM(bytes), 0) FROM __hatch_blob_sizes WHERE key <> ?1) + ?2 <= ?3
        ON CONFLICT(key) DO UPDATE SET bytes = excluded.bytes
        RETURNING bytes`).bind(key, bytes, quota).first<{ bytes: number }>();
      return reserved !== null;
    },
    /**
     * Settles a completed put. Overlapping puts of one key with opposite
     * visibility can each delete the other's copy before either writes, leaving
     * both in R2, so count what R2 holds. MAX keeps a settlement that read R2
     * before a later put landed from lowering the newer count; a racing delete
     * may also have removed the row.
     */
    async stored(key: string, bytes: number): Promise<void> {
      const held = Math.max(bytes, await stored(key) ?? 0);
      await db.prepare(`INSERT INTO __hatch_blob_sizes (key, bytes) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET bytes = MAX(bytes, excluded.bytes)`).bind(key, held).run();
    },
    /** Resynchronizes `key` with what R2 holds after a failed write. */
    async resync(key: string): Promise<void> {
      const bytes = await stored(key);
      if (bytes === null) await this.deleted(key);
      else await record(key, bytes);
    },
    async deleted(key: string): Promise<void> {
      await ensureTables();
      await db.prepare("DELETE FROM __hatch_blob_sizes WHERE key = ?").bind(key).run();
      // A put that landed after this delete's R2 delete must keep its charge:
      // either it is visible here, or its own `stored` runs after the row delete.
      const bytes = await stored(key);
      if (bytes !== null) await record(key, bytes);
    },
  };
}

export type BlobUsage = ReturnType<typeof createBlobUsage>;
