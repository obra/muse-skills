// Client source validator CLI — invoked by the daemon-side build pipeline
// (`web_artifact_build` tool) before the client typecheck so domain-specific
// violation reasons reach the agent before tsc's wall of consequence
// errors.
//
// Bundle build emits this as `dist/validate-client.js` next to `worker.js`;
// the build pipeline shells out to:
//
//   bun run validate-client.js --client-dir=<path>
//
// On success: writes `{"ok":true,"files":<N>}` to stdout, exits 0.
// On violation: writes the first violation reason (with file path) to
// stderr, exits 1.
// On argument error or I/O failure: exits 2.

import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

import { checkClientSource } from "./validate-client";
import {
  INPUT_LIMITS_GUIDANCE,
  SCHEMA_INPUT_LIMITS_VERSION,
  checkBlankInputDrops,
  checkInputLimits,
  limitedRequestFields,
  loadActions,
  loadTypeScript,
} from "./validate-input-limits";

function arg(name: string): string | undefined {
  const flag = `--${name}=`;
  for (const raw of process.argv.slice(2)) {
    if (raw.startsWith(flag)) {
      return raw.slice(flag.length);
    }
  }
  return undefined;
}

const clientDir = arg("client-dir");
if (!clientDir) {
  process.stderr.write("usage: validate-client.js --client-dir=<path>\n");
  process.exit(2);
}

async function isNotFound(err: unknown): Promise<boolean> {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: unknown }).code === "ENOENT"
  );
}

/**
 * Walk `dir` recursively, yielding paths to `.ts` and `.tsx` files. Skips
 * `node_modules/` and `dist/` (build output that we don't author, and that
 * could contain our own forbidden patterns from external libraries).
 */
async function* walkTsSources(dir: string): AsyncIterableIterator<string> {
  let entries: Array<{
    name: string;
    isDirectory(): boolean;
    isFile(): boolean;
  }>;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (await isNotFound(err)) return;
    throw err;
  }
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      yield* walkTsSources(full);
    } else if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))) {
      yield full;
    }
  }
}

// `--client-dir` is `<space>/client/src`.
async function inputLimitViolations(sources: Array<{ rel: string; content: string }>): Promise<string[]> {
  const spaceDir = dirname(dirname(clientDir!));
  const space = await readFile(join(spaceDir, "space.json"), "utf8")
    .then((text) => JSON.parse(text) as { platformVersion?: unknown })
    .catch(() => null);
  if (typeof space?.platformVersion !== "number" || space.platformVersion < SCHEMA_INPUT_LIMITS_VERSION) {
    return [];
  }
  const actions = loadActions(spaceDir);
  const ts = loadTypeScript(spaceDir);
  const limited = actions === null ? new Map() : limitedRequestFields(actions);
  if (ts === null) return [];
  const actionNames = new Set(actions === null ? [] : Object.keys(actions));
  return [...checkInputLimits(ts, sources, limited), ...checkBlankInputDrops(ts, sources, actionNames)].slice(0, 5);
}

interface ClientCodeMetrics {
  fileCount: number;
  totalLoc: number;
  maxFileLoc: number;
  maxFileSharePct: number;
  arbitraryTwCount: number;
  hexLiteralCount: number;
  webStorageWrites: number;
  tokenUtilityCount: number;
  testFileCount: number;
}

function collectClientCodeMetrics(
  sources: Array<{ rel: string; content: string }>,
): ClientCodeMetrics {
  let fileCount = 0;
  let totalLoc = 0;
  let maxFileLoc = 0;
  let arbitraryTwCount = 0;
  let hexLiteralCount = 0;
  let webStorageWrites = 0;
  let tokenUtilityCount = 0;
  let testFileCount = 0;

  for (const { rel, content } of sources) {
    if (rel.endsWith(".d.ts")) continue;
    if (/\.(test|spec)\.tsx?$/.test(rel)) {
      testFileCount++;
      continue;
    }
    fileCount++;
    const loc = content.split("\n").length;
    totalLoc += loc;
    if (loc > maxFileLoc) maxFileLoc = loc;
    arbitraryTwCount += (
      content.match(/\b(?:bg|text|border|ring|fill|stroke|from|to|via|w|h|p|px|py|m|mx|my|gap)-\[[^\]]+\]/g) ?? []
    ).length;
    hexLiteralCount += (content.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).length;
    webStorageWrites += (
      content.match(/\b(?:localStorage|sessionStorage)\.(?:setItem|removeItem|clear)\s*\(/g) ?? []
    ).length;
    tokenUtilityCount += (
      content.match(
        /\b(?:bg|text|border)-(?:background|foreground|surface|card|card-foreground|primary|primary-foreground|secondary|secondary-foreground|muted|muted-foreground|accent|accent-foreground|success|warning|destructive|border)\b/g,
      ) ?? []
    ).length;
  }
  const maxFileSharePct = totalLoc > 0 ? Math.round((100 * maxFileLoc) / totalLoc) : 0;
  return {
    fileCount,
    totalLoc,
    maxFileLoc,
    maxFileSharePct,
    arbitraryTwCount,
    hexLiteralCount,
    webStorageWrites,
    tokenUtilityCount,
    testFileCount,
  };
}

async function main(): Promise<number> {
  try {
    const dirStat = await stat(clientDir!).catch(() => null);
    if (!dirStat || !dirStat.isDirectory()) {
      // Nothing to validate. Spaces without a client/src tree are valid (the
      // scaffold always ships one, but an in-progress space might not).
      process.stdout.write(JSON.stringify({ ok: true, files: 0 }) + "\n");
      return 0;
    }
    let scanned = 0;
    const sources: Array<{ rel: string; content: string }> = [];
    for await (const filePath of walkTsSources(clientDir!)) {
      const content = await readFile(filePath, "utf8");
      const rel = relative(clientDir!, filePath);
      const reason = checkClientSource(content);
      if (reason !== null) {
        process.stderr.write(`${rel}: ${reason}\n`);
        return 1;
      }
      sources.push({ rel, content });
      scanned++;
    }
    const limitViolations = await inputLimitViolations(sources);
    if (limitViolations.length > 0) {
      process.stderr.write(`${limitViolations.join("\n")}\n${INPUT_LIMITS_GUIDANCE}\n`);
      return 1;
    }
    const metrics = collectClientCodeMetrics(sources);
    process.stdout.write(JSON.stringify({ ok: true, files: scanned, metrics }) + "\n");
    return 0;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`validate-client fatal: ${message}\n`);
    return 2;
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`validate-client fatal: ${String(err)}\n`);
    process.exit(2);
  },
);
