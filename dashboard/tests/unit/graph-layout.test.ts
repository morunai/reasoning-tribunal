/** The layout itself, with ELK in this process instead of a worker. */
import { createRequire } from "node:module";
import type { ELK } from "elkjs/lib/elk-api.js";
import { expect, it } from "vitest";
import { fromElk, SIZE, toElk } from "../../src/views/graph/layout";
import { createModel, fullView, NO_FILTERS, scene, startView } from "../../src/views/graph/model";
import { demo } from "../fixtures/bundles";
import { large, small } from "./graph-fixture";

const Elk = createRequire(import.meta.url)("elkjs") as new () => ELK;
const run = demo().arms.find((arm) => arm.id === "D")!.tribunal!;

it.each([
  ["small", small()],
  ["demonstration", run.graph],
  ["large", large()],
])("places every card and link of the %s graph", { timeout: 30_000 }, async (_, graph) => {
  const model = createModel(graph);
  for (const view of [startView(model), fullView(model)]) {
    const all = scene(model, view, NO_FILTERS);
    const { boxes, routes } = fromElk(await new Elk().layout(toElk(all)), all);
    expect(boxes.size).toBe(all.nodes.length);
    expect(routes.size).toBe(all.edges.length);
    const cards = [...boxes.values()];
    for (const [i, a] of cards.entries())
      for (const b of cards.slice(i + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        if (!apart) throw new Error(`${a.id} lies on ${b.id}`);
      }
    // A route runs from the recorded source to the recorded target.
    for (const { id, source, target } of all.edges) {
      const route = routes.get(id)!;
      const touches = (at: { x: number; y: number }, card: string) => {
        const { x, y, width, height } = boxes.get(card)!;
        return at.x >= x - 1 && at.x <= x + width + 1 && at.y >= y - 1 && at.y <= y + height + 1;
      };
      expect(touches(route[0]!, source) && touches(route.at(-1)!, target), id).toBe(true);
    }
  }
});

it("does not put many findings into one column", async () => {
  const model = createModel(run.graph);
  const start = scene(model, startView(model), NO_FILTERS);
  const { boxes } = fromElk(await new Elk().layout(toElk(start)), start);
  const height = Math.max(...[...boxes.values()].map((box) => box.y + box.height));
  expect(height).toBeLessThan((SIZE.finding[1] + 40) * 7);
});
