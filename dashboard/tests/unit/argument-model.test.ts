import { describe, expect, it } from "vitest";
import type { Change } from "../../src/lib/bundle-types";
import { createResolver } from "../../src/lib/resolver";
import { claimLine, opening } from "../../src/research/argument/claim";
import { factsOf, phrase, quotedIn, stateWords } from "../../src/research/argument/facts";
import { close, createModel, deeper, FIRST, LIMIT, open, openedStep, openWay, outline, reach, shown, stage, STAGES, startView, stepsOf, wayTo, type Facet, type Model, type View } from "../../src/research/argument/model";
import { beyondWords, countWords, edgeNote, facetName, RELATION, UPWARDS } from "../../src/research/argument/words";
import { demo } from "../fixtures/bundles";
import { edge, large, node, small } from "./argument-fixture";

const bundle = demo();
const runs = bundle.arms.flatMap((arm) => (arm.tribunal ? [{ arm: arm.id, run: arm.tribunal }] : []));
const model = createModel(small());
const refs = (of: Model, ids: Iterable<string>) => [...ids].map((id) => of.items.get(id)!.ref).sort();
const step = (id: string, facet: Facet = "support", all = false) => ({ id, facet, all });
const everything = (of: Model): View => [...of.steps].flatMap(([id, steps]) => steps.map(({ facet }) => step(id, facet, true)));

const change = (ref: string, before: string, after: string | null): Change => ({
  origin: "experiment", participant: "a", ref, what: "S1", action: after === null ? "retracted" : "revised", concession: after === null ? "retracted" : "revised", round: 1,
  before: { status: "inference", text: before }, after: after === null ? null : { status: "inference", text: after },
});

describe("the start", () => {
  it("is the conclusion with what it is derived from, and nothing else", () => {
    expect(refs(model, shown(model, "answer:answer", startView(model, "answer:answer")).ids)).toEqual(["F1", "answer"]);
    expect(refs(model, shown(model, "finding:F1", startView(model, "finding:F1")).ids)).toEqual(["F1", "a.S1"]);
    expect(startView(model, "open_question:OQ1")).toEqual([]);
  });
  it("can be any object, and the groups together reach every one", () => {
    for (const graph of [small(), large(), ...runs.map(({ run }) => run.graph)]) {
      const any = createModel(graph);
      const reached = new Set(any.groups.flatMap((group) => group.roots.flatMap((id) => [...reach(any, id)])));
      expect(reached.size).toBe(graph.nodes.length);
    }
    // Two that name each other have no top. One of them is an entrance.
    expect(model.groups.find((group) => group.id === "rest")!.roots.map((id) => model.items.get(id)!.ref)).toEqual(["b.S9", "b.S7"]);
  });
});

describe("what lies further down", () => {
  const { run } = runs.find(({ arm }) => arm === "D")!;
  const whole = createModel(run.graph, run.changes);
  const root = "answer:answer";
  const start = startView(whole, root);

  it("is counted where the cards on screen have none, the serious ones first", () => {
    expect(stage(whole, root, start, "challenges", LIMIT).count).toBe(0);
    const below = deeper(whole, root, start, "challenges", run.answer.serious_challenges);
    expect(below.length).toBeGreaterThan(0);
    for (const id of below) expect(run.answer.serious_challenges).toContain(whole.items.get(id)!.ref);
    expect(deeper(whole, root, start, "challenges").length).toBeGreaterThanOrEqual(below.length);
  });

  it("is reached in one go, within the limit", () => {
    for (const id of deeper(whole, root, start, "challenges")) {
      const { view } = openWay(whole, root, start, id, LIMIT);
      const { ids } = shown(whole, root, view);
      expect([...ids]).toContain(id);
      expect([...ids].length).toBeLessThanOrEqual(LIMIT);
    }
  });
});

