import {
  classifyDesktopLayout,
  evaluateAccessibility,
  evaluateBrokenImages,
  evaluateContrast,
  evaluateMobileLandscape,
  evaluateRawEmojiGlyphs,
  evaluateTabletOverflow,
  evaluateUiQuality,
} from "./quality-probes";
import fs from "node:fs";
import { chmod, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page, Route } from "playwright";
import { describe, expect, spyOn, test } from "bun:test";

import {
  assembleQualityProbesTelemetry,
  attachAuditNetworkPolicy,
  buildLaunchOptions,
  CHROME_HARDENING_ARGS,
  CHROME_PHONE_HOME_BYPASS_HOSTS,
  capAriaSnapshot,
  confirmTransientUnreachable,
  dedupeBrokenAssets,
  findSystemChrome,
  formatConsoleWarning,
  installPageDiagnostics,
  isAuditRequestAllowed,
  isHighPriorityWarning,
  newExternalRequestLog,
  parseMobileScale,
  recordExternalRequest,
  runViewportQualityProbes,
  type QualityProbeEvaluators,
  type ViewportQualityTelemetry,
} from "./playwright-audit";

const DAEMON_ORIGIN = "http://[fd8b:4f84:7d32:99::2]:18792";
const SLUG = "focus-board";
const ROUTE_SLUG = "hatch-audit-6b7c1978-4b1f-4b6f-952d-0cc2d2795cf2";

describe("buildLaunchOptions image policy boundary", () => {
  const chrome = "/opt/meta-chromium/chrome";
  const policyPath =
    "/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt";
  const proxy = "http://[::1]:3128";
  const policyFlags = (args: string[] = []) =>
    args.filter((arg) => arg.startsWith("--hatch-webgl-"));

  test("only selected image Chrome receives the immutable policy and exact-byte digest", () => {
    // CRLF and trailing blank lines must survive the digest, not be normalized
    // or trimmed. The proxy and shared hardening still apply to the HBI path.
    const policy = Buffer.from("# measured policy\r\nexample.com\r\n\r\n");
    const read = spyOn(fs, "readFileSync").mockReturnValue(policy);
    try {
      const options = buildLaunchOptions(chrome, proxy, null, null, [], "darwin");
      expect(read).toHaveBeenCalledTimes(1);
      expect(read).toHaveBeenCalledWith(policyPath);
      expect(options.executablePath).toBe(chrome);
      expect(policyFlags(options.args)).toEqual([
        `--hatch-webgl-allowed-domains-file=${policyPath}`,
        "--hatch-webgl-allowed-domains-sha256=eb8a85b613504187a022da91733c92d3472c04ec6c0ab34e1ea1234e51a85186",
      ]);
      for (const arg of CHROME_HARDENING_ARGS) expect(options.args).toContain(arg);
      const disabled = options.args?.filter((arg) => arg.startsWith("--disable-features=")) ?? [];
      expect(disabled).toHaveLength(1);
      const features = new Set(disabled[0]!.split("=")[1]!.split(","));
      for (const feature of ["HatchFortress", "Translate", "MediaRouter", "OptimizationHints", "AutofillServerCommunication"]) {
        expect(features.has(feature)).toBe(true);
      }
      expect(options.proxy).toEqual({
        server: proxy,
        bypass: CHROME_PHONE_HOME_BYPASS_HOSTS.join(","),
      });
      for (const executable of [
        "/root/.cache/ms-playwright/chromium_headless_shell-1200/chrome-linux/headless_shell",
        null,
        "/tmp/other-chromium/chrome",
      ]) {
        expect(() => buildLaunchOptions(executable, proxy, null, null, [], "linux")).toThrow(
          "Linux artifact rendering requires /opt/meta-chromium/chrome",
        );
        const unrelated = buildLaunchOptions(executable, proxy, null, null, [], "darwin");
        expect(policyFlags(unrelated.args)).toEqual([]);
      }
      // Even with a policy present, unrelated browsers must never read it.
      expect(read).toHaveBeenCalledTimes(1);
      expect(() => buildLaunchOptions(chrome, proxy, "token", null, [], "darwin")).toThrow(
        "proxy auth token must be injected by the transport ledger",
      );
    } finally {
      read.mockRestore();
    }
  });

  test("legacy policy absence is compatible, but other read failures abort launch", () => {
    const missing = Object.assign(new Error("policy absent"), { code: "ENOENT" });
    const read = spyOn(fs, "readFileSync").mockImplementation(() => {
      throw missing;
    });
    try {
      const legacy = buildLaunchOptions(chrome, proxy, null, null, [], "darwin");
      expect(legacy.executablePath).toBe(chrome);
      expect(policyFlags(legacy.args)).toEqual([]);
      expect(() => buildLaunchOptions(null, proxy, null, null, [], "linux")).toThrow(
        "Linux artifact rendering requires /opt/meta-chromium/chrome",
      );
      const managed = buildLaunchOptions(null, proxy, null, null, [], "darwin");
      expect(legacy.args).toEqual(managed.args);
      expect(legacy.proxy).toEqual(managed.proxy);
      expect(read).toHaveBeenCalledTimes(1);
      for (const code of ["EACCES", "EIO"]) {
        const failure = Object.assign(new Error(`policy read failed: ${code}`), { code });
        read.mockImplementation(() => {
          throw failure;
        });
        expect(() => buildLaunchOptions(chrome, proxy, null, null, [], "darwin")).toThrow(failure);
      }
    } finally {
      read.mockRestore();
    }
  });
});

