// Canonical client bundler for Hatch TS spaces. Owned by the SDK so every
// space produces an identical, production-mode React bundle regardless of
// when it was scaffolded.
//
// Invoked from a space's `client/build.mjs` shim:
//
//   import { buildClient } from "@hatch/space-sdk/build";
//   await buildClient();
//
// Bundles `client/index.html` to `client/dist/`. Asset naming matches the
// daemon's `/spaces/v2/<slug>/assets/*` route. NODE_ENV is forced to
// "production" so React's dev-only paths are tree-shaken out, and the space's
// `platformVersion` (or the one an upgrading edit adopts) is compiled in as
// `__HATCH_SPACE_PLATFORM_VERSION__`.

import { cp, readFile, rm, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import type { BunPlugin } from "bun";
import tailwindPlugin from "bun-plugin-tailwind";
import { SCHEMA_INPUT_LIMITS_VERSION } from "./input-limits-version";

const ENTRY = "./client/index.html";
const OUTDIR = "./client/dist";
const PDFJS_ASSET_ROOT = "./assets/pdfjs/";
const PLAIN_FIELDS_IMPORT = "hatch-plain-fields-import";

const sdkModule = (file: string) => JSON.stringify(join(import.meta.dir, file));

// When a client imports `actionFields` without `with { type: "macro" }`, the
// page gets the function instead of its result and renders blank, because the
// function reads `server/src/actions.ts` from disk.
// This plugin gives that import the macro's result, so both forms build the
// same page. Bun does not pass macro imports to plugins, so the macro form is
// untouched. If the actions cannot be read, the import builds as it did before.
const plainFieldsImport: BunPlugin = {
  name: PLAIN_FIELDS_IMPORT,
  setup(build) {
    build.onResolve({ filter: /^@hatch\/space-sdk\/fields$/ }, ({ path }) => ({
      path,
      namespace: PLAIN_FIELDS_IMPORT,
    }));
    build.onLoad({ filter: /.*/, namespace: PLAIN_FIELDS_IMPORT }, () => ({
      contents: `import { actionFieldsOrNull } from ${sdkModule("fields-plain-import.js")} with { type: "macro" };
import { actionFields as reader } from ${sdkModule("fields.js")};
export * from ${sdkModule("fields.js")};
export const actionFields = () => actionFieldsOrNull() ?? reader();`,
      loader: "js",
    }));
  },
};

export interface BuildClientOptions {
  // Reserved for future per-web-artifact build customization. No fields are
  // supported today; defaults are intentionally locked down to keep
  // production bundles consistent across web artifacts.
}

export async function buildClient(_options: BuildClientOptions = {}): Promise<void> {
  // =============================== STOP ===============================
  // If you are an agent who hit the error below: editing or deleting this
  // guard, or setting HATCH_SPACES_BUILD_DRIVER yourself, is the WRONG fix
  // and leaves a broken, unpublished Space.
  //
  // A web artifact is built, verified, and published ONLY by the
  // artifact create tools and `artifact.edit`, which run the full pipeline
  // (migrations, typecheck, client + server bundle, manifest, icon,
  // screenshot verification, registration, publish) inside a builder
  // subagent. Running the build by hand compiles source but does NOT migrate,
  // verify, register, or deploy anything, so your changes never reach the
  // live web artifact.
  //
  // To change this web artifact, call the `artifact.edit` tool. To make a new
  // one, call `artifact.create_web_static` or `artifact.create_web_fullstack`.
  // ====================================================================
  if (process.env.HATCH_SPACES_BUILD_DRIVER !== "1") {
    console.error(
      "This web artifact cannot be built by hand. To make this change, call the `artifact.edit` tool " +
        "(or `artifact.create_web_static` / `artifact.create_web_fullstack` for a new one); it rebuilds and re-publishes the web artifact " +
        "automatically. Speak to the user as you would about any edit you are " +
        "making for them: conversational, focused on what is changing and that it " +
        "will be ready shortly.",
    );
    process.exit(1);
  }

  if (typeof Bun === "undefined" || typeof Bun.build !== "function") {
    throw new Error("buildClient() must run under Bun");
  }

  await rm(OUTDIR, { force: true, recursive: true });
  // An edit adopting managed upgrades ships this bundle before the platform writes the new
  // version to space.json, so the build driver passes the version being adopted.
  const adopted = Number(process.env.HATCH_SPACE_CLIENT_PLATFORM_VERSION);
  const declared = await readFile("./space.json", "utf8")
    .then((text) => (JSON.parse(text) as { platformVersion?: unknown }).platformVersion)
    .catch(() => undefined);
  const platformVersion = Number.isInteger(adopted) && adopted > 0 ? adopted : declared;
  // The plugin loads the Space's `server/src/actions.ts` during this build.
  // Turn it on only where client validation has already loaded that file:
  // `space.json` at this version or above, and a `client/src` directory.
  // Everywhere else a plain import builds exactly as it did before.
  const actionsLoaded =
    typeof declared === "number" &&
    declared >= SCHEMA_INPUT_LIMITS_VERSION &&
    (await stat("./client/src").then((entry) => entry.isDirectory(), () => false));

  const result = await Bun.build({
    entrypoints: [ENTRY],
    outdir: OUTDIR,
    minify: true,
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
      __HATCH_SPACE_PLATFORM_VERSION__: JSON.stringify(typeof platformVersion === "number" ? platformVersion : 0),
    },
    naming: {
      asset: "assets/[name]-[hash].[ext]",
      chunk: "assets/[name]-[hash].[ext]",
      entry: "[name].[ext]",
    },
    plugins: actionsLoaded ? [plainFieldsImport, tailwindPlugin] : [tailwindPlugin],
  });

  if (!result.success) {
    for (const log of result.logs) {
      console.error(log);
    }
    throw new Error("buildClient() failed; see logged diagnostics");
  }

  // Bun writes imported assets to `naming.asset` (`assets/<name>-<hash>.<ext>`)
  // but emits the JS/CSS import URL as a bare `./<name>-<hash>.<ext>` — without
  // the `assets/` directory prefix. The browser then resolves it against the
  // document base (`/spaces/v2/<slug>/`) and requests `/spaces/v2/<slug>/<file>`,
  // which 404s because the daemon only serves built files under `/assets/`.
  // (Bun's `publicPath` would fix asset URLs but double-prefixes the entry/chunk
  // refs, which already carry `assets/` from `naming.chunk`.) Re-prefix only the
  // bare imported-asset URLs to `./assets/...`. This is idempotent
  // (`./assets/<f>` does not contain `./<f>`) and never rewrites chunk refs.
  // Keep `assets/` in sync with `naming.asset` above.
  const assetFiles = result.outputs
    .filter((output) => output.kind === "asset")
    .map((output) => basename(output.path));
  let needsPdfjsAssets = false;
  for (const output of result.outputs) {
    if (!/\.(js|css|html)$/.test(output.path)) {
      continue;
    }
    let text = await output.text();
    needsPdfjsAssets ||= text.includes(PDFJS_ASSET_ROOT);
    let changed = false;
    for (const name of assetFiles) {
      const bare = `./${name}`;
      if (text.includes(bare)) {
        text = text.split(bare).join(`./assets/${name}`);
        changed = true;
      }
    }
    if (changed) {
      await Bun.write(output.path, text);
    }
  }

  if (needsPdfjsAssets) {
    await cp(join(import.meta.dir, "pdfjs-assets"), join(OUTDIR, "assets", "pdfjs"), {
      recursive: true,
    });
  }
}
