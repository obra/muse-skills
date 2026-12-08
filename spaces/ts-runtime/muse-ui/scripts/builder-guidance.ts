/** (c) Meta Platforms, Inc. and affiliates. Confidential and proprietary. */
// Writes GUIDANCE.md, the Muse builder's component reference, from the
// components' own docs, so the guidance lives beside the code it describes.
// The package ships it, and the Muse builder prompt names the components and
// tells the builder to read it.
//
// - the package note is the `@guidance` block at the top of src/index.ts;
// - each component exported from src/index.ts gives its `@guidance` and
//   `@category` tags, on the exported function or, for a component with
//   parts (`Object.assign(Root, { Item })`), on its root function;
// - its props are the ones its props type declares in this package (native
//   element props, `className` and `aria-*` are left out), optional ones
//   marked `?`; a part's props follow its parent's note.
//
//   bun scripts/builder-guidance.ts          rewrite GUIDANCE.md
//   bun scripts/builder-guidance.ts --check  fail if GUIDANCE.md is stale
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = join(PACKAGE_DIR, "src");
const REPO_ROOT = resolve(PACKAGE_DIR, "../../../../..");
const GUIDANCE = join(PACKAGE_DIR, "GUIDANCE.md");

/** The order the reference groups components in; every `@category` must be one of these. */
const CATEGORIES = ["Actions", "Navigation", "Forms", "Structure", "Overlays", "Display"] as const;

type Entry = { name: string; category: string; guidance: string; props: string[]; parts: Part[] };
type Part = { name: string; props: string[]; guidance: string | null };

function fail(message: string): never {
  console.error(`builder-guidance: ${message}`);
  process.exit(1);
}

function tagText(node: ts.Node, tag: string): string | null {
  const found = ts.getJSDocTags(node).find((t) => t.tagName.text === tag);
  if (found == null) return null;
  const text = ts.getTextOfJSDocComment(found.comment) ?? "";
  return text.replace(/\s*\n\s*/g, " ").trim() || null;
}

function main(): void {
  const config = ts.getParsedCommandLineOfConfigFile(join(PACKAGE_DIR, "tsconfig.json"), {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => fail(ts.flattenDiagnosticMessageText(d.messageText, "\n")),
  });
  if (config == null) fail("cannot read tsconfig.json");
  const program = ts.createProgram({ rootNames: config.fileNames, options: config.options });
  const checker = program.getTypeChecker();
  const index = program.getSourceFile(join(SRC_DIR, "index.ts")) ?? fail("no src/index.ts");

  const intro = /^\/\*\*[^]*?\*\//m.exec(index.text.slice(index.text.indexOf("*/") + 2));
  const introText = intro == null ? null : packageNote(intro[0]);
  if (introText == null) fail("src/index.ts needs a /** @guidance ... */ block after the copyright line");

  const moduleSymbol = checker.getSymbolAtLocation(index) ?? fail("src/index.ts has no exports");
  const entries: Entry[] = [];
  for (const exported of checker.getExportsOfModule(moduleSymbol)) {
    const symbol = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
    if (!(symbol.flags & ts.SymbolFlags.Value)) continue;
    const declaration = symbol.valueDeclaration ?? fail(`${exported.name} has no declaration`);
    entries.push(entryOf(checker, exported.name, declaration));
  }
  const text = render(introText, entries);

  if (process.argv.includes("--check")) {
    let current = "";
    try {
      current = readFileSync(GUIDANCE, "utf8");
    } catch {}
    if (current !== text) fail("GUIDANCE.md is stale: run `bun scripts/builder-guidance.ts` in ts-runtime/muse-ui");
    return;
  }
  writeFileSync(GUIDANCE, text);
  console.log(`wrote ${relative(REPO_ROOT, GUIDANCE)} (${entries.length} components)`);
}