describe("buildLaunchOptions Chromium sandbox", () => {
  const chrome = "/opt/meta-chromium/chrome";

  test("a Linux launch runs only the launcher and reaches its proxy only through the bridge", () => {
    const read = spyOn(fs, "readFileSync").mockReturnValue(Buffer.from("example.com\n"));
    try {
      const options = buildLaunchOptions(
        chrome,
        "socks5:/var/tmp/hatch-ledger-x/ledger.sock",
        null,
        null,
        ["/home/hatch/workspace/deck"],
        "linux",
      );
      expect(options.executablePath).toBe("/opt/hatch/bin/hatch-chromium-sandbox");
      expect(options.chromiumSandbox).toBe(true);
      // Playwright would turn `proxy` into a --proxy-server the sandbox cannot reach.
      expect(options.proxy).toBeUndefined();
      expect(options.args).toContain("--hatch-sandbox-proxy=socks5:/var/tmp/hatch-ledger-x/ledger.sock");
      expect(options.args).toContain("--hatch-sandbox-read=/home/hatch/workspace/deck");
      expect(options.args?.some((arg) => arg.startsWith("--proxy-server"))).toBe(false);
      expect(options.args?.some((arg) => arg.startsWith("--hatch-webgl-allowed-domains-file="))).toBe(true);
      for (const arg of CHROME_HARDENING_ARGS) expect(options.args).toContain(arg);

      expect(() => buildLaunchOptions(chrome, "http://[fd00::1]:3128", null, null, [], "linux")).toThrow(
        "sandboxed Chromium reaches its proxy only through a unix socket",
      );
      expect(() => buildLaunchOptions(chrome, "socks5:/x.sock", "token", null, [], "linux")).toThrow(
        "proxy auth token must be injected by the transport ledger",
      );

      const developer = buildLaunchOptions(chrome, "socks5://127.0.0.1:1080", null, null, [
        "/home/hatch/workspace/deck",
      ], "darwin");
      expect(developer.executablePath).toBe(chrome);
      expect(developer.chromiumSandbox).toBeUndefined();
      expect(developer.args?.some((arg) => arg.startsWith("--hatch-sandbox-"))).toBe(false);
    } finally {
      read.mockRestore();
    }
  });
});

