import { expect, test } from "bun:test";
import { createWorker } from "./src/worker-runtime";

type StoredBlob = {
  bytes: Uint8Array;
  etag: string;
  contentType: string;
  customMetadata?: Record<string, string>;
};

function makeR2Bucket(store: Map<string, StoredBlob>) {
  const getCalls: Array<{ key: string; range?: { offset: number; length: number } }> = [];
  const makeMeta = (key: string, entry: StoredBlob) => ({
    key,
    size: entry.bytes.byteLength,
    etag: entry.etag,
    uploaded: new Date("2026-12-01T00:00:00Z"),
    httpMetadata: { contentType: entry.contentType },
    customMetadata: entry.customMetadata,
    writeHttpMetadata(headers: Headers) {
      headers.set("content-type", entry.contentType);
    },
  });
  const bucket = {
    async put(key: string, value: Uint8Array | ArrayBuffer | string) {
      const bytes =
        typeof value === "string"
          ? new TextEncoder().encode(value)
          : value instanceof Uint8Array
            ? value
            : new Uint8Array(value);
      const entry: StoredBlob = { bytes, etag: `etag-${bytes.byteLength}`, contentType: "application/octet-stream" };
      store.set(key, entry);
      return makeMeta(key, entry);
    },
    async head(key: string) {
      const entry = store.get(key);
      return entry ? makeMeta(key, entry) : null;
    },
    async get(key: string, options?: { range?: { offset: number; length: number } }) {
      getCalls.push({ key, range: options?.range });
      const entry = store.get(key);
      if (!entry) return null;
      const slice = options?.range
        ? entry.bytes.slice(options.range.offset, options.range.offset + options.range.length)
        : entry.bytes;
      return {
        ...makeMeta(key, entry),
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(slice);
            controller.close();
          },
        }),
      };
    },
    async delete(key: string) {
      store.delete(key);
    },
    async list() {
      return { objects: [], truncated: false };
    },
  };
  return { bucket, getCalls };
}

function makeWorkerEnv(store: Map<string, StoredBlob>) {
  const { bucket, getCalls } = makeR2Bucket(store);
  const worker = createWorker({}, "video-demo");
  const env = {
    ASSETS: { async fetch() { return new Response("ok"); } },
    BUCKET: bucket as never,
    DB: {} as never,
    SPACE_NEEDS_NO_AUTH: "1",
  };
  const ctx = { waitUntil() {} };
  return { worker, env, ctx, getCalls };
}

function encodeKey(key: string): string {
  return Buffer.from(key, "utf8").toString("base64url");
}

test("public blob serves 206 Partial Content for bounded, open-ended, and suffix byte ranges", async () => {
  const payload = new TextEncoder().encode("0123456789abcdefghij");
  const store = new Map<string, StoredBlob>([
    ["blobs/public/clips/demo.webm", { bytes: payload, etag: "v1-etag", contentType: "video/webm" }],
  ]);
  const { worker, env, ctx, getCalls } = makeWorkerEnv(store);
  const url = `https://share.example/blobs/public/${encodeKey("clips/demo.webm")}`;

  const bounded = await worker.fetch(new Request(url, { headers: { Range: "bytes=0-9" } }), env, ctx);
  expect(bounded.status).toBe(206);
  expect(bounded.headers.get("accept-ranges")).toBe("bytes");
  expect(bounded.headers.get("content-range")).toBe("bytes 0-9/20");
  expect(bounded.headers.get("content-length")).toBe("10");
  expect(bounded.headers.get("content-security-policy")).toBe("sandbox");
  expect(await bounded.text()).toBe("0123456789");
  expect(getCalls[0]?.range).toEqual({ offset: 0, length: 10 });

  const openEnded = await worker.fetch(new Request(url, { headers: { Range: "bytes=15-" } }), env, ctx);
  expect(openEnded.status).toBe(206);
  expect(openEnded.headers.get("content-range")).toBe("bytes 15-19/20");
  expect(await openEnded.text()).toBe("fghij");

  const suffix = await worker.fetch(new Request(url, { headers: { Range: "bytes=-4" } }), env, ctx);
  expect(suffix.status).toBe(206);
  expect(suffix.headers.get("content-range")).toBe("bytes 16-19/20");
  expect(await suffix.text()).toBe("ghij");

  const full = await worker.fetch(new Request(url), env, ctx);
  expect(full.status).toBe(200);
  expect(full.headers.get("accept-ranges")).toBe("bytes");
  expect(full.headers.get("content-length")).toBe("20");
  expect(await full.text()).toBe("0123456789abcdefghij");
});

