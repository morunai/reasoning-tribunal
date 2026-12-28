import { describe, expect, it } from "vitest";
import { claimLine, opening } from "../../src/views/graph/claim";
import { claimLength } from "../../src/views/graph/layout";
import { createModel, expandBranch, fullView, NO_FILTERS, scene, startView, TYPES, type Filters } from "../../src/views/graph/model";
import { drawnBackwards, nextAnchor, pathOf, tracedScene, type PathOptions } from "../../src/views/graph/path";
import { beyondWords, pathWords } from "../../src/views/graph/words";
import { demo, full } from "../fixtures/bundles";
import { edge, large, node, small } from "./graph-fixture";

const model = createModel(small());
const options = (more: Partial<PathOptions> = {}): PathOptions => ({ source: true, challenges: false, revisions: false, ...more });
const refs = (ids: Iterable<string>, from = model) => [...ids].map((id) => from.nodes.get(id)!.ref).sort();
const without = (more: Partial<Filters>): Filters => ({ ...NO_FILTERS, ...more });
const runs = [demo(), full()].flatMap((bundle) => bundle.arms.flatMap((arm) => (arm.tribunal ? [arm.tribunal] : [])));

describe("the path of an object", () => {
  it("goes from the exhibits through statements to the finding and on to the answer", () => {
    const path = pathOf(model, "finding:F1", options());
    expect(refs(path.nodes)).toEqual(["F1", "a.C1", "a.C2", "a.S1", "answer", "notes:1"]);
    expect(refs(path.beneath)).toEqual(["a.C1", "a.C2", "a.S1", "notes:1"]);
    expect(path.answered).toBe(true);
    const step = (id: string) => path.steps.get(id)!;
    expect(step("cites|ledger_item:a.C1|entry:notes:1")).toBe(0);
    expect(step("rests_on|statement:a.S1|ledger_item:a.C1")).toBe(1);
    expect(step("derived_from|finding:F1|statement:a.S1")).toBe(2);
    expect(step("in_answer|finding:F1|answer:answer")).toBe(3);
    expect(path.length).toBe(4);
  });
  it("counts what is disputed even while it is not shown, and shows it on request", () => {
    const quiet = pathOf(model, "finding:F1", options());
    expect(quiet.disputes.map(({ id, standing }) => [id, standing]).sort()).toEqual([["challenge:b.X1", false], ["challenge:b.X10", true], ["objection:audit1.O1", true]]);
    expect(quiet.nodes.has("challenge:b.X1")).toBe(false);
    const loud = pathOf(model, "finding:F1", options({ challenges: true }));
    expect(refs(loud.nodes)).toEqual(expect.arrayContaining(["b.X1", "b.X10", "audit1.O1"]));
    expect(loud.steps.has("answered_by_revision|challenge:b.X1|statement:a.S1")).toBe(false);
    expect(loud.steps.get("challenges|challenge:b.X1|statement:a.S1")).toBe(4);
  });
  it("shows revisions by their own links, and knows of changes that no link records", () => {
    const path = pathOf(model, "finding:F1", options({ revisions: true }), NO_FILTERS, new Set(["a.C2", "b.S9"]));
    expect(path.steps.has("answered_by_revision|challenge:b.X1|statement:a.S1")).toBe(true);
    expect(path.steps.has("challenges|challenge:b.X1|statement:a.S1")).toBe(false);
    expect(refs(path.revised)).toEqual(["a.C2", "a.S1"]);
  });
  it("without the trace holds only what is one link away, and draws nothing new", () => {
    const path = pathOf(model, "finding:F1", options({ source: false }));
    expect(refs(path.nodes)).toEqual(["F1", "a.S1", "answer", "notes:1"]);
    expect(refs(path.adds)).toEqual(["F1"]);
  });
  it("says when the answer does not name a finding", () => {
    const path = pathOf(model, "finding:F2", options());
    expect(path.answered).toBe(false);
    expect(pathWords(path, model, true)).toBe("F2 is traced to 1 exhibit through 1 premise. The answer does not name it.");
  });
  it("starts from a challenge with what it disputes", () => {
    const path = pathOf(model, "challenge:b.X10", options());
    expect(refs(path.nodes)).toEqual(["F1", "a.C2", "a.S1", "answer", "b.X10"]);
    expect(path.steps.get("challenges|challenge:b.X10|ledger_item:a.C2")).toBe(0);
  });
  it("adds one way to the answer for an exhibit, not all", () => {
    const path = pathOf(model, "entry:notes:1", options());
    expect(refs(path.nodes)).toEqual(["F1", "F2", "a.C1", "a.S1", "answer", "notes:1"]);
    expect(refs(path.adds)).toEqual(["F1", "answer", "notes:1"]);
  });
  it("ends for the answer at its findings, and for a ring where it began", () => {
    expect(refs(pathOf(model, "answer:answer", options()).nodes)).toEqual(["F1", "answer"]);
    expect(refs(pathOf(model, "statement:b.S7", options()).nodes)).toEqual(["b.S7", "b.S8"]);
  });
  it("does not go through what a filter hides", () => {
    expect(refs(pathOf(model, "finding:F1", options(), without({ types: new Set(["statement"]) })).beneath)).toEqual(["notes:1"]);
    expect(refs(pathOf(model, "finding:F1", options(), without({ relations: new Set(["rests_on"]) })).beneath)).toEqual(["a.S1", "notes:1"]);
  });
  it("finds the statements that the run's own trace names, and no premise that it does not", () => {
    for (const run of runs) {
      const any = createModel(run.graph);
      for (const finding of run.findings) {
        const beneath = [...pathOf(any, `finding:${finding.id}`, options()).beneath].map((id) => any.nodes.get(id)!);
        const of = (type: string) => beneath.filter((n) => n.type === type).map((n) => n.ref);
        expect(of("statement").sort(), finding.id).toEqual([...finding.trace.statements].sort());
        for (const ref of of("ledger_item")) expect(finding.trace.ledger, finding.id).toContain(ref);
      }
    }
  });
  it("draws every link towards the answer", () => {
    expect(drawnBackwards(edge("finding:F1", "in_answer", "answer:answer"))).toBe(false);
    expect(drawnBackwards(edge("finding:F1", "cites", "entry:notes:1"))).toBe(true);
    expect(drawnBackwards(edge("challenge:b.X1", "challenges", "statement:a.S1"))).toBe(false);
  });
});