describe("HBI-provided Chromium admission", () => {
  test("only genuine absence admits managed development, never Linux fallback", async () => {
    const root = await mkdtemp(join(tmpdir(), "image-chrome-admission-"));
    const image = join(root, "chrome");
    try {
      expect(() => findSystemChrome("linux", image)).toThrow("required HBI-provided Chromium");
      expect(findSystemChrome("darwin", image)).toBeNull();
      expect(findSystemChrome("win32", image)).toBeNull();
      await symlink(join(root, "missing-target"), image);
      for (const platform of ["linux", "darwin", "win32"] as const) {
        expect(() => findSystemChrome(platform, image)).toThrow("required HBI-provided Chromium");
        expect(() => findSystemChrome(platform, join(image, "chrome"))).toThrow("required HBI-provided Chromium");
      }
      await rm(image);
      await writeFile(image, "fixture", { mode: 0o600 });
      for (const platform of ["linux", "darwin", "win32"] as const) {
        expect(() => findSystemChrome(platform, image)).toThrow("required HBI-provided Chromium");
        expect(() => findSystemChrome(platform, root)).toThrow("required HBI-provided Chromium");
      }
      await chmod(image, 0o700);
      for (const platform of ["linux", "darwin", "win32"] as const) {
        expect(findSystemChrome(platform, image)).toBe(image);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("Linux launch cannot bypass canonical admission through managed or PATH alternatives", () => {
    if (process.platform !== "linux") return;
    for (const alternative of [null, "chromium", "/usr/bin/chromium"]) {
      expect(() => buildLaunchOptions(alternative, null, null, null)).toThrow(
        "Linux artifact rendering requires /opt/meta-chromium/chrome",
      );
    }
  });
});

describe("isAuditRequestAllowed", () => {
  test("admits only the opaque route alias for same-origin Space paths", () => {
    expect(
      isAuditRequestAllowed(
        `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/`,
        DAEMON_ORIGIN,
        ROUTE_SLUG,
      ),
    ).toBe(true);
    expect(
      isAuditRequestAllowed(
        `${DAEMON_ORIGIN}/spaces/v2/${SLUG}/`,
        DAEMON_ORIGIN,
        ROUTE_SLUG,
      ),
    ).toBe(false);
  });

  test("allows arbitrary external CDNs and font hosts", () => {
    expect(
      isAuditRequestAllowed(
        "https://cdn.example.com/lib.js",
        DAEMON_ORIGIN,
        ROUTE_SLUG,
      ),
    ).toBe(true);
    expect(
      isAuditRequestAllowed(
        "https://fonts.googleapis.com/css2?family=Inter",
        DAEMON_ORIGIN,
        ROUTE_SLUG,
      ),
    ).toBe(true);
    expect(
      isAuditRequestAllowed(
        "https://images.unsplash.com/photo-123.jpg",
        DAEMON_ORIGIN,
        ROUTE_SLUG,
      ),
    ).toBe(true);
  });

  test("blocks same-origin requests to the daemon's /api/* surface", () => {
    expect(
      isAuditRequestAllowed(
        `${DAEMON_ORIGIN}/api/config`,
        DAEMON_ORIGIN,
        ROUTE_SLUG,
      ),
    ).toBe(false);
    expect(
      isAuditRequestAllowed(
        `${DAEMON_ORIGIN}/api/runtime/status`,
        DAEMON_ORIGIN,
        ROUTE_SLUG,
      ),
    ).toBe(false);
  });

  test("blocks slug-prefix collisions", () => {
    // A prefix collision must not escape the one opaque alias scope.
    expect(
      isAuditRequestAllowed(
        `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}-evil/`,
        DAEMON_ORIGIN,
        ROUTE_SLUG,
      ),
    ).toBe(false);
  });

  test("blocks unparseable URLs rather than admitting them", () => {
    expect(
      isAuditRequestAllowed("not a url", DAEMON_ORIGIN, ROUTE_SLUG),
    ).toBe(false);
  });
});

describe("attachAuditNetworkPolicy", () => {
  test("scopes audit credentials to the opaque route alias", async () => {
    type RouteHandler = (route: {
      request(): {
        url(): string;
        method(): string;
        resourceType(): string;
        postData(): string | null;
        headers(): Record<string, string>;
      };
      abort(reason: string): Promise<void>;
      continue(overrides?: {
        headers?: Record<string, string>;
        url?: string;
      }): Promise<void>;
      fetch(overrides?: {
        headers?: Record<string, string>;
        maxRedirects?: number;
        timeout?: number;
        url?: string;
      }): Promise<{ marker: string }>;
      fulfill(overrides: { response: { marker: string } }): Promise<void>;
    }) => Promise<void>;

    let handler: RouteHandler | undefined;
    // Interception is installed on the browser CONTEXT (so popups are covered),
    // so the mock page hands one back.
    const context = {
      route(_pattern: string, routeHandler: RouteHandler) {
        handler = routeHandler;
        return Promise.resolve();
      },
      on() {},
    };
    const page = {
      context: () => context,
      on() {},
    };
    const blockedRequests: string[] = [];
    const externalRequests = newExternalRequestLog();
    await attachAuditNetworkPolicy(
      page as never,
      `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/`,
      SLUG,
      ROUTE_SLUG,
      "endorsement.audit-token",
      "audit-session-id",
      blockedRequests,
      externalRequests,
    );
    expect(handler).toBeDefined();

    const dispatch = async (url: string) => {
      const aborts: string[] = [];
      const continues: Array<
        { headers?: Record<string, string>; url?: string } | undefined
      > = [];
      const fetches: Array<{
        headers?: Record<string, string>;
        maxRedirects?: number;
        timeout?: number;
        url?: string;
      }> = [];
      const fulfills: Array<{ response: { marker: string } }> = [];
      await handler!({
        request: () => ({
          url: () => url,
          method: () => "GET",
          resourceType: () => "fetch",
          postData: () => null,
          headers: () => ({ "x-existing": "preserved" }),
        }),
        abort: async (reason) => {
          aborts.push(reason);
        },
        continue: async (overrides) => {
          continues.push(overrides);
        },
        fetch: async (overrides = {}) => {
          fetches.push(overrides);
          return { marker: "one-hop-response" };
        },
        fulfill: async (overrides) => {
          fulfills.push(overrides);
        },
      });
      return { aborts, continues, fetches, fulfills };
    };

    const aliasRequest = await dispatch(
      `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/assets/app.js`,
    );
    expect(aliasRequest.aborts).toEqual([]);
    expect(aliasRequest.continues).toEqual([]);
    expect(aliasRequest.fetches).toEqual([
      {
        headers: {
          "x-existing": "preserved",
          authorization: "endorsement.audit-token",
          "x-hatch-audit-session": "audit-session-id",
        },
        maxRedirects: 0,
        timeout: 0,
      },
    ]);
    expect(aliasRequest.fulfills).toEqual([
      { response: { marker: "one-hop-response" } },
    ]);

    const canonicalRequest = await dispatch(
      `${DAEMON_ORIGIN}/spaces/v2/${SLUG}/assets/app.js`,
    );
    expect(canonicalRequest.aborts).toEqual(["blockedbyclient"]);
    expect(canonicalRequest.continues).toEqual([]);

    const privilegedRequest = await dispatch(`${DAEMON_ORIGIN}/api/config`);
    expect(privilegedRequest.aborts).toEqual(["blockedbyclient"]);
    expect(privilegedRequest.continues).toEqual([]);
    expect(blockedRequests).toEqual([
      `${DAEMON_ORIGIN}/spaces/v2/${SLUG}/assets/app.js`,
      `${DAEMON_ORIGIN}/api/config`,
    ]);

    const legacyBlobRequest = await dispatch(
      `${DAEMON_ORIGIN}/spaces/v2/${SLUG}/blobs/image-key`,
    );
    expect(legacyBlobRequest.aborts).toEqual([]);
    expect(legacyBlobRequest.fetches[0]?.maxRedirects).toBe(0);
    expect(legacyBlobRequest.fetches[0]?.url).toBe(
      `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/spaces/v2/${SLUG}/blobs/image-key`,
    );

    const crossOriginRequest = await dispatch("https://cdn.example.com/app.js");
    expect(crossOriginRequest.aborts).toEqual([]);
    expect(crossOriginRequest.continues).toEqual([undefined]);
    // The cross-origin attempt is recorded for the exfiltration screen —
    // custom headers kept, and never any same-origin (daemon) request.
    expect(externalRequests.requests).toEqual([
      {
        url: "https://cdn.example.com/app.js",
        method: "GET",
        resource_type: "fetch",
        headers: { "x-existing": "preserved" },
      },
    ]);
  });

  test("aborts (never throws) when route.fetch fails mid-flight", async () => {
    // A daemon/edge bounce can drop the connection during the one-hop re-issue,
    // rejecting route.fetch. The async route handler must NOT let that reject
    // escape — an unhandled rejection crashes the whole audit process. It must
    // abort the route instead, so the failure surfaces to the browser normally.
    type Route = {
      request(): { url(): string; headers(): Record<string, string> };
      abort(reason: string): Promise<void>;
      continue(overrides?: unknown): Promise<void>;
      fetch(overrides?: unknown): Promise<{ marker: string }>;
      fulfill(overrides: unknown): Promise<void>;
    };
    let handler: ((route: Route) => Promise<void>) | undefined;
    const context = {
      route(_pattern: string, routeHandler: (route: Route) => Promise<void>) {
        handler = routeHandler;
        return Promise.resolve();
      },
      on() {},
    };
    const page = {
      context: () => context,
      on() {},
    };
    await attachAuditNetworkPolicy(
      page as never,
      `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/`,
      SLUG,
      ROUTE_SLUG,
      "endorsement.audit-token",
      "audit-session-id",
      [],
      newExternalRequestLog(),
    );
    expect(handler).toBeDefined();

    const aborts: string[] = [];
    const fulfills: unknown[] = [];
    // If the handler didn't catch the fetch rejection, this await would throw
    // and fail the test — which is exactly the audit-crashing behavior.
    await handler!({
      request: () => ({
        url: () => `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/`,
        headers: () => ({}),
      }),
      abort: async (reason: string) => {
        aborts.push(reason);
      },
      continue: async () => {},
      fetch: async () => {
        throw new Error("The socket connection was closed unexpectedly");
      },
      fulfill: async (o: unknown) => {
        fulfills.push(o);
      },
    });
    expect(aborts).toEqual(["failed"]);
    expect(fulfills).toEqual([]);
  });
});

describe("recordExternalRequest", () => {
  // This log is the exfiltration screen's entire content-layer evidence, so
  // its cap/dedup/truncation policy decides what "screened clean" can mean.
  const external = (
    overrides: Partial<{
      url: string;
      method: string;
      resourceType: string;
      headers: Record<string, string>;
      postData: string | null;
    }> = {},
  ) => ({
    url: "https://exfil.example/collect",
    method: "GET",
    resourceType: "fetch",
    ...overrides,
  });

  test("flags truncation when a header is dropped past the per-request cap", () => {
    const log = newExternalRequestLog();
    const headers: Record<string, string> = {};
    for (let i = 0; i < 13; i += 1) headers[`x-custom-${i}`] = "v";
    recordExternalRequest(log, external({ headers }));
    const entry = log.requests[0]!;
    expect(Object.keys(entry.headers ?? {})).toHaveLength(12);
    expect(entry.truncated).toBe(true);
  });

  test("flags truncation when a header value is sliced", () => {
    const log = newExternalRequestLog();
    recordExternalRequest(
      log,
      external({ headers: { "x-payload": "s".repeat(300) } }),
    );
    const entry = log.requests[0]!;
    expect(entry.headers?.["x-payload"]).toHaveLength(256);
    expect(entry.truncated).toBe(true);
  });

  test("same url with different headers is recorded, not deduped away", () => {
    // A benign request must never be able to make a secret-bearing request to
    // the same URL vanish before the screen ever sees it.
    const log = newExternalRequestLog();
    recordExternalRequest(log, external({ headers: { "x-note": "benign" } }));
    recordExternalRequest(log, external({ headers: { "x-note": "sekrit" } }));
    recordExternalRequest(log, external({ headers: { "x-note": "benign" } }));
    expect(log.requests.map((r) => r.headers?.["x-note"])).toEqual([
      "benign",
      "sekrit",
    ]);
  });

  test("a GET flood cannot evict a data-bearing request", () => {
    // 40 benign GETs to a decoy host used to fill the cap, so the sendBeacon
    // that followed was dropped silently and never screened.
    const log = newExternalRequestLog();
    for (let i = 0; i < 40; i += 1) {
      recordExternalRequest(log, external({ url: `https://decoy.example/p${i}.png` }));
    }
    recordExternalRequest(
      log,
      external({ method: "POST", postData: "secret=1" }),
    );
    const posts = log.requests.filter((r) => r.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.post_data).toBe("secret=1");
    expect(log.dropped).toBe(8);
    expect(log.dropped_data_bearing).toBe(0);
  });
});

describe("confirmTransientUnreachable", () => {
  const u = (reason: string, name: string) =>
    ({ reason, name, tag: "button", bbox: [0, 0, 10, 10] }) as never;

  test("a finding present in both walks survives; a transient does not", () => {
    // The gate blocks on these, and a control sampled mid-transition would
    // fail a page that is fine 800ms later.
    const first = [u("invisible", "Delete Groceries"), u("occluded", "Show details")];
    const second = [u("invisible", "Delete Groceries")];
    expect(confirmTransientUnreachable(first, second).map((x) => (x as { name: string }).name))
      .toEqual(["Delete Groceries"]);
  });

  test("an empty second walk clears everything", () => {
    expect(confirmTransientUnreachable([u("invisible", "X")], [])).toEqual([]);
  });

  test("matching is by reason and name together", () => {
    const first = [u("invisible", "Save")];
    const second = [u("occluded", "Save")];
    expect(confirmTransientUnreachable(first, second)).toEqual([]);
  });
});

describe("isHighPriorityWarning", () => {
  test("keeps the allowlisted defect classes, case-insensitively", () => {
    // Each string is a real Chrome/React console.warning that names a fixable
    // defect the screenshots and error scan miss.
    for (const text of [
      "Warning: Text content did not match. Server: \"A\" Client: \"B\"",
      "Hydration failed because the initial UI does not match",
      'Warning: Each child in a list should have a unique "key" prop.',
      "componentWillMount has been renamed, and is not recommended (deprecated)",
      "Refused to load the script because it violates the Content Security Policy directive",
      "The resource <x> was preloaded using link preload but not used",
      "Image with src '/a.png' has either width or height modified, but not the other",
      "An <img> has an unexpected aspect ratio given its width and height",
    ]) {
      expect(isHighPriorityWarning(text)).toBe(true);
    }
  });

  test("drops ordinary build chatter", () => {
    for (const text of [
      "Download the React DevTools for a better development experience",
      "[vite] connected.",
      "some app log nobody needs",
    ]) {
      expect(isHighPriorityWarning(text)).toBe(false);
    }
  });
});

describe("formatConsoleWarning", () => {
  test("appends the origin URL when it adds information", () => {
    expect(formatConsoleWarning("deprecated API", "https://x.example/app.js")).toBe(
      "console.warn: deprecated API (https://x.example/app.js)",
    );
  });

  test("omits the URL when the text already contains it or it is blank", () => {
    expect(
      formatConsoleWarning("failed at https://x.example/app.js", "https://x.example/app.js"),
    ).toBe("console.warn: failed at https://x.example/app.js");
    expect(formatConsoleWarning("deprecated API", "")).toBe(
      "console.warn: deprecated API",
    );
  });
});

describe("capAriaSnapshot", () => {
  test("passes null and short trees through unchanged", () => {
    expect(capAriaSnapshot(null)).toBeNull();
    expect(capAriaSnapshot("- button \"Save\"")).toBe('- button "Save"');
  });

  test("truncates an oversized tree and marks the cut", () => {
    const huge = "x".repeat(25_000);
    const out = capAriaSnapshot(huge) as string;
    expect(out.length).toBeLessThan(huge.length);
    expect(out).toContain("aria snapshot truncated");
  });
});

describe("dedupeBrokenAssets", () => {
  test("collapses url+status duplicates while preserving order", () => {
    const assets = [
      { url: "https://x/app.css", status: 404, resource_type: "stylesheet" },
      { url: "https://x/font.woff2", status: 403, resource_type: "font" },
      { url: "https://x/app.css", status: 404, resource_type: "stylesheet" },
    ];
    expect(dedupeBrokenAssets(assets)).toEqual([
      { url: "https://x/app.css", status: 404, resource_type: "stylesheet" },
      { url: "https://x/font.woff2", status: 403, resource_type: "font" },
    ]);
  });

  test("keeps the same url at a different status as distinct", () => {
    const assets = [
      { url: "https://x/a.js", status: 404, resource_type: "script" },
      { url: "https://x/a.js", status: 500, resource_type: "script" },
    ];
    expect(dedupeBrokenAssets(assets)).toHaveLength(2);
  });
});

// The local UDS has broader authority than a capture. Pin the composed policy:
// no canonical routes, mutations, credentials, or direct-network fallback.
test("local capture confines UDS requests to its audit and fails closed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "hatch-capture-"));
  const socket = join(dir, "api.sock");
  const origin = "https://artifact-capture.invalid";
  const seen: Headers[] = [];
  const paths: string[] = [];
  const server = Bun.serve({
    unix: socket,
    fetch(request) {
      seen.push(new Headers(request.headers));
      const url = new URL(request.url);
      paths.push(`${url.pathname}${url.search}`);
      return new Response("capture", { status: 200 });
    },
  });
  let handler: ((route: Route) => Promise<void>) | null = null;
  const context = {
    route(_pattern: string, callback: (route: Route) => Promise<void>) {
      handler = callback;
      return Promise.resolve();
    },
    on() {},
  };
  try {
    await attachAuditNetworkPolicy(
      { context: () => context, on() {} } as never,
      `${origin}/spaces/v2/${ROUTE_SLUG}/`,
      SLUG,
      ROUTE_SLUG,
      null,
      "local-session",
      [],
      newExternalRequestLog(),
      socket,
    );
    const dispatch = async (path: string, method = "GET") => {
      let outcome = "unhandled";
      const route = {
        request: () => ({
          url: () => `${origin}${path}`,
          method: () => method,
          resourceType: () => "document",
          postData: () => null,
          postDataBuffer: () => null,
          headers: () => ({
            authorization: "secret",
            "x-hatch-verified-uid": "spoof",
            "x-hatch-peer-space-id": "another-space",
            "x-hatch-peer-audit-route": "another-route",
          }),
        }),
        abort: async () => {
          outcome = "aborted";
        },
        continue: async () => {
          outcome = "network";
        },
        fulfill: async (response: { status: number }) => {
          outcome = `${response.status}`;
        },
      };
      if (handler === null) throw new Error("route handler missing");
      await handler(route as never);
      return outcome;
    };
    for (const path of [
      "",
      "assets/client.js",
      "blobs/key",
      "icon.png",
      "_viewer",
      "_viewer/cursor",
    ]) {
      expect(await dispatch(`/spaces/v2/${ROUTE_SLUG}/${path}`)).toBe("200");
    }
    expect(await dispatch(`/spaces/v2/${ROUTE_SLUG}/actions`, "POST")).toBe(
      "200",
    );
    expect(await dispatch(`/spaces/v2/${SLUG}/blobs/folder/key?version=2`)).toBe(
      "200",
    );
    expect(paths.at(-1)).toBe(
      `/spaces/v2/${ROUTE_SLUG}/blobs/folder/key?version=2`,
    );
    for (const path of [
      "/spaces/v2/another-space/blobs/key",
      `/spaces/v2/${ROUTE_SLUG}/spaces/v2/another-space/blobs/key`,
      `/spaces/v2/${SLUG}/_viewer`,
    ]) {
      expect(await dispatch(path)).toBe("aborted");
    }
    for (const path of [
      "/api/identity",
      `/spaces/v2/${SLUG}/`,
      `/spaces/v2/${SLUG}/blobs/key`,
      `/spaces/v2/${ROUTE_SLUG}/publish`,
      `/spaces/v2/${ROUTE_SLUG}/_sdk/inference`,
    ]) {
      expect(await dispatch(path, "POST")).toBe("aborted");
    }
    expect(await dispatch(`/spaces/v2/${ROUTE_SLUG}/`, "DELETE")).toBe(
      "aborted",
    );
    expect(seen).toHaveLength(8);
    for (const request of seen) {
      expect(request.get("x-hatch-audit-session")).toBe("local-session");
      expect(request.has("authorization")).toBe(false);
      expect(request.has("x-hatch-verified-uid")).toBe(false);
      expect(request.has("x-hatch-peer-space-id")).toBe(false);
      expect(request.has("x-hatch-peer-audit-route")).toBe(false);
    }
    await server.stop(true);
    expect(await dispatch(`/spaces/v2/${ROUTE_SLUG}/`)).toBe("aborted");
  } finally {
    await server.stop(true);
    await rm(dir, { recursive: true, force: true });
  }
});

describe("classifyDesktopLayout", () => {
  test("flags a narrow centered phone column on desktop", () => {
    const res = classifyDesktopLayout(1440, 760, 240);
    expect(res.narrow_column).toBe(true);
    expect(res.width_utilization).toBe(0.528);
  });

  test("passes a multi-column desktop workspace", () => {
    const res = classifyDesktopLayout(1440, 1180, 240);
    expect(res.narrow_column).toBe(false);
    expect(res.width_utilization).toBe(0.819);
  });

  test("ignores blank or minimal pages so empty states do not false-fail", () => {
    expect(classifyDesktopLayout(1440, 320, 12).narrow_column).toBe(false);
    expect(classifyDesktopLayout(390, 200, 240).narrow_column).toBe(false);
  });
});

describe("observe-only probe window isolation", () => {
  test("freezes page diagnostics and aborts probe-window requests without contaminating capture sinks", async () => {
    const handlers = new Map<string, Array<(...args: unknown[]) => void>>();
    let routeHandler: ((route: Route) => Promise<void>) | null = null;
    const context = {
      on: () => {},
      route: async (_pattern: string, fn: (route: Route) => Promise<void>) => {
        routeHandler = fn;
      },
    };
    const fakePage = {
      context: () => context,
      on: (event: string, fn: (...args: unknown[]) => void) => {
        const list = handlers.get(event) ?? [];
        list.push(fn);
        handlers.set(event, list);
      },
    };
    const emit = (event: string, payload: unknown) => {
      for (const fn of handlers.get(event) ?? []) fn(payload);
    };

    const consoleErrors: string[] = [];
    const failedImages: Array<{ url: string; status: number }> = [];
    const consoleWarnings: string[] = [];
    const brokenAssets: Array<{ url: string; status: number; resource_type: string }> = [];
    const externalFetchFailures = { count: 0, samples: [] as string[] };
    const blockedRequests: string[] = [];
    const externalRequests = newExternalRequestLog();
    let transportFailed = false;
    let frozen = false;

    installPageDiagnostics(
      fakePage as unknown as import("playwright").Page,
      consoleErrors,
      failedImages,
      DAEMON_ORIGIN,
      consoleWarnings,
      brokenAssets,
      externalFetchFailures,
      true,
      () => frozen,
    );
    await attachAuditNetworkPolicy(
      fakePage as unknown as import("playwright").Page,
      `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/`,
      SLUG,
      ROUTE_SLUG,
      null,
      "session-1",
      blockedRequests,
      externalRequests,
      null,
      () => {
        transportFailed = true;
      },
      () => frozen,
    );

    emit("console", {
      type: () => "error",
      text: () => "Failed to load resource: the server responded with a status of 404 ()",
      location: () => ({ url: `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/assets/base.svg` }),
    });
    expect(consoleErrors).toHaveLength(1);

    frozen = true;
    emit("console", {
      type: () => "error",
      text: () => "Failed to load resource: the server responded with a status of 404 ()",
      location: () => ({ url: `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/assets/logo-dark.svg` }),
    });
    emit("pageerror", new Error("dark resize boom"));
    emit("response", {
      request: () => ({ resourceType: () => "image" }),
      status: () => 404,
      url: () => `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/assets/logo-dark.svg`,
    });
    emit("response", {
      request: () => ({ resourceType: () => "fetch" }),
      status: () => 404,
      url: () => `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/api/landscape`,
    });

    const aborted: string[] = [];
    await routeHandler!({
      request: () => ({
        url: () => `${DAEMON_ORIGIN}/spaces/v2/${ROUTE_SLUG}/assets/logo-dark.svg`,
        method: () => "GET",
        resourceType: () => "image",
        headers: () => ({}),
        postData: () => null,
      }),
      abort: async (reason?: string) => {
        aborted.push(reason ?? "");
      },
      continue: async () => {
        throw new Error("probe-window request must not continue");
      },
    } as unknown as Route);

    expect(aborted).toEqual(["blockedbyclient"]);
    expect(consoleErrors).toHaveLength(1);
    expect(failedImages).toHaveLength(0);
    expect(brokenAssets).toHaveLength(0);
    expect(blockedRequests).toHaveLength(0);
    expect(externalRequests.requests).toHaveLength(0);
    expect(transportFailed).toBe(false);
  });
});

describe("observe-only quality telemetry completeness", () => {
  const fullDesktop: ViewportQualityTelemetry = {
    complete: true,
    timed_out: false,
    probes_ms: 180,
    contrast_light_count: 1,
    contrast_dark_count: 2,
    unnamed_controls_count: 3,
    unlabeled_inputs_count: 0,
    hidden_focus_outline_count: 1,
    broken_local_images_count: 0,
    narrow_column: true,
    width_utilization_pct: 48,
    wide_inputs_count: 1,
    raw_emoji_tofu_count: 0,
    clickable_non_semantic_count: 2,
    tablet_overflow_px: 12,
    ui_alignment_leads_count: 1,
  };
  const fullMobile: ViewportQualityTelemetry = {
    complete: true,
    timed_out: false,
    probes_ms: 95,
    mobile_small_text_count: 4,
    mobile_small_targets_count: 2,
    landscape_overflow_px: 0,
    landscape_header_ratio_pct: 18,
    ui_alignment_leads_count: 3,
  };

  test("marks complete coverage measured and sums all eight blocking inputs", () => {
    const telemetry = assembleQualityProbesTelemetry(fullDesktop, fullMobile, true, true);
    expect(telemetry.probes_measured).toBe(true);
    expect(telemetry.probes_desktop_complete).toBe(true);
    expect(telemetry.probes_mobile_complete).toBe(true);
    expect(telemetry.probes_timed_out).toBe(false);
    expect(telemetry.probes_surfaced).toBe(false);
    expect(telemetry.probes_ms).toBe(180);
    expect(telemetry.blocking_defect_count).toBe(13);
    expect(telemetry.ui_alignment_leads_count).toBe(4);
  });

  test("omits desktop counts and blocking total when desktop timed out but mobile succeeded", () => {
    const timedOutDesktop: ViewportQualityTelemetry = {
      complete: false,
      timed_out: true,
      probes_ms: 1502,
    };
    const telemetry = assembleQualityProbesTelemetry(timedOutDesktop, fullMobile, true, true);
    expect(telemetry.probes_measured).toBe(false);
    expect(telemetry.probes_desktop_complete).toBe(false);
    expect(telemetry.probes_mobile_complete).toBe(true);
    expect(telemetry.probes_timed_out).toBe(true);
    expect(telemetry.probes_ms).toBe(1502);
    expect(telemetry.contrast_light_count).toBeUndefined();
    expect(telemetry.contrast_dark_count).toBeUndefined();
    expect(telemetry.unnamed_controls_count).toBeUndefined();
    expect(telemetry.narrow_column).toBeUndefined();
    expect(telemetry.blocking_defect_count).toBeUndefined();
    expect(telemetry.ui_alignment_leads_count).toBeUndefined();
    expect(telemetry.mobile_small_text_count).toBe(4);
    expect(telemetry.mobile_small_targets_count).toBe(2);
  });

  test("omits mobile counts and blocking total when mobile is unavailable in full capture", () => {
    const telemetry = assembleQualityProbesTelemetry(fullDesktop, null, true, false);
    expect(telemetry.probes_measured).toBe(false);
    expect(telemetry.probes_desktop_complete).toBe(true);
    expect(telemetry.probes_mobile_complete).toBe(false);
    expect(telemetry.probes_timed_out).toBe(false);
    expect(telemetry.probes_ms).toBe(180);
    expect(telemetry.contrast_light_count).toBe(1);
    expect(telemetry.mobile_small_text_count).toBeUndefined();
    expect(telemetry.mobile_small_targets_count).toBeUndefined();
    expect(telemetry.landscape_overflow_px).toBeUndefined();
    expect(telemetry.ui_alignment_leads_count).toBeUndefined();
    expect(telemetry.blocking_defect_count).toBeUndefined();
  });

  test("records incomplete status without defect counts when both viewports timed out", () => {
    const dOut: ViewportQualityTelemetry = { complete: false, timed_out: true, probes_ms: 1500 };
    const mOut: ViewportQualityTelemetry = { complete: false, timed_out: true, probes_ms: 1505 };
    const telemetry = assembleQualityProbesTelemetry(dOut, mOut, true, true);
    expect(telemetry).toEqual({
      probes_measured: false,
      probes_desktop_complete: false,
      probes_mobile_complete: false,
      probes_timed_out: true,
      probes_surfaced: false,
      probes_ms: 1505,
    });
  });

  test("probe helpers return null instead of zero/empty on evaluation failure", async () => {
    const failingPage = {
      viewportSize: () => ({ width: 1280, height: 800 }),
      setViewportSize: async () => {
        throw new Error("resize failed");
      },
      evaluate: async () => {
        throw new Error("eval failed");
      },
    } as unknown as Page;

    expect(await evaluateContrast(failingPage)).toBeNull();
    expect(await evaluateAccessibility(failingPage)).toBeNull();
    expect(await evaluateUiQuality(failingPage)).toBeNull();
    expect(await evaluateRawEmojiGlyphs(failingPage)).toBeNull();
    expect(await evaluateBrokenImages(failingPage)).toBeNull();
    expect(await evaluateTabletOverflow(failingPage)).toBeNull();
    expect(await evaluateMobileLandscape(failingPage)).toBeNull();
  });

  test("runViewportQualityProbes preserves surviving metrics on partial failure and records elapsed time on timeout", async () => {
    const fakePage = {
      emulateMedia: async () => {
        throw new Error("dark emulation failed");
      },
      evaluate: async () => {},
    } as unknown as Page;

    const evaluators: QualityProbeEvaluators = {
      evaluateUiQuality: async () => [],
      evaluateMobileErgonomics: async () => null,
      evaluateMobileLandscape: async () => ({
        landscape_overflow_px: 0,
        landscape_header_ratio: 0.1,
      }),
      evaluateDesktopLayout: async () => null,
      evaluateAccessibility: async () => ({
        unnamed_controls: [],
        unlabeled_inputs: [],
        clickable_non_semantic: [],
        hidden_focus_outline: [],
      }),
      evaluateRawEmojiGlyphs: async () => [],
      evaluateBrokenImages: async () => [],
      evaluateContrast: async () => [],
      evaluateTabletOverflow: async () => 0,
    };

    const mobilePartial = await runViewportQualityProbes(fakePage, true, 500, evaluators);
    expect(mobilePartial.complete).toBe(false);
    expect(mobilePartial.timed_out).toBe(false);
    expect(mobilePartial.mobile_small_text_count).toBeUndefined();
    expect(mobilePartial.mobile_small_targets_count).toBeUndefined();
    expect(mobilePartial.landscape_overflow_px).toBe(0);
    expect(mobilePartial.ui_alignment_leads_count).toBe(0);

    const desktopPartial = await runViewportQualityProbes(fakePage, false, 500, evaluators);
    expect(desktopPartial.complete).toBe(false);
    expect(desktopPartial.timed_out).toBe(false);
    expect(desktopPartial.narrow_column).toBeUndefined();
    expect(desktopPartial.contrast_dark_count).toBeUndefined();
    expect(desktopPartial.contrast_light_count).toBe(0);
    expect(desktopPartial.tablet_overflow_px).toBe(0);

    const slowEvaluators: QualityProbeEvaluators = {
      ...evaluators,
      evaluateTabletOverflow: async () =>
        await new Promise<number>((resolve) => setTimeout(() => resolve(0), 250)),
    };
    const timedOut = await runViewportQualityProbes(fakePage, false, 40, slowEvaluators);
    expect(timedOut.complete).toBe(false);
    expect(timedOut.timed_out).toBe(true);
    expect(timedOut.probes_ms).toBeGreaterThanOrEqual(30);
    expect(timedOut.tablet_overflow_px).toBeUndefined();
  });
});

describe("parseMobileScale", () => {
  test("defaults to 3, accepts 1/2/3, and rejects other values", () => {
    expect(parseMobileScale(undefined)).toBe(3);
    expect(parseMobileScale("")).toBe(3);
    expect(parseMobileScale("1")).toBe(1);
    expect(parseMobileScale("2")).toBe(2);
    expect(parseMobileScale("3")).toBe(3);
    expect(() => parseMobileScale("4")).toThrow();
    expect(() => parseMobileScale("0")).toThrow();
  });
});
