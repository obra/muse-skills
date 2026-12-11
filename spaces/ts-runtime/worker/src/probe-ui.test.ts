import { describe, expect, test } from "bun:test";

import {
  type AccessibleNameElement,
  type AccessibleNameQuery,
  hash32,
  lookDirective,
  narrowToFind,
  parseProbeArgv,
  requestFromArgv,
  normalizeControlName,
  resolveByAccessibleName,
  resolveByNameWith,
  resolveWithFallbacks,
  scrollNameIntoView,
  type NameMiss,
  type ResolveByNameDeps,
  type ScrollLocator,
  type ScrollQuery,
} from "./probe-ui-cli";
import {
  MAX_OBSERVE_NODES,
  OBSERVE_ATTR,
  clippedNodes,
  freezeTimeScript,
  isUselessName,
  observeWalkScript,
  unnamedInteractiveNodes,
  type ObserveWalk,
} from "./probe-ui-observe";

describe("parseProbeArgv", () => {
  test("accepts --k=v, --k v, bare flags and a positional", () => {
    const { op, flags } = parseProbeArgv([
      "act",
      "--node=12",
      "--snapshot",
      "s3-99",
      "--click",
    ]);
    expect(op).toBe("act");
    expect(flags.get("node")).toBe("12");
    expect(flags.get("snapshot")).toBe("s3-99");
    expect(flags.get("click")).toBe("true");
  });

  test("keeps a value that itself looks like a sentence", () => {
    const { flags } = parseProbeArgv(["flag", "--what", "the CTA is clipped at 390px"]);
    expect(flags.get("what")).toBe("the CTA is clipped at 390px");
  });

  test("viewport takes its preset positionally", () => {
    const { op, flags } = parseProbeArgv(["viewport", "mobile"]);
    expect(op).toBe("viewport");
    expect(flags.get("_positional")).toBe("mobile");
  });
});

describe("requestFromArgv", () => {
  const parse = (argv: string[]) => {
    const { op, flags } = parseProbeArgv(argv);
    return requestFromArgv(op, flags);
  };

  test("act needs a node number and an action", () => {
    expect(parse(["act", "--click"])).toContain("--node");
    expect(parse(["act", "--node=3"])).toContain("--click");
    expect(parse(["act", "--node=0", "--click"])).toContain("--node");
  });

  test("act carries the action payloads", () => {
    expect(parse(["act", "--node=3", "--fill", "QA_MARK"])).toEqual({
      op: "act",
      node: 3,
      action: "fill",
      text: "QA_MARK",
    });
    expect(parse(["act", "--node=3", "--press", "Enter"])).toEqual({
      op: "act",
      node: 3,
      action: "press",
      key: "Enter",
    });
    expect(parse(["act", "--node=3", "--scroll", "250"])).toEqual({
      op: "act",
      node: 3,
      action: "scroll",
      dy: 250,
    });
  });

  test("viewport only accepts its presets", () => {
    expect(parse(["viewport", "mobile"])).toEqual({ op: "viewport", preset: "mobile" });
    expect(parse(["viewport", "widget-small", "--widget", "today"])).toEqual({
      op: "viewport",
      preset: "widget-small",
      widget: "today",
    });
    expect(parse(["viewport", "tablet"])).toContain("desktop or mobile");
  });

  test("flag requires something to report", () => {
    expect(parse(["flag"])).toContain("--what");
    expect(parse(["flag", "--what", "x"])).toEqual({
      op: "flag",
      severity: "major",
      what: "x",
    });
  });

  test("the op set is closed", () => {
    // A socket the builder can reach is only as safe as the ops it accepts;
    // anything eval-shaped must be rejected before it reaches the server.
    expect(parse(["eval", "--js=fetch('/steal')"])).toContain("unknown op");
    expect(parse(["goto", "--url=http://elsewhere"])).toContain("unknown op");
  });
});

