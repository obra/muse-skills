// D1-shaped access to the DSQLite database native Tinker gives a worker, and
// the shared state the Space control plane provisions on Cloudflare. Only the
// Tinker shadow of a public share runs on it (docs/spaces/tinker-shadow.md).
//
// Tinker binds `TURSO_DB_URL` and `TURSO_AUTH_TOKEN`, and the worker speaks
// libSQL's Hrana v3 pipeline over HTTPS. A D1 batch is atomic, so it runs as
// one Hrana batch whose steps each require the previous one to succeed.

type HranaValue =
  | { type: "null" }
  | { type: "integer"; value: string }
  | { type: "float"; value: number }
  | { type: "text"; value: string }
  | { type: "blob"; base64: string };

type HranaStatement = { sql: string; args: HranaValue[] };

type HranaResult = {
  cols: { name: string | null }[];
  rows: HranaValue[][];
  affected_row_count: number;
  last_insert_rowid: string | null;
};

type HranaError = { message: string };

type PipelineResult =
  | { type: "ok"; response: { result: unknown } }
  | { type: "error"; error: HranaError };

type StepCondition =
  | { type: "ok"; step: number }
  | { type: "not"; cond: StepCondition };

export type TinkerDatabaseEnv = {
  TURSO_DB_URL?: string;
  TURSO_AUTH_TOKEN?: string;
};

export type SpaceMigration = { name: string; sql: string };

type D1Meta = { changes: number; last_row_id: number; size_after?: number };
type D1Result<T = Record<string, unknown>> = { results: T[]; success: true; meta: D1Meta };

const MIGRATION_BREAKPOINT = "--> statement-breakpoint";

function toHrana(value: unknown): HranaValue {
  if (value === null || value === undefined) return { type: "null" };
  if (typeof value === "boolean") return { type: "integer", value: value ? "1" : "0" };
  if (typeof value === "bigint") return { type: "integer", value: value.toString() };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { type: "integer", value: String(value) } : { type: "float", value };
  }
  if (typeof value === "string") return { type: "text", value };
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    const bytes = value instanceof ArrayBuffer
      ? new Uint8Array(value)
      : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return { type: "blob", base64: btoa(binary) };
  }
  throw new TypeError(`Unsupported SQL parameter type: ${typeof value}`);
}

function fromHrana(cell: HranaValue): unknown {
  switch (cell.type) {
    case "null":
      return null;
    case "integer":
      return Number(cell.value);
    case "float":
      return cell.value;
    case "text":
      return cell.value;
    case "blob":
      return Uint8Array.from(atob(cell.base64), char => char.charCodeAt(0)).buffer;
  }
}

function pipelineUrl(databaseUrl: string): string {
  const url = new URL(databaseUrl.replace(/^libsql:/, "https:"));
  url.pathname = `${url.pathname.replace(/\/$/, "")}/v3/pipeline`;
  return url.toString();
}

function meta(result: HranaResult, sizeAfter?: number): D1Meta {
  return {
    changes: result.affected_row_count,
    last_row_id: result.last_insert_rowid === null ? 0 : Number(result.last_insert_rowid),
    ...(sizeAfter === undefined ? {} : { size_after: sizeAfter }),
  };
}

const DATABASE_SIZE_SQL = "SELECT page_count * page_size FROM pragma_page_count(), pragma_page_size()";

function objects(result: HranaResult): Record<string, unknown>[] {
  return result.rows.map(row => Object.fromEntries(
    row.map((cell, index) => [result.cols[index]?.name ?? String(index), fromHrana(cell)]),
  ));
}

export class TinkerDatabase {
  readonly #url: string;
  readonly #token: string;

  constructor(databaseUrl: string, token: string) {
    this.#url = pipelineUrl(databaseUrl);
    this.#token = token;
  }

  prepare(sql: string): TinkerStatement {
    return new TinkerStatement(this, { sql, args: [] });
  }

  async batch(statements: TinkerStatement[]): Promise<D1Result[]> {
    const results = await this.transaction(statements.map(statement => statement.statement));
    return results.map(result => ({ results: objects(result), success: true, meta: meta(result) }));
  }

  async execute(statement: HranaStatement): Promise<HranaResult> {
    return await this.#single({ type: "execute", stmt: statement }) as HranaResult;
  }