test("invalid, multipart, or out-of-bounds byte ranges return 416 with total size", async () => {
  const payload = new TextEncoder().encode("0123456789");
  const store = new Map<string, StoredBlob>([
    ["blobs/public/clips/small.webm", { bytes: payload, etag: "v1", contentType: "video/webm" }],
  ]);
  const { worker, env, ctx, getCalls } = makeWorkerEnv(store);
  const url = `https://share.example/blobs/public/${encodeKey("clips/small.webm")}`;

  for (const bad of ["bytes=10-15", "bytes=5-2", "bytes=0-1,4-5", "bytes=-0", "items=0-5"]) {
    const res = await worker.fetch(new Request(url, { headers: { Range: bad } }), env, ctx);
    expect(res.status).toBe(416);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-range")).toBe("bytes */10");
  }
  expect(getCalls).toHaveLength(0);
});

test("If-Range matching ETag returns 206; stale or weak If-Range falls back to full 200", async () => {
  const payload = new TextEncoder().encode("0123456789");
  const store = new Map<string, StoredBlob>([
    ["blobs/public/clips/etag.webm", { bytes: payload, etag: "abc123", contentType: "video/webm" }],
  ]);
  const { worker, env, ctx } = makeWorkerEnv(store);
  const url = `https://share.example/blobs/public/${encodeKey("clips/etag.webm")}`;

  const matched = await worker.fetch(
    new Request(url, { headers: { Range: "bytes=2-5", "If-Range": "\"abc123\"" } }),
    env,
    ctx,
  );
  expect(matched.status).toBe(206);
  expect(await matched.text()).toBe("2345");

  const stale = await worker.fetch(
    new Request(url, { headers: { Range: "bytes=2-5", "If-Range": "\"other\"" } }),
    env,
    ctx,
  );
  expect(stale.status).toBe(200);
  expect(await stale.text()).toBe("0123456789");

  const weak = await worker.fetch(
    new Request(url, { headers: { Range: "bytes=2-5", "If-Range": "W/\"abc123\"" } }),
    env,
    ctx,
  );
  expect(weak.status).toBe(200);
  expect(await weak.text()).toBe("0123456789");
});

test("HEAD requests avoid full R2 body fetches and advertise Accept-Ranges", async () => {
  const payload = new TextEncoder().encode("0123456789");
  const store = new Map<string, StoredBlob>([
    ["blobs/public/clips/head.webm", { bytes: payload, etag: "h1", contentType: "video/webm" }],
  ]);
  const { worker, env, ctx, getCalls } = makeWorkerEnv(store);
  const url = `https://share.example/blobs/public/${encodeKey("clips/head.webm")}`;

  const headFull = await worker.fetch(new Request(url, { method: "HEAD" }), env, ctx);
  expect(headFull.status).toBe(200);
  expect(headFull.headers.get("accept-ranges")).toBe("bytes");
  expect(headFull.headers.get("content-length")).toBe("10");

  const headRange = await worker.fetch(
    new Request(url, { method: "HEAD", headers: { Range: "bytes=0-3" } }),
    env,
    ctx,
  );
  expect(headRange.status).toBe(206);
  expect(headRange.headers.get("content-range")).toBe("bytes 0-3/10");
  expect(headRange.headers.get("content-length")).toBe("4");
  expect(getCalls).toHaveLength(0);
});