describe("observe walk script", () => {
  test("embeds the attribute and cap it will stamp with", () => {
    const script = observeWalkScript("button", OBSERVE_ATTR, MAX_OBSERVE_NODES);
    expect(script).toContain(JSON.stringify(OBSERVE_ATTR));
    expect(script).toContain(String(MAX_OBSERVE_NODES));
    // elementFromPoint containment is what rules out a node covered by an
    // overlay — a state a screenshot shows as present and a click fails on.
    expect(script).toContain("elementFromPoint");
  });

  test("clears the previous walk's numbering before assigning new numbers", () => {
    const script = observeWalkScript("button", OBSERVE_ATTR, MAX_OBSERVE_NODES);
    // Without this, an element that drops out of the walk keeps its old number
    // while a new element gets the same one, and `act` fails `stale_node` on an
    // ambiguous locator -- the exact failure class the probe removes.
    expect(script).toContain("removeAttribute");
    const clearAt = script.indexOf("removeAttribute");
    const assignAt = script.indexOf("setAttribute");
    expect(clearAt).toBeGreaterThan(-1);
    expect(clearAt).toBeLessThan(assignAt);
  });
});

describe("freezeTimeScript", () => {
  test("pins Date.now and seeds Math.random", () => {
    const script = freezeTimeScript(1_767_225_600_000);
    expect(script).toContain("1767225600000");
    expect(script).toContain("Math.random");
    expect(script).toContain("performance.now");
  });
});

describe("isUselessName", () => {
  test("punctuation-only and empty names are unusable", () => {
    // Real case: a weight field and a reps field both accessibly named "-".
    for (const name of ["", "   ", "-", "—", "…", "*"]) {
      expect(isUselessName(name)).toBe(true);
    }
  });

  test("anything with a letter or digit is usable", () => {
    for (const name of ["Add set", "5", "✓ done", "KG"]) {
      expect(isUselessName(name)).toBe(false);
    }
  });
});

describe("unnamedInteractiveNodes", () => {
  test("reports only interactive nodes whose name cannot be acted on", () => {
    const walk: ObserveWalk = {
      nodes: [
        { i: 1, role: null, name: "-", tag: "input", bbox: [0, 0, 10, 10], enabled: true, interactive: true },
        { i: 2, role: null, name: "Add", tag: "button", bbox: [0, 0, 10, 10], enabled: true, interactive: true },
        { i: 3, role: null, name: "", tag: "li", bbox: [0, 0, 10, 10], enabled: true, interactive: false },
      ],
      interactive_nodes: 2,
      total_candidates: 3,
      truncated: false,
      clipped: [],
      unreachable: [],
      needs_inner_scroll: 0,
    };
    expect(unnamedInteractiveNodes(walk).map((n) => n.i)).toEqual([1]);
  });
});

describe("hash32", () => {
  test("is deterministic (the page clock is frozen, so ids must not use time)", () => {
    expect(hash32("1:0")).toBe(hash32("1:0"));
    expect(hash32("1:0")).not.toBe(hash32("2:0"));
  });
});

describe("clippedNodes", () => {
  test("reports cut-off text and ignores rounding noise and empty nodes", () => {
    // The four visual defects the corpus's audits missed were all this shape:
    // a column truncated to "DA AP", a badge cut at its parent's edge. Note the
    // scan is deliberately NOT limited to act targets — those defects sat on a
    // <span> and a <p>, which are not clickable.
    const walk: ObserveWalk = {
      nodes: [],
      interactive_nodes: 0,
      total_candidates: 0,
      truncated: false,
      clipped: [
        { tag: "th", text: "Date Applied", kind: "text_truncated", overflow_px: 62, bbox: [0, 0, 40, 20] },
        { tag: "span", text: "SELECTED", kind: "past_viewport", overflow_px: 9, bbox: [1430, 0, 60, 20] },
        { tag: "td", text: "", kind: "text_truncated", overflow_px: 40, bbox: [0, 0, 40, 20] },
      ],
      unreachable: [],
      needs_inner_scroll: 0,
    };
    expect(clippedNodes(walk).map((c) => c.text)).toEqual(["Date Applied", "SELECTED"]);
  });
});

