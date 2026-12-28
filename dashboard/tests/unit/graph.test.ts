import { describe, expect, it } from "vitest";
import type { NodeType, Relation } from "../../src/lib/bundle-types";
import {
  admit, bevelled, collapse, createModel, expand, frame, fullView, groupIsOpen, neighbour, NO_FILTERS, outline, RELATIONS, reveal, scene, search, showGroup, startView, toggle, TYPES,
  type Box, type Filters,
} from "../../src/views/graph/model";
import { hiddenWords, RELATION, TYPE } from "../../src/views/graph/words";
import { demo, full } from "../fixtures/bundles";
import { large, small } from "./graph-fixture";

const model = createModel(small());
const start = startView(model);
const drawn = (view = start, filters: Filters = NO_FILTERS, limit?: number) => scene(model, view, filters, limit).nodes.map((n) => n.ref).sort();
const without = (types: NodeType[], relations: Relation[] = []): Filters => ({ types: new Set(types), relations: new Set(relations) });
const runs = [demo(), full()].flatMap((bundle) => bundle.arms.flatMap((arm) => (arm.tribunal ? [arm.tribunal] : [])));

describe("expansion", () => {
  it("starts with the answer and the findings it names", () => {
    expect(drawn()).toEqual(["F1", "answer"]);
  });
  it("shows all findings when the answer names none", () => {
    const graph = small();
    graph.edges = graph.edges.filter((e) => e.relation !== "in_answer");
    const other = createModel(graph);
    expect(scene(other, startView(other), NO_FILTERS).nodes.map((n) => n.ref)).toEqual(["answer", "F1", "F2"]);
  });
  it("opens everything beneath a finding, and one step of anything else", () => {
    const view = expand(model, start, "finding:F1");
    expect(drawn(view)).toEqual(["F1", "a.C1", "a.C2", "a.S1", "answer", "audit1.O1", "b.X1", "b.X10", "notes:1"]);
    const single = createModel({ ...small(), edges: small().edges.filter((e) => e.relation !== "in_answer") });
    const one = expand(single, { roots: new Set(["statement:a.S1"]), expanded: new Set() }, "statement:a.S1");
    expect(scene(single, one, NO_FILTERS).nodes.map((n) => n.ref).sort()).toEqual(["a.C1", "a.C2", "a.S1", "b.X1"]);
  });
  it("forgets on closing what was open beneath, but keeps what is open elsewhere", () => {
    expect(collapse(model, expand(model, start, "finding:F1"), "finding:F1")).toEqual(start);
    const both = expand(model, showGroup(model.groups.find((g) => g.id === "findings")!, expand(model, start, "finding:F1"), true), "finding:F2");
    const closed = toggle(model, both, "finding:F1");
    expect(closed.expanded.has("ledger_item:a.C1")).toBe(true);
    expect(closed.expanded.has("statement:a.S1")).toBe(false);
    expect(drawn(closed)).toEqual(["F1", "F2", "a.C1", "answer", "notes:1"]);
  });
  it("can show every object and link", () => {
    for (const graph of [small(), large(), ...runs.map((run) => run.graph)]) {
      const any = createModel(graph);
      const all = scene(any, fullView(any), NO_FILTERS);
      expect(all.nodes).toHaveLength(graph.nodes.length);
      expect(all.edges).toHaveLength(graph.edges.length);
      expect(all.hidden).toEqual({ closed: 0, filtered: 0, limited: 0 });
    }
  });
  it("enters a ring of statements that nothing else names", () => {
    expect(model.groups.find((g) => g.id === "rest")!.roots).toEqual(["statement:b.S9", "statement:b.S7"]);
  });
});

describe("filters and limit", () => {
  const open = expand(model, start, "finding:F1");
  it("hides what is reached only through a hidden object or link", () => {
    expect(drawn(open, without(["statement"]))).toEqual(["F1", "answer", "audit1.O1", "notes:1"]);
    expect(drawn(open, without([], ["rests_on"]))).not.toContain("a.C1");
  });
  it("keeps a challenge that is linked in another way", () => {
    const view = scene(model, open, without([], ["challenges"]));
    expect(view.nodes.map((n) => n.ref)).toContain("b.X1");
    expect(view.edges.every((e) => e.relation !== "challenges")).toBe(true);
  });
  it("accounts for every object that is not drawn", () => {
    const { nodes, hidden } = scene(model, open, without(["ledger_item"]), 4);
    expect(nodes[0]!.ref).toBe("answer");
    expect(nodes).toHaveLength(4);
    expect(hidden).toEqual({ closed: 5, filtered: 3, limited: 2 });
    expect(nodes.length + hidden.closed + hidden.filtered + hidden.limited).toBe(model.nodes.size);
    expect(hiddenWords(hidden)).toBe("10 objects hidden: 5 not opened, 3 by filters, 2 over the limit");
  });
});