describe("the scene with a path", () => {
  const start = startView(model);
  const focus = (anchor: string, more: Partial<PathOptions> = {}) => ({ anchor, options: options(more), changed: new Set<string>() });
  it("is the ordinary scene without one", () => {
    expect(tracedScene(model, start, NO_FILTERS, 500, null)).toEqual({ ...scene(model, start, NO_FILTERS, 500), path: null });
  });
  it("draws the path without opening anything, and accounts for every object", () => {
    for (const [any, anchor] of [[model, "finding:F1"], [createModel(large()), "finding:F3"]] as const) {
      const view = startView(any);
      for (const filters of [NO_FILTERS, without({ types: new Set(["ledger_item"]) }), without({ relations: new Set(["cites"]) })]) {
        for (const limit of [500, 5]) {
          const { nodes, edges, hidden, path } = tracedScene(any, view, filters, limit, focus(anchor, { challenges: true }));
          expect(nodes.length + hidden.closed + hidden.filtered + hidden.limited).toBe(any.nodes.size);
          expect(Math.min(hidden.closed, hidden.filtered, hidden.limited)).toBeGreaterThanOrEqual(0);
          if (limit === 500) for (const id of path!.adds) expect(nodes.some((n) => n.id === id)).toBe(true);
          if (limit === 500) for (const id of path!.steps.keys()) expect(edges.some((e) => e.id === id)).toBe(true);
        }
      }
    }
  });
  it("has no path when the object itself is filtered out", () => {
    expect(tracedScene(model, start, without({ types: new Set(["finding"]) }), 500, focus("finding:F1")).path).toBeNull();
  });
  it("keeps the path of a finding while its exhibits are looked at", () => {
    const path = pathOf(model, "finding:F1", options());
    expect(nextAnchor(model, path, "entry:notes:1", true)).toBe("finding:F1");
    expect(nextAnchor(model, path, "answer:answer", true)).toBe("finding:F1");
    expect(nextAnchor(model, path, "finding:F2", false)).toBe("finding:F2");
    expect(nextAnchor(model, path, "statement:b.S9", true)).toBe("statement:b.S9");
    // Something opened elsewhere that is not on the canvas is not drawn unasked.
    expect(nextAnchor(model, null, "statement:b.S9", false)).toBeNull();
  });
  it("opens one branch and leaves the others closed", () => {
    const view = expandBranch(model, start, "finding:F1");
    expect([...view.expanded].sort()).toEqual(["answer:answer", "finding:F1", "ledger_item:a.C1", "ledger_item:a.C2", "statement:a.S1"]);
    expect(expandBranch(model, fullView(model), "answer:answer").expanded).toEqual(fullView(model).expanded);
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
  it("fits every text of the demonstration to its card without cutting a word", () => {
    for (const run of runs)
      for (const { type, label } of run.graph.nodes) {
        const line = claimLine(label, claimLength(type));
        const words = new Set(label.split(/\s+/));
        const last = line.replace(/ ?…$/, "").split(" ").at(-1)!;
        expect([...words].some((word) => word === last || word.replace(/[\s,;:]+$/, "") === last), line).toBe(true);
      }
    for (const type of TYPES) expect(claimLength(type)).toBeGreaterThan(30);
  });
});

it("describes a path by counts of recorded things, and never as strong or weak", () => {
  const words = pathWords(pathOf(model, "finding:F1", options()), model, true);
  expect(words).toBe("F1 is traced to 1 exhibit through 1 statement and 2 premises. The answer names it. 3 challenges and objections are aimed at it or at what lies beneath; 2 still stand.");
  expect(pathWords(pathOf(model, "answer:answer", options()), model, true)).toContain("The answer names 1 finding.");
  for (const { id } of model.graph.nodes) expect(pathWords(pathOf(model, id, options()), model, true)).not.toMatch(/caus|because|strong|weak|%|proves/i);
  expect(beyondWords(0, 0)).toBe("");
  expect(beyondWords(1, 2)).toContain("1 premise and 2 challenges");
  // A participant leads somewhere without anything beneath it.
  const graph = { nodes: [...small().nodes, node("participant", "b")], edges: [...small().edges, edge("participant:b", "agrees_with", "statement:a.S1")] };
  expect(refs(pathOf(createModel(graph), "participant:b", options()).nodes, createModel(graph))).toEqual(["F1", "a.S1", "answer", "b"]);
});