describe("unknown flags fail loudly", () => {
  const parse = (argv: string[]) => {
    const { op, flags } = parseProbeArgv(argv);
    return requestFromArgv(op, flags);
  };

  test("an op passed as a flag is named as such", () => {
    // 10 of 18 runs in sampled production runs passed `--viewport`, which is an op, and
    // were silently answered in desktop — believing they had checked a narrow
    // layout they never loaded.
    const err = parse(["observe", "--viewport", "mobile"]);
    expect(typeof err).toBe("string");
    expect(err).toContain("is an op, not a flag");
  });

  test("a plain typo is rejected rather than dropped", () => {
    expect(parse(["act", "--node=3", "--click", "--timeuot", "5000"]))
      .toContain("does not accept --timeuot");
  });

  test("legitimate flags still pass", () => {
    expect(parse(["act", "--node=3", "--fill", "x"])).toEqual({
      op: "act", node: 3, action: "fill", text: "x",
    });
    expect(parse(["viewport", "mobile"])).toEqual({ op: "viewport", preset: "mobile" });
  });
});

describe("lookDirective", () => {
  const png = "/w/audits/x/act-003.png";
  const prev = "/w/audits/x/observe-002.png";

  test("a fresh frame after an act names the file and demands a read", () => {
    const d = lookDirective(png, true) ?? "";
    // The first cut wrote 73 frames and the model read none of them: the text
    // has to be an instruction about the next step, not a note about the file.
    expect(d).toContain(png);
    expect(d).toContain("READ");
    expect(d).toContain("just changed the page");
  });

  test("an act that changed no pixels says so as evidence, naming the twin frame", () => {
    const d = lookDirective(png, true, prev) ?? "";
    expect(d).toContain("DID NOT CHANGE");
    expect(d).toContain("no visible effect");
    expect(d).toContain(prev);
  });

  test("an unchanged observe frame conditions the skip on already having read", () => {
    const d = lookDirective(png, false, prev) ?? "";
    // Honest: never assert "no need to re-read" against pixels the model may not
    // have opened — condition it on the prior frame it was already pointed at.
    expect(d).toContain(prev);
    expect(d).toContain("no need to re-read");
    expect(d).toContain("if you have not");
    expect(d).toContain(png);
  });

  test("no screenshot means no directive at all", () => {
    expect(lookDirective(null, true)).toBeUndefined();
  });
});

describe("observe --find", () => {
  const frame = {
    ok: true,
    snapshot_id: "s3-abc",
    aria: '- button "Save changes"\n- textbox "Monthly total"',
    nodes: [
      { i: 1, name: "Save changes", tag: "button", interactive: true },
      { i: 7, name: "Monthly total", tag: "input", interactive: true },
      { i: 9, name: "TOTAL SPENT", tag: "span", interactive: false },
    ],
    console_errors: [],
  };

  test("returns only matching nodes and keeps their numbers actionable", () => {
    const out = narrowToFind(frame, "total") as Record<string, any>;
    // Numbers come from the full walk, so a narrowed result can be acted on
    // directly -- that is the whole point versus filtering in shell.
    expect(out.nodes.map((n: any) => n.i)).toEqual([7, 9]);
    expect(out.nodes_matched).toBe(2);
    expect(out.nodes_total).toBe(3);
  });

  test("is case-insensitive and matches substrings", () => {
    const out = narrowToFind(frame, "SAVE") as Record<string, any>;
    expect(out.nodes.map((n: any) => n.i)).toEqual([1]);
  });

  test("drops the aria tree but says so, so a narrow view cannot read as the page", () => {
    const out = narrowToFind(frame, "total") as Record<string, any>;
    expect(out.aria).toBeUndefined();
    expect(out.aria_omitted).toContain("without --find");
    expect(out.find).toBe("total");
  });

  test("no match says what to do next instead of returning a bare empty list", () => {
    const out = narrowToFind(frame, "checkout") as Record<string, any>;
    expect(out.nodes_matched).toBe(0);
    expect(out.hint).toContain("observe without --find");
  });

  test("--find reaches the request, and an unknown flag still fails", () => {
    const { op, flags } = parseProbeArgv(["observe", "--find", "Save changes"]);
    const req = requestFromArgv(op, flags);
    expect(req).toEqual({ op: "observe", find: "Save changes" });
    const bad = requestFromArgv(...Object.values(parseProbeArgv(["observe", "--fnid", "x"])) as [any, any]);
    expect(typeof bad).toBe("string");
  });
});