describe("one step at a time", () => {
  it("offers what is recorded, in one order: support, quotes, challenges, earlier words", () => {
    const changed = createModel(small(), [change("a.S1", "The gate hung.", "The gate is hanging."), change("a.S1", "Same.", "Same."), change("nobody", "x", "y")]);
    expect(stepsOf(changed, "finding:F1").map((s) => [s.facet, s.children.length])).toEqual([["support", 1], ["quotes", 1], ["challenges", 1]]);
    // A change of the label alone has no earlier words to show.
    expect(stepsOf(changed, "statement:a.S1").map((s) => [s.facet, s.children.length])).toEqual([["support", 2], ["challenges", 1], ["earlier", 1]]);
  });
  it("puts a challenge and the revision that answered it on one card", () => {
    const [, challenges] = stepsOf(model, "statement:a.S1");
    expect(challenges!.children).toHaveLength(1);
    expect(challenges!.children[0]!.edges.map((e) => e.relation)).toEqual(["challenges", "answered_by_revision"]);
  });
  it("opens only what was asked for, and closes what hung on it", () => {
    const root = "finding:F1";
    const start = startView(model, root);
    const one = open(model, root, start, step("statement:a.S1")).view;
    const two = open(model, root, one, step("ledger_item:a.C1", "quotes")).view;
    expect(refs(model, shown(model, root, one).ids)).toEqual(["F1", "a.C1", "a.C2", "a.S1"]);
    expect(refs(model, shown(model, root, two).ids)).toEqual(["F1", "a.C1", "a.C2", "a.S1", "notes:1"]);
    const closed = close(model, root, two, "statement:a.S1");
    expect(closed).toEqual(start);
    expect(close(model, root, two, root)).toEqual([]);
  });
  it("draws a link only when its own step is open", () => {
    const view = [step("finding:F1"), step("finding:F1", "quotes"), step("statement:a.S1")];
    const all = shown(model, "finding:F1", view);
    expect(all.ids).toContain("entry:notes:1");
    expect(all.links.some((link) => link.from === "ledger_item:a.C1")).toBe(false);
  });
});

describe("a map that can be taken in", () => {
  const big = createModel(large());
  it("shows the first dozen of a step, and the others on request", () => {
    const start = startView(big, "answer:answer");
    expect(shown(big, "answer:answer", start).ids).toHaveLength(FIRST + 1);
    expect(shown(big, "answer:answer", [step("answer:answer", "support", true)]).ids).toHaveLength(21);
  });
  it("never holds more than its limit, keeps the way to the newest step, and says what it closed", () => {
    let view = startView(big, "answer:answer");
    let closed = 0;
    for (const { from, to } of shown(big, "answer:answer", view).links) {
      expect(from).toBe("answer:answer");
      for (const facet of ["support", "quotes"] as const) {
        const next = open(big, "answer:answer", view, step(to, facet), LIMIT);
        view = next.view;
        closed += next.closed;
        const now = shown(big, "answer:answer", view, LIMIT);
        expect(now.ids.length).toBeLessThanOrEqual(LIMIT);
        expect(openedStep(view, to, facet)).toBeDefined();
        expect(now.links.some((link) => link.from === to && link.facet === facet)).toBe(true);
      }
    }
    expect(closed).toBeGreaterThan(0);
  });
  it("accounts for every object that is not shown", () => {
    for (const [any, root] of [[model, "finding:F1"], [big, "answer:answer"], [big, "finding:F3"]] as const) {
      for (const view of [startView(any, root), everything(any)]) {
        for (const limit of [Infinity, 5]) {
          const now = shown(any, root, view, limit);
          expect(now.beneath).toBe(reach(any, root).size - 1);
          expect(now.ids.length - 1 + now.limited).toBeLessThanOrEqual(now.beneath);
          expect(new Set(now.ids).size).toBe(now.ids.length);
        }
      }
    }
    expect(countWords(shown(model, "finding:F1", startView(model, "finding:F1")))).toEqual(["Showing 1 of 7 objects beneath it.", "6 not opened yet."]);
    expect(countWords(shown(model, "finding:F1", everything(model)))).toEqual(["Showing all 7 objects beneath it.", ""]);
    expect(countWords(shown(model, "finding:F1", everything(model), 5))[1]).toContain("3 not shown; 2 of them do not fit on the map");
    expect(countWords(shown(model, "open_question:OQ1", []))[0]).toBe("The run recorded nothing beneath it.");
  });
  it("opens the same step for everything on screen, and closes it again", () => {
    const root = "finding:F1";
    const start = startView(model, root);
    const deep = stage(model, root, start, "beneath", LIMIT);
    expect(deep).toMatchObject({ count: 2, open: false, fits: true });
    expect(stage(model, root, deep.next, "beneath")).toMatchObject({ count: 2, open: true, next: start });
    expect(stage(model, root, deep.next, "challenges").count).toBe(3);
    expect(stage(model, root, deep.next, "quotes").count).toBe(1);
    expect(stage(model, root, start, "earlier")).toMatchObject({ count: 0, open: false });
    expect(stage(big, "answer:answer", startView(big, "answer:answer"), "beneath", LIMIT).fits).toBe(false);
  });
  it("closes a stage without closing the first step of the conclusion", () => {
    for (const { run } of runs) {
      const any = createModel(run.graph, run.changes);
      for (const { roots } of any.groups) for (const root of roots) {
        const start = startView(any, root);
        for (const which of STAGES) {
          const on = stage(any, root, start, which);
          if (!on.count || on.open) continue;
          expect(shown(any, root, stage(any, root, on.next, which).next).ids).toEqual(shown(any, root, start).ids);
        }
      }
    }
  });
});

