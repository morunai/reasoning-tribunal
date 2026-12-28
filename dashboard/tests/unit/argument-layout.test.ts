import { describe, expect, it } from "vitest";
import { ANCHOR, columns, columnWidth, GAP, line, neighbour, place, type Box } from "../../src/research/argument/layout";
import { createModel, shown, type View } from "../../src/research/argument/model";
import { demo } from "../fixtures/bundles";
import { large, small } from "./argument-fixture";

const run = demo().arms.find((arm) => arm.id === "D")!.tribunal!;
const height = (id: string) => 80 + (id.length % 7) * 12;

describe("places", () => {
  it.each([
    ["small", createModel(small())],
    ["demonstration", createModel(run.graph, run.changes)],
    ["large", createModel(large())],
  ])("puts every card of the %s argument somewhere, and none on another", (_, model) => {
    const all: View = [...model.steps].flatMap(([id, steps]) => steps.map(({ facet }) => ({ id, facet, all: true })));
    for (const { roots } of model.groups) {
      for (const root of roots.slice(0, 6)) {
        const now = shown(model, root, all, 60);
        const cols = columns(now);
        const boxes = place(cols, 260, height);
        expect(new Set(cols.order)).toEqual(new Set(now.ids));
        expect(cols.order).toHaveLength(now.ids.length);
        expect(boxes.size).toBe(now.ids.length);
        expect(boxes.get(root)).toMatchObject({ x: 0, y: 0 });
        const cards = [...boxes.values()];
        for (const [i, a] of cards.entries())
          for (const b of cards.slice(i + 1)) {
            const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
            if (!apart) throw new Error(`${a.id} lies on ${b.id}`);
          }
      }
    }
  });
  it("begins what hangs on a card at its height", () => {
    const boxes = place(columns({ ids: ["a", "b", "c"], links: [{ from: "a", to: "b", facet: "support", edges: [] }, { from: "a", to: "c", facet: "quotes", edges: [] }] }), 260, () => 100);
    expect(boxes.get("b")).toMatchObject({ x: 260 + GAP.x, y: 0 });
    expect(boxes.get("c")).toMatchObject({ x: 260 + GAP.x, y: 100 + GAP.y });
  });
  it("shares the room, but never below a width that can be read", () => {
    expect(columnWidth(3, 1136)).toBe(349);
    expect(columnWidth(1, 1136)).toBe(420);
    expect(columnWidth(5, 690)).toBe(244);
  });
});

describe("lines and keys", () => {
  const box = (id: string, x: number, y: number): Box => ({ id, x, y, width: 100, height: 40 });
  it("run from the side of one card to the side of the other", () => {
    expect(line(box("a", 0, 0), box("b", 144, 0))).toBe(`M100 ${ANCHOR}H144`);
    const bent = line(box("a", 0, 0), box("b", 144, 200));
    expect(bent.startsWith(`M100 ${ANCHOR}`)).toBe(true);
    expect(bent.endsWith("H144")).toBe(true);
    expect(bent).not.toContain("NaN");
  });
  it("go to the nearest card in a direction", () => {
    const boxes = [box("a", 0, 100), box("b", 200, 0), box("c", 200, 100), box("d", 200, 200), box("e", 500, 100)];
    expect(neighbour(boxes, boxes[0]!, "right")!.id).toBe("c");
    expect(neighbour(boxes, boxes[2]!, "down")!.id).toBe("d");
    expect(neighbour(boxes, boxes[2]!, "left")!.id).toBe("a");
    expect(neighbour(boxes, boxes[4]!, "right")).toBeNull();
  });
});