  /**
   * Run `statement` and read the database's size after it in the same request,
   * as D1 reports `meta.size_after`, which the worker's database quota reads.
   */
  async executeMeasured(statement: HranaStatement): Promise<{ result: HranaResult; sizeAfter?: number }> {
    const steps = [{ stmt: statement }, { stmt: { sql: DATABASE_SIZE_SQL, args: [] } }];
    const batch = await this.#single({ type: "batch", batch: { steps } }) as {
      step_results: (HranaResult | null)[];
      step_errors: ({ message: string } | null)[];
    };
    const [result, size] = batch.step_results;
    if (!result) throw new Error(batch.step_errors[0]?.message ?? "DSQLite statement failed");
    const bytes = size?.rows[0]?.[0] === undefined ? undefined : Number(fromHrana(size.rows[0][0]));
    return { result, sizeAfter: bytes !== undefined && Number.isFinite(bytes) ? bytes : undefined };
  }

  /** Run `statements` atomically: all of them commit, or none do. */
  async transaction(statements: HranaStatement[]): Promise<HranaResult[]> {
    const begin = { stmt: { sql: "BEGIN", args: [] } };
    const steps: { stmt: HranaStatement; condition?: StepCondition }[] = [begin];
    for (const stmt of statements) steps.push({ stmt, condition: { type: "ok", step: steps.length - 1 } });
    const commit = steps.length;
    steps.push({ stmt: { sql: "COMMIT", args: [] }, condition: { type: "ok", step: commit - 1 } });
    steps.push({
      stmt: { sql: "ROLLBACK", args: [] },
      condition: { type: "not", cond: { type: "ok", step: commit } },
    });
    const batch = await this.#single({ type: "batch", batch: { steps } }) as {
      step_results: (HranaResult | null)[];
      step_errors: (HranaError | null)[];
    };
    const failed = batch.step_errors.slice(0, commit + 1).find(error => error !== null);
    if (failed || batch.step_results[commit] === null) {
      throw new Error(failed?.message ?? "DSQLite transaction did not commit");
    }
    return batch.step_results.slice(1, commit) as HranaResult[];
  }

  /** Send one request on a fresh connection and return its result. */
  async #single(request: unknown): Promise<unknown> {
    const response = await fetch(this.#url, {
      method: "POST",
      headers: { authorization: `Bearer ${this.#token}`, "content-type": "application/json" },
      body: JSON.stringify({ requests: [request, { type: "close" }] }),
    });
    if (!response.ok) throw new Error(`DSQLite request failed: HTTP ${response.status}`);
    const [result] = (await response.json() as { results: PipelineResult[] }).results;
    if (result === undefined) throw new Error("DSQLite returned no result");
    if (result.type === "error") throw new Error(result.error.message);
    return result.response.result;
  }
}

export class TinkerStatement {
  readonly #database: TinkerDatabase;
  readonly statement: HranaStatement;

  constructor(database: TinkerDatabase, statement: HranaStatement) {
    this.#database = database;
    this.statement = statement;
  }

  bind(...values: unknown[]): TinkerStatement {
    return new TinkerStatement(this.#database, { sql: this.statement.sql, args: values.map(toHrana) });
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const { result, sizeAfter } = await this.#database.executeMeasured(this.statement);
    return { results: objects(result) as T[], success: true, meta: meta(result, sizeAfter) };
  }

  async run(): Promise<D1Result> {
    return this.all();
  }

  async raw(): Promise<unknown[][]> {
    const result = await this.#database.execute(this.statement);
    return result.rows.map(row => row.map(fromHrana));
  }

  async first<T>(column?: string): Promise<T | null> {
    const [row] = (await this.all()).results;
    if (row === undefined) return null;
    return (column === undefined ? row : row[column]) as T;
  }
}

const SHARED_STATE_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS __hatch_shared_state (id INTEGER PRIMARY KEY, version INTEGER, accepting INTEGER)",
  "INSERT OR IGNORE INTO __hatch_shared_state VALUES (1, 1, 1)",
  "CREATE TABLE IF NOT EXISTS __hatch_shared_invocations (id TEXT PRIMARY KEY, kind TEXT, started_at_ms INTEGER)",
  "CREATE TABLE IF NOT EXISTS __hatch_tinker_migrations (name TEXT PRIMARY KEY)",
];

/**
 * Provision what the Space control plane provisions on Cloudflare: protocol 1
 * shared state, and the Space's migrations in order, each applied once.
 */
export async function provisionTinkerDatabase(database: TinkerDatabase, migrations: SpaceMigration[]): Promise<void> {
  await database.transaction(SHARED_STATE_SCHEMA.map(sql => ({ sql, args: [] })));
  for (const migration of migrations) {
    const applied = async () => (await database.prepare(
      "SELECT 1 AS applied FROM __hatch_tinker_migrations WHERE name = ?",
    ).bind(migration.name).first()) !== null;
    if (await applied()) continue;
    const statements = migration.sql.split(MIGRATION_BREAKPOINT)
      .map(sql => sql.trim())
      .filter(sql => sql.length > 0)
      .map(sql => ({ sql, args: [] as HranaValue[] }));
    statements.push({
      sql: "INSERT INTO __hatch_tinker_migrations (name) VALUES (?)",
      args: [toHrana(migration.name)],
    });
    try {
      await database.transaction(statements);
    } catch (error) {
      // Another isolate may have applied it first.
      if (!await applied()) throw error;
    }
  }
}