describe("the way to an object", () => {
  it("starts at the conclusion", () => {
    const { links } = shown(model, "finding:F1", everything(model));
    expect(refs(model, wayTo(links, "finding:F1", "challenge:b.X10"))).toEqual(["F1", "a.C2", "a.S1", "b.X10"]);
    expect(wayTo(links, "finding:F1", "finding:F1")).toEqual(["finding:F1"]);
    expect(wayTo(links, "finding:F1", "statement:b.S9")).toEqual(["statement:b.S9"]);
  });
});

describe("outline", () => {
  it("has the same objects as the map, each place once", () => {
    for (const any of [model, createModel(large()), ...runs.map(({ run }) => createModel(run.graph, run.changes))]) {
      for (const { roots } of any.groups) {
        const root = roots[0]!;
        const rows = outline(any, root, everything(any));
        expect(new Set(rows.filter((row) => row.kind === "object").map((row) => row.id))).toEqual(reach(any, root));
        const keys = new Set(rows.map((row) => row.key));
        expect(keys.size).toBe(rows.length);
        for (const row of rows) if (row.parent) expect(keys.has(row.parent)).toBe(true);
      }
    }
  });
  it("opens an object into its steps, and a step into objects", () => {
    const rows = outline(model, "finding:F1", startView(model, "finding:F1"));
    expect(rows.map((row) => [row.kind, row.level, row.kind === "object" ? model.items.get(row.id)!.ref : row.facet, row.open])).toEqual([
      ["object", 1, "F1", true],
      ["step", 2, "support", true],
      ["object", 3, "a.S1", false],
      ["step", 2, "quotes", false],
      ["step", 2, "challenges", false],
    ]);
    expect(rows.map((row) => [row.position, row.siblings])).toEqual([[1, 1], [1, 3], [1, 1], [2, 3], [3, 3]]);
  });
  it("lists the contents of a shared object once and points there", () => {
    const shared = createModel({ nodes: [node("finding", "F1"), node("statement", "a.S1"), node("statement", "a.S2"), node("ledger_item", "a.C1"), node("entry", "notes:1")], edges: [
      edge("finding:F1", "derived_from", "statement:a.S1"), edge("finding:F1", "derived_from", "statement:a.S2"),
      edge("statement:a.S1", "rests_on", "ledger_item:a.C1"), edge("statement:a.S2", "rests_on", "ledger_item:a.C1"), edge("ledger_item:a.C1", "cites", "entry:notes:1"),
    ] });
    const rows = outline(shared, "finding:F1", everything(shared)).filter((row) => row.kind === "object" && row.id === "ledger_item:a.C1");
    expect(rows.map((row) => row.open)).toEqual([true, null]);
    expect(rows[1]!.listed).toBe(rows[0]!.key);
  });
  it("ends a long step with a row that shows the others", () => {
    const rows = outline(createModel(large()), "answer:answer", startView(createModel(large()), "answer:answer"));
    expect(rows.at(-1)).toMatchObject({ kind: "more", count: 20 - FIRST, position: FIRST + 1, siblings: FIRST + 1 });
  });
});