describe("reachability classification (walk script shape)", () => {
  const script = observeWalkScript("button", OBSERVE_ATTR, MAX_OBSERVE_NODES);

  test("visibility is effective, not own-element", () => {
    // getComputedStyle(el).opacity is the element's OWN opacity, so a child of an
    // opacity-0 ancestor computes 1 and elementFromPoint still hits it. Checking
    // only the element made the walk report an opacity-0 group-hover delete
    // button as visible AND interactive at 390px.
    expect(script).toContain("effectivelyInvisible");
    expect(script).toContain("parentElement");
  });

  test("an unusable control is classified, not silently dropped", () => {
    for (const reason of ["occluded", "invisible", "clipped_off"]) {
      expect(script).toContain(reason);
    }
    // The occluder is named so the model knows what to move.
    expect(script).toContain("occluder");
  });

  test("a scrollable carousel is reachable, not a defect", () => {
    expect(script).toContain("needsInnerScroll");
    expect(script).toContain("scrollWidth");
  });

  test("the in-page whitespace regex survives template-literal escaping", () => {
    // A single backslash collapses inside a template literal, turning /\s+/ into
    // /s+/ and stripping every "s" from every name ("spend" -> "pend"). Assert on
    // the emitted script, which is what the page actually runs.
    expect(script).toContain("\\s+");
    expect(script).not.toMatch(/replace\(\/s\+/);
  });
});

function element(node: number | null, visible = true, labelNode: number | null = null): AccessibleNameElement {
  return {
    isVisible: async () => visible,
    getAttribute: async (name) => (name === OBSERVE_ATTR && node !== null ? String(node) : null),
    evaluate: async <R>() => (labelNode === null ? null : String(labelNode)) as R,
  };
}

/** A page whose `getByLabel` and `getByRole(role)` answer from fixed tables. */
function page(
  byLabel: Record<string, AccessibleNameElement[]>,
  byRole: Record<string, AccessibleNameElement[]> = {},
): AccessibleNameQuery {
  return {
    getByLabel: (name) => ({ all: async () => byLabel[name] ?? [] }),
    getByRole: (role, { name }) => ({ all: async () => byRole[`${role}:${name}`] ?? [] }),
  };
}

const walked = [
  { i: 1, tag: "input" },
  { i: 2, tag: "button" },
  { i: 3, tag: "input" },
  { i: 4, tag: "button" },
];

describe("accessible-name fallback", () => {
  test("an input labelled by <label for> resolves through its label", async () => {
    const labelled = element(3);
    const result = await resolveByAccessibleName(
      page({ "New grocery item": [labelled] }, { "textbox:New grocery item": [labelled] }),
      walked,
      "New grocery item",
    );
    expect(result).toEqual({ node: 3 });
  });

  test("an aria-labelledby control resolves through its role and name", async () => {
    const result = await resolveByAccessibleName(page({}, { "button:Save list": [element(2)] }), walked, "Save list");
    expect(result).toEqual({ node: 2 });
  });

  test("two visible matches give the ambiguous-name error", async () => {
    const result = await resolveByAccessibleName(
      page({}, { "button:Delete": [element(2), element(4)] }),
      walked,
      "Delete",
    );
    expect(result).toEqual({
      error: '2 visible nodes match "Delete" (2:button, 4:button); observe and act by node number instead',
      miss: "ambiguous",
    });
  });

  test("no match gives the missing-name error", async () => {
    const result = await resolveByAccessibleName(page({}), walked, "Nothing here");
    expect(result).toEqual({ error: 'no visible node named "Nothing here"; observe to see what is there', miss: "missing" });
  });

  test("a <label>-wrapped opacity-0 checkbox the walk did not number does not resolve", async () => {
    // In Chromium the walk skips the transparent checkbox, so getByLabel finds an
    // element with no node number and the name stays unresolved.
    const result = await resolveByAccessibleName(
      page({ Bought: [element(null)] }, { "checkbox:Bought": [element(null)] }),
      walked,
      "Bought",
    );
    expect(result).toEqual({ error: 'no visible node named "Bought"; observe to see what is there', miss: "missing" });
  });

  test("a button name that differs from its text only by emoji spacing stays unresolved", async () => {
    // Text "💾Export" has accessible name "💾Export", so an exact role lookup for
    // "💾 Export" finds nothing; normalizing emoji and symbols is out of scope here.
    const result = await resolveByAccessibleName(page({}, { "button:💾Export": [element(2)] }), walked, "💾 Export");
    expect(result).toEqual({ error: 'no visible node named "💾 Export"; observe to see what is there', miss: "missing" });
  });

  test("hidden elements and elements the walk did not number are ignored", async () => {
    const result = await resolveByAccessibleName(
      page({ Notes: [element(1, false), element(null), element(9)] }),
      walked,
      "Notes",
    );
    expect(result).toEqual({ error: 'no visible node named "Notes"; observe to see what is there', miss: "missing" });
  });
});

const named = [
  { i: 1, tag: "input", name: "Add an item — milk, eggs, basil…", interactive: true },
  { i: 2, tag: "h2", name: "Add supplier", interactive: false },
  { i: 3, tag: "button", name: "Add supplier", interactive: true },
  { i: 4, tag: "button", name: "💾Export", interactive: true },
  { i: 5, tag: "button", name: "Delete", interactive: true },
  { i: 6, tag: "button", name: "Delete", interactive: true },
];

describe("name fallbacks", () => {
  test("a name the walk already matches resolves the same way", async () => {
    expect(await resolveWithFallbacks(page({}), named, "Add an item")).toEqual({ node: 1, resolved_by: "name" });
  });

  test("a heading and a button with one name resolve to the button", async () => {
    expect(await resolveWithFallbacks(page({}), named, "Add supplier")).toEqual({
      node: 3,
      resolved_by: "single_interactive",
    });
  });

  test("a partial name shared by a card and a different button stays ambiguous", async () => {
    const list = [
      { i: 1, tag: "li", name: "🛒 Groceries · 4 items", interactive: false },
      { i: 2, tag: "button", name: "Delete Groceries", interactive: true },
    ];
    expect(await resolveWithFallbacks(page({}), list, "Groceries")).toEqual({
      error: '2 visible nodes match "Groceries" (1:li, 2:button); observe and act by node number instead',
      miss: "ambiguous",
    });
  });

  test("a decorated button inside a dialog whose text contains its name resolves by its cleaned-up name", async () => {
    const dialog = [
      { i: 1, tag: "div", name: "New habit ＋ Add habit Cancel", interactive: false },
      { i: 2, tag: "button", name: "＋ Add habit", interactive: true },
    ];
    expect(await resolveWithFallbacks(page({}), dialog, "Add habit")).toEqual({ node: 2, resolved_by: "normalized_name" });
  });

  test("a counted button and the heading over its list resolve to the button", async () => {
    const blog = [
      { i: 3, tag: "button", name: "💬 Comments (3)", interactive: true },
      { i: 6, tag: "h3", name: "Comments on this post", interactive: false },
    ];
    expect(await resolveWithFallbacks(page({}), blog, "Comments")).toEqual({ node: 3, resolved_by: "single_interactive" });
  });

  test("a fill goes to the field, not the label text that shares its name", async () => {
    const form = [
      { i: 1, tag: "div", name: "Your name", interactive: false },
      { i: 2, tag: "input", name: "e.g. Alex Rivera", interactive: true },
    ];
    const field = element(2);
    const labelled = page({ "Your name": [field] });
    expect(await resolveWithFallbacks(labelled, form, "Your name", "fill")).toEqual({
      node: 2,
      resolved_by: "accessible_name",
    });
    expect(await resolveWithFallbacks(labelled, form, "Your name", "click")).toEqual({ node: 1, resolved_by: "name" });
  });

  test("a fill goes to a contenteditable editor before a search field that contains its name", async () => {
    const notes = [
      { i: 1, tag: "input", name: "Search notes", interactive: true },
      { i: 2, tag: "div", name: "Notes", interactive: true, editable: true as const },
    ];
    expect(await resolveWithFallbacks(page({}), notes, "Notes", "fill")).toEqual({ node: 2, resolved_by: "name" });
  });

  test("an exact accessible name beats a partial walked name", async () => {
    // A textarea labelled "Notes" walks as its placeholder; "Search notes"
    // only contains the request.
    const nodes = [
      { i: 1, tag: "input", name: "Search notes", interactive: true },
      { i: 2, tag: "textarea", name: "Write here…", interactive: true },
    ];
    const labelled = page({ Notes: [element(2)] });
    for (const action of ["fill", "click"]) {
      expect(await resolveWithFallbacks(labelled, nodes, "Notes", action)).toEqual({
        node: 2,
        resolved_by: "accessible_name",
      });
    }
    // With no exact match anywhere, the partial walked name still resolves.
    expect(await resolveWithFallbacks(page({}), nodes, "Notes", "click")).toEqual({ node: 1, resolved_by: "name" });
  });

  test("a fill does not go to a field that only contains the name", async () => {
    const nodes = [
      { i: 1, tag: "h2", name: "Notes", interactive: false },
      { i: 2, tag: "input", name: "Search notes", interactive: true },
    ];
    expect(await resolveWithFallbacks(page({}), nodes, "Notes", "fill")).toEqual({ node: 1, resolved_by: "name" });
  });

  test("two interactive matches stay ambiguous", async () => {
    expect(await resolveWithFallbacks(page({}), named, "Delete")).toEqual({
      error: '2 visible nodes match "Delete" (5:button, 6:button); observe and act by node number instead',
      miss: "ambiguous",
    });
  });

  test("emoji and spacing differences resolve through the normalized name", async () => {
    expect(await resolveWithFallbacks(page({}), named, "💾 Export")).toEqual({ node: 4, resolved_by: "normalized_name" });
  });

  test("a <label> name resolves through the accessible name", async () => {
    const labelled = element(1);
    expect(await resolveWithFallbacks(page({ "New grocery item": [labelled] }), named, "New grocery item")).toEqual({
      node: 1,
      resolved_by: "accessible_name",
    });
  });

  test("a hidden checkbox resolves to its walked <label>", async () => {
    const hidden = element(null, true, 5);
    expect(await resolveWithFallbacks(page({ "Mark milk as bought": [hidden] }), named, "Mark milk as bought")).toEqual({
      node: 5,
      resolved_by: "hidden_input_label",
    });
  });

  test("a miss names the closest visible controls", async () => {
    const result = await resolveWithFallbacks(page({}), named, "Add new supplier");
    expect(result).toEqual({
      error:
        'no visible node named "Add new supplier"; observe to see what is there. ' +
        'Closest visible controls: "Add supplier", "Add an item — milk, eggs, basil…", "Delete"',
      miss: "missing",
    });
  });

  test("normalization drops emoji, symbols and punctuation", () => {
    expect(normalizeControlName("＋ Add  habit 🌱")).toBe("add habit");
    expect(normalizeControlName("Save & close!")).toBe("save close");
  });
});

describe("resolveByNameWith scroll-into-view retry", () => {
  type Node = Parameters<ResolveByNameDeps["resolve"]>[0][number];
  const miss: NameMiss = { error: 'no visible node named "Add account"; observe to see what is there', miss: "missing" };
  /** A page whose walk shows `before` until the scroll runs, then `after`;
   *  resolution is a plain exact-name lookup. */
  function fakePage(before: Node[], after: Node[], scrolls = true) {
    let scrolled = false;
    const calls = { walks: 0, scrolls: 0 };
    const deps: ResolveByNameDeps = {
      walk: async () => {
        calls.walks += 1;
        return scrolled ? after : before;
      },
      resolve: async (nodes, name) => {
        const hit = nodes.find((n) => n.name === name);
        return hit ? { node: hit.i, resolved_by: "name" } : miss;
      },
      scrollIntoView: async () => {
        calls.scrolls += 1;
        scrolled = scrolls;
        return scrolls;
      },
      newSnapshotId: () => "s2",
    };
    return { deps, calls };
  }
  const button: Node = { i: 7, name: "Add account", tag: "button", interactive: true };
  const heading: Node = { i: 3, name: "Add account", tag: "h2", interactive: false };

  test("a miss scrolls, clears the snapshot, re-resolves and marks the step", async () => {
    const { deps, calls } = fakePage([], [button]);
    const state = { snapshotId: "s1" as string | null };
    let seenAfterScroll: string | null | undefined;
    const walk = deps.walk;
    deps.walk = async () => {
      if (calls.scrolls > 0) seenAfterScroll = state.snapshotId;
      return walk();
    };
    const result = await resolveByNameWith(state, deps, "Add account", "click");
    expect(result).toEqual({ node: 7, resolved_by: "name", scrolled_into_view: true });
    expect(seenAfterScroll).toBeNull();
    expect(state.snapshotId).toBe("s2");
    expect(calls).toEqual({ walks: 2, scrolls: 1 });
  });

  test("a scroll that lands on non-control text keeps the miss", async () => {
    const { deps } = fakePage([], [heading]);
    const state = { snapshotId: "s1" as string | null };
    expect(await resolveByNameWith(state, deps, "Add account", "click")).toEqual(miss);
    expect(state.snapshotId).toBeNull();
  });

  test("an ambiguous name does not scroll", async () => {
    const ambiguous: NameMiss = { error: "2 visible nodes match", miss: "ambiguous" };
    const tie = fakePage([], [button]);
    tie.deps.resolve = async () => ambiguous;
    expect(await resolveByNameWith({ snapshotId: "s1" }, tie.deps, "Add account")).toEqual(ambiguous);
    expect(tie.calls.scrolls).toBe(0);
  });

  test("a miss stays a miss if no control can be scrolled into view", async () => {
    const { deps, calls } = fakePage([], [button], false);
    const state = { snapshotId: "s1" };
    expect(await resolveByNameWith(state, deps, "Add account")).toEqual(miss);
    expect(state.snapshotId).toBe("s1");
    expect(calls).toEqual({ walks: 1, scrolls: 1 });
  });
});

describe("scrollNameIntoView", () => {
  /** Locators over fake elements; `filter({ visible: true })` drops hidden ones
   *  and `locator()` maps a text match to its control ancestor, if any. */
  type El = { visible: boolean; control?: El; scrolled?: boolean };
  function loc(els: El[]): ScrollLocator {
    return {
      filter: ({ visible }) => loc(visible ? els.filter((e) => e.visible) : els),
      locator: () => loc(els.flatMap((e) => (e.control ? [e.control] : []))),
      count: async () => els.length,
      first: () => ({
        scrollIntoViewIfNeeded: async () => {
          if (!els[0]!.visible) throw new Error("element is not visible");
          els[0]!.scrolled = true;
        },
      }),
    };
  }
  function page(text: El[]): ScrollQuery {
    return {
      getByRole: () => loc([]),
      getByLabel: () => loc([]),
      getByPlaceholder: () => loc([]),
      getByText: () => loc(text),
    };
  }

  test("a hidden copy ahead of the visible control is skipped", async () => {
    const shown: El = { visible: true };
    const hiddenCopy: El = { visible: false, control: { visible: false } };
    const real: El = { visible: true, control: shown };
    expect(await scrollNameIntoView(page([hiddenCopy, real]), "Add account")).toBe(true);
    expect(shown.scrolled).toBe(true);
  });

  test("text outside any control is not scrolled to", async () => {
    const headingText: El = { visible: true };
    expect(await scrollNameIntoView(page([headingText]), "Add account")).toBe(false);
    expect(headingText.scrolled).toBeUndefined();
  });
});