describe("search", () => {
  it("puts references first and finds wordings without their marks", () => {
    expect(search(model.graph, "b.x1")).toEqual(["challenge:b.X1", "challenge:b.X10"]);
    expect(search(model.graph, "dau XANH")).toEqual(["ledger_item:a.C2"]);
    expect(search(model.graph, "  ")).toEqual([]);
    expect(search(model.graph, "gate")).toHaveLength(7);
  });
  it("opens the way to a hidden object and nothing else", () => {
    const view = reveal(model, start, "challenge:b.X10");
    expect([...view.expanded].sort()).toEqual(["answer:answer", "finding:F1", "ledger_item:a.C2", "statement:a.S1"]);
    expect(view.roots).toEqual(start.roots);
    expect(reveal(model, view, "challenge:b.X10")).toBe(view);
  });
  it("draws a starting point when nothing shown leads there", () => {
    expect(drawn(reveal(model, start, "statement:b.S8"))).toEqual(["F1", "answer", "b.S7", "b.S8"]);
  });
  it("can reveal every object", () => {
    for (const { id, ref } of model.graph.nodes) expect(drawn(reveal(model, start, id))).toContain(ref);
  });
  it("lifts only the filter that is in the way, if that is enough", () => {
    const view = reveal(model, start, "challenge:b.X1");
    const filters = without(["challenge", "entry"]);
    expect([...admit(model, view, filters, "challenge:b.X1").types]).toEqual(["entry"]);
    expect(admit(model, view, without(["statement"]), "challenge:b.X1")).toBe(NO_FILTERS);
    expect(admit(model, view, without(["entry"]), "challenge:b.X1").types.has("entry")).toBe(true);
  });
});

describe("outline", () => {
  it("has the same objects as the canvas, for every run", () => {
    for (const graph of [small(), large(), ...runs.map((run) => run.graph)]) {
      const any = createModel(graph);
      const rows = outline(any, fullView(any), NO_FILTERS);
      expect(new Set(rows.flatMap((row) => row.node?.id ?? [])).size).toBe(graph.nodes.length);
      expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
      expect(rows.length).toBeLessThanOrEqual(graph.nodes.length + graph.edges.length + 7);
      const keys = new Set(rows.map((row) => row.key));
      for (const row of rows) if (row.parent) expect(keys.has(row.parent)).toBe(true);
    }
  });
  it("lists the contents of a shared object once and points there", () => {
    const rows = outline(model, fullView(model), NO_FILTERS).filter((row) => row.node?.ref === "a.C1");
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.open)).toEqual([true, null]);
    expect(rows[1]!.listed).toBe(rows[0]!.key);
  });
  it("keeps groups closed until one of their objects is wanted", () => {
    const rest = model.groups.find((g) => g.id === "rest")!;
    expect(outline(model, start, NO_FILTERS).find((row) => row.group === "rest")).toMatchObject({ node: null, open: false, count: 2, level: 1 });
    const view = reveal(model, start, "statement:b.S9");
    expect(groupIsOpen(rest, view)).toBe(true);
    expect(outline(model, view, NO_FILTERS).some((row) => row.node?.ref === "b.S9")).toBe(true);
  });
  it("counts positions for assistive technology", () => {
    const top = outline(model, start, NO_FILTERS).filter((row) => row.level === 1);
    expect(top.map((row) => row.position)).toEqual(top.map((_, i) => i + 1));
    expect(top.every((row) => row.siblings === top.length)).toBe(true);
  });
});

describe("geometry", () => {
  const box = (id: string, x: number, y: number): Box => ({ id, x, y, width: 100, height: 40 });
  const boxes = [box("a", 0, 100), box("b", 200, 0), box("c", 200, 100), box("d", 200, 200), box("e", 500, 100)];
  it("goes to the nearest card in a direction", () => {
    expect(neighbour(boxes, boxes[0]!, "right")!.id).toBe("c");
    expect(neighbour(boxes, boxes[2]!, "down")!.id).toBe("d");
    expect(neighbour(boxes, boxes[2]!, "left")!.id).toBe("a");
    expect(neighbour(boxes, boxes[4]!, "right")).toBeNull();
  });
  it("cuts corners and keeps the ends", () => {
    expect(bevelled([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }], 5)).toBe("M0 0L45 0L50 5L50 50");
    expect(bevelled([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 50 }], 5)).toBe("M0 0L2 0L4 5L4 50");
  });
  it("centres what fits and keeps the first card in sight otherwise", () => {
    const pane = { width: 456, height: 456 };
    expect(frame([box("a", 0, 0)], pane, 0.5)).toEqual({ x: 178, y: 208, zoom: 1 });
    const wide = frame([box("a", 0, 0), box("z", 5000, 0)], pane, 0.5)!;
    expect(wide).toMatchObject({ x: 28, zoom: 0.5 });
    expect(frame([], pane, 0.5)).toBeNull();
  });
});

it("has words for every kind and relation, and none of them speaks of causes", () => {
  expect(Object.keys(TYPE).sort()).toEqual([...TYPES].sort());
  expect(Object.keys(RELATION).sort()).toEqual([...RELATIONS].sort());
  expect(JSON.stringify(RELATION)).not.toMatch(/caus|leads to|because/i);
});