describe("words", () => {
  const resolver = createResolver(bundle);
  it("say the link and the object as one phrase", () => {
    const { run } = runs.find(({ arm }) => arm === "D")!;
    const any = createModel(run.graph, run.changes);
    const said = (from: string, to: string) => {
      const child = stepsOf(any, any.byRef.get(from)!).flatMap((s) => s.children).find((c) => any.items.get(c.id)!.ref === to && !any.items.get(c.id)!.change)!;
      return phrase(child.edges, factsOf(any.items.get(child.id)!, resolver, "D"));
    };
    expect(said("answer", "F1")).toBe("Finding in the answer");
    expect(said("F4", "claude.S4")).toBe("Derived from Claude's statement");
    expect(said("F4", "context:15")).toBe("Quotes Context, line 15");
    expect(said("claude.C15", "claude.X4")).toBe("Challenged by Claude");
    const earlier = [...any.items.values()].find((item) => item.change && item.ref === "claude.S3")!;
    expect(factsOf(earlier, resolver, "D")).toMatchObject({ name: "Claude's earlier wording", ref: "claude.S3", outcome: "Replaced in review" });
    expect(quotedIn(resolver.resolveRef("F4", "D"), "context:15")).toBe("I haven't told Bramwell about the trial part.");
    expect(quotedIn(resolver.resolveRef("F4", "D"), "context:3")).toBeNull();
  });
  it("say for every object what it is, and never that one thing caused, proved or outweighs another", () => {
    for (const { arm, run } of runs) {
      const any = createModel(run.graph, run.changes);
      for (const item of any.items.values()) {
        const own = factsOf(item, resolver, arm);
        expect(own.name && own.text, item.id).toBeTruthy();
        expect(`${own.name} ${stateWords(own)}`).not.toMatch(/undefined|null|caus|strong|weak|prove/i);
      }
      expect(any.byRef.size).toBe(run.graph.nodes.length);
    }
    expect([...Object.values(RELATION), ...Object.values(UPWARDS), facetName("support", "finding")].join(" ")).not.toMatch(/caus|because|prove/i);
    expect(edgeNote(small().edges.find((e) => e.attributes.ambiguous)!)).toBe("The quoted words also occur elsewhere");
    expect(beyondWords(0, 0)).toBe("");
    expect(beyondWords(2, 1)).toContain("2 premises and 1 challenge");
  });
});

describe("the claim on a card", () => {
  it("is the first sentence, and says when more follows", () => {
    expect(claimLine("The hinge is loose.", 80)).toBe("The hinge is loose.");
    expect(claimLine("The hinge is loose. The paint can wait.", 80)).toBe("The hinge is loose. …");
    expect(claimLine("  Two\n lines  ", 80)).toBe("Two lines");
  });
  it("is cut between words only", () => {
    const text = "The gate, which nobody has painted, hangs lower than before.";
    for (let most = 10; most < 70; most++) {
      const line = claimLine(text, most);
      expect(line.length).toBeLessThanOrEqual(most);
      if (line === text) continue;
      expect(line.endsWith("…")).toBe(true);
      const kept = line.slice(0, -1);
      expect(text.startsWith(kept)).toBe(true);
      expect(text.slice(kept.length)).toMatch(/^[\s,.]/);
    }
  });
  it("never cuts a single word, and copes with a script without spaces", () => {
    expect(claimLine("Unquestionably", 5)).toBe("Unquestionably");
    expect(claimLine("门已经坏了很久没有人去修理它", 8)).toMatch(/^门.{1,6}…$/);
  });
  it("shows whole sentences of the answer", () => {
    expect(opening("One is here. Two is here. Three is here.", 30)).toBe("One is here. Two is here. …");
    expect(opening("One is here. Two is here.", 60)).toBe("One is here. Two is here.");
    expect(opening("One long sentence that does not fit at all.", 20)).toBe("One long sentence…");
  });
});