/** The text of the `@guidance` tag (a line that starts with it) in a raw JSDoc block. */
function packageNote(block: string): string | null {
  const body = block
    .replace(/^\/\*\*|\*\/$/g, "")
    .split("\n")
    .map((line) => line.replace(/^\s*\* ?/, ""))
    .join("\n");
  const at = /^@guidance\b/m.exec(body);
  if (at == null) return null;
  return body
    .slice(at.index + "@guidance".length)
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

function entryOf(checker: ts.TypeChecker, name: string, declaration: ts.Declaration): Entry {
  let root: ts.Node = declaration;
  const parts: Part[] = [];
  if (ts.isVariableDeclaration(declaration) && declaration.initializer != null) {
    const init = declaration.initializer;
    if (
      ts.isCallExpression(init) &&
      init.expression.getText() === "Object.assign" &&
      init.arguments.length === 2 &&
      ts.isIdentifier(init.arguments[0]!) &&
      ts.isObjectLiteralExpression(init.arguments[1]!)
    ) {
      root = functionNamed(checker, init.arguments[0] as ts.Identifier) ?? fail(`${name}: root is not a function`);
      for (const property of (init.arguments[1] as ts.ObjectLiteralExpression).properties) {
        if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.initializer)) {
          fail(`${name}: write each part as \`Part: PartFunction\``);
        }
        const fn = functionNamed(checker, property.initializer) ?? fail(`${name}.${property.name.getText()}: not a function`);
        parts.push({ name: `${name}.${property.name.getText()}`, props: propsOf(checker, fn), guidance: tagText(fn, "guidance") });
      }
    } else {
      // A value such as `toast`: its JSDoc sits on the variable statement.
      root = declaration.parent.parent;
    }
  }
  const guidance = tagText(root, "guidance") ?? fail(`${name}: add a @guidance tag to its JSDoc`);
  const category = tagText(root, "category") ?? fail(`${name}: add a @category tag (${CATEGORIES.join(", ")})`);
  if (!(CATEGORIES as readonly string[]).includes(category)) fail(`${name}: unknown @category ${category}`);
  const props = ts.isFunctionDeclaration(root) ? propsOf(checker, root) : [];
  return { name, category, guidance, props, parts };
}

function functionNamed(checker: ts.TypeChecker, id: ts.Identifier): ts.FunctionDeclaration | null {
  const declaration = checker.getSymbolAtLocation(id)?.valueDeclaration;
  return declaration != null && ts.isFunctionDeclaration(declaration) ? declaration : null;
}

function propsOf(checker: ts.TypeChecker, fn: ts.FunctionDeclaration): string[] {
  const param = fn.parameters[0];
  if (param == null) return [];
  const type = checker.getTypeAtLocation(param);
  const names: string[] = [];
  for (const property of checker.getPropertiesOfType(type)) {
    const declarations = property.declarations ?? [];
    if (!declarations.some((d) => d.getSourceFile().fileName.startsWith(SRC_DIR))) continue;
    if (property.name === "className" || property.name.startsWith("aria-")) continue;
    const optional = (property.flags & ts.SymbolFlags.Optional) !== 0;
    names.push(`\`${property.name}${optional ? "?" : ""}\``);
  }
  return names;
}

function render(intro: string, entries: Entry[]): string {
  const lines = [
    "# @hatch/muse-ui components",
    "",
    "<!-- Generated by scripts/builder-guidance.ts from the components' @guidance tags; edit those, not this file. -->",
    "",
    intro,
    "",
  ];
  for (const category of CATEGORIES) {
    const members = entries.filter((e) => e.category === category);
    if (members.length === 0) continue;
    lines.push(`## ${category}`, "");
    for (const e of members) {
      const props = e.props.length > 0 ? ` (${e.props.join(", ")})` : "";
      lines.push(`- \`${e.name}\`${props}: ${e.guidance}`);
      for (const part of e.parts) {
        const partProps = part.props.length > 0 ? ` (${part.props.join(", ")})` : "";
        lines.push(`  - \`${part.name}\`${partProps}${part.guidance == null ? "" : `: ${part.guidance}`}`);
      }
    }
    lines.push("");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

main();
