import { describe, expect, test } from "vitest";
import { columnsFor, elbow, facetsOf, GAP_X, mapItems, mapWidth, optionNode, place, ROOT } from "../../../src/views/decision/layout";
import { crossroads, option } from "./fixture";

describe("parts of an option", () => {
  test("empty parts are named instead of drawn", () => {
    const { facets, unstated } = facetsOf(crossroads().options[3]!);
    expect(facets.map((f) => f.id)).toEqual(["requires", "constraints", "reversibility", "failure_scenarios", "refs"]);
    expect(unstated).toEqual(["Not known", "What it gives up"]);
  });
  test("reversibility is always said, also when it is unknown and has no basis", () => {
    expect(facetsOf(option("x")).facets).toEqual([{ id: "reversibility", title: "Undoing it", items: ["Not known whether it can be undone."], refs: [] }]);
  });
});

describe("places on the map", () => {
  const decision = crossroads();
  const columns = columnsFor(1100);

  test("closed options have no parts, open ones have theirs behind them", () => {
    expect(mapItems(decision, new Set()).map((i) => i.id)).toEqual([ROOT, ...decision.options.map((o) => optionNode(o.id))]);
    const ids = mapItems(decision, new Set(["accept"])).map((i) => i.id);
    expect(ids.slice(2, 4)).toEqual([optionNode("accept"), `${optionNode("accept")}/requires`]);
  });

  test("nothing overlaps within a column", () => {
    const items = mapItems(decision, new Set(["ask", "stay"]));
    const heights = new Map(items.map((item, i) => [item.id, 60 + (i % 5) * 37]));
    const { at, height } = place(items, heights, columns);
    for (const kind of ["option", "facet"] as const) {
      const column = items.filter((i) => i.kind === kind).map((i) => ({ ...at.get(i.id)!, h: heights.get(i.id)! }));
      expect(new Set(column.map((n) => n.x)).size).toBe(1);
      column.slice(1).forEach((n, i) => expect(n.y).toBeGreaterThan(column[i]!.y + column[i]!.h));
      for (const n of column) expect(n.y + n.h).toBeLessThanOrEqual(height);
    }
  });

  test("an open option is level with its first part", () => {
    const { at } = place(mapItems(decision, new Set(["stay"])), new Map(), columns);
    expect(at.get(`${optionNode("stay")}/requires`)!.y).toBe(at.get(optionNode("stay"))!.y);
  });

  test("columns fill the room between their smallest and largest width", () => {
    expect(mapWidth(columnsFor(1100))).toBe(1100);
    expect(columnsFor(300).facet).toBe(280);
    expect(columnsFor(4000).facet).toBe(480);
  });
});

test("lines end where they should and never overshoot", () => {
  expect(elbow(0, 10, GAP_X, 10)).toBe("M0 10H56");
  expect(elbow(0, 10, 56, 110)).toBe("M0 10H20L28 18V102L36 110H56");
  expect(elbow(0, 110, 56, 10)).toBe("M0 110H20L28 102V18L36 10H56");
  expect(elbow(0, 0, 56, 6)).toBe("M0 0H25L28 3V3L31 6H56");
});
