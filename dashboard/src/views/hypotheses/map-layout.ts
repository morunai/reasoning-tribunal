/**
 * Places the relation map: hypotheses in one column in the order of the bundle, the items they link to in another, and
 * the alternatives as arcs on the far side. Same input, same picture. Distance and size mean nothing.
 */
import { isRejected, type CitedLink, type MatrixRow, type Pair } from "./model";

export const SIZE = { hypothesis: { width: 272, height: 132 }, item: { width: 256, height: 64 }, port: { width: 128, height: 22 } };
const GAP = { columns: 170, hypotheses: 36, items: 14 };
const ARC = { first: 44, step: 26 };

export interface Box {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Port extends CitedLink {
  /** Middle of the port, from the top of its item. */
  offset: number;
}
export interface ItemBox extends Box {
  row: MatrixRow;
  ports: Port[];
}
export interface Line {
  id: string;
  /** Ids of the boxes it joins. */
  source: string;
  target: string;
  path: string;
}
export interface MapLayout {
  hypotheses: Box[];
  items: ItemBox[];
  links: (Line & { side: CitedLink["side"] })[];
  alternatives: (Line & { pair: Pair })[];
  /** How far the arcs reach to the left of the hypotheses. */
  arcs: number;
  height: number;
}

/** Stacks boxes of the given heights and centres the stack in `total`. */
function stack(heights: number[], gap: number, total: number): number[] {
  let y = (total - heights.reduce((sum, h) => sum + h, 0) - gap * Math.max(0, heights.length - 1)) / 2;
  return heights.map((height) => {
    const at = y;
    y += height + gap;
    return at;
  });
}
const extent = (heights: number[], gap: number) => heights.reduce((sum, h) => sum + h, 0) + gap * Math.max(0, heights.length - 1);

/** Evenly spread points along a side. */
const along = (box: Box, index: number, count: number) => box.y + (box.height * (index + 1)) / (count + 1);

export function layoutMap(ids: readonly string[], rows: readonly MatrixRow[], pairs: readonly Pair[]): MapLayout {
  const position = new Map(ids.map((id, i) => [id, i]));
  const drawn = rows
    .map((row) => ({ row, links: ids.flatMap((id) => (row.cells.get(id) ?? []).filter((c) => !isRejected(c.link))) }))
    .filter(({ links }) => links.length);
  // An item stands near the hypotheses that link to it, which keeps lines from crossing. Ties keep the given order.
  const middle = (links: CitedLink[]) => links.reduce((sum, c) => sum + position.get(c.hypothesis)!, 0) / links.length;
  drawn.sort((a, b) => middle(a.links) - middle(b.links));

  const itemHeights = drawn.map(({ links }) => Math.max(SIZE.item.height, links.length * SIZE.port.height + 12));
  const hypothesisHeights = ids.map(() => SIZE.hypothesis.height);
  const itemExtent = extent(itemHeights, GAP.items);
  const spread = ids.length ? (itemExtent - extent(hypothesisHeights, 0)) / ids.length : 0;
  const gap = Math.max(GAP.hypotheses, spread);
  const height = Math.max(itemExtent, extent(hypothesisHeights, gap));

  const hypothesisY = stack(hypothesisHeights, gap, height);
  const hypotheses = ids.map((id, i): Box => ({ id, x: 0, y: hypothesisY[i]!, ...SIZE.hypothesis }));
  const itemY = stack(itemHeights, GAP.items, height);
  const itemX = SIZE.hypothesis.width + GAP.columns;
  const items = drawn.map(({ row, links }, i): ItemBox => {
    const top = (itemHeights[i]! - links.length * SIZE.port.height) / 2;
    return {
      id: row.key,
      x: itemX,
      y: itemY[i]!,
      width: SIZE.port.width + SIZE.item.width,
      height: itemHeights[i]!,
      row,
      ports: links.map((c, n) => ({ ...c, offset: top + (n + 0.5) * SIZE.port.height })),
    };
  });

  const outgoing = new Map(ids.map((id) => [id, items.flatMap((item) => item.ports.filter((p) => p.hypothesis === id).map((port) => ({ item, port })))]));
  const links = hypotheses.flatMap((box) => {
    const all = outgoing.get(box.id)!;
    return all.map(({ item, port }, n) => {
      const [x1, y1, x2, y2] = [box.x + box.width, along(box, n, all.length), item.x, item.y + port.offset];
      const bend = (x2 - x1) / 2;
      return { id: `${box.id} ${item.id} ${port.side} ${n}`, source: box.id, target: item.id, side: port.side, path: `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}` };
    });
  });

  const known = pairs.filter((p) => position.has(p.a) && position.has(p.b));
  // Short arcs lie inside long ones; two arcs over the same stretch never share a lane.
  const lanes: Pair[][] = [];
  const range = (p: Pair) => [position.get(p.a)!, position.get(p.b)!] as const;
  const overlap = (p: Pair, q: Pair) => range(p)[0] < range(q)[1] && range(q)[0] < range(p)[1];
  for (const pair of [...known].sort((p, q) => range(p)[1] - range(p)[0] - (range(q)[1] - range(q)[0]))) {
    const free = lanes.find((lane) => !lane.some((other) => overlap(pair, other)));
    if (free) free.push(pair);
    else lanes.push([pair]);
  }
  const reach = (p: Pair) => ARC.first + ARC.step * lanes.findIndex((lane) => lane.includes(p));
  // On each hypothesis, arcs that come from above end above those that leave downwards.
  const ends = new Map(
    ids.map((id) => {
      const other = (p: Pair) => position.get(p.a === id ? p.b : p.a)!;
      const own = position.get(id)!;
      const order = (p: Pair) => (other(p) < own ? -1 / (own - other(p)) : 1 / (other(p) - own));
      return [id, known.filter((p) => p.a === id || p.b === id).sort((p, q) => order(p) - order(q))];
    }),
  );
  const end = (id: string, pair: Pair) => along(hypotheses[position.get(id)!]!, ends.get(id)!.indexOf(pair), ends.get(id)!.length);
  const alternatives = known.map((pair) => {
    const [y1, y2, x] = [end(pair.a, pair), end(pair.b, pair), -reach(pair)];
    const r = Math.min(12, Math.abs(y2 - y1) / 2);
    // Straight runs with cut corners, unlike the curves of the links.
    return { id: `${pair.a} ${pair.b}`, source: pair.a, target: pair.b, pair, path: `M0,${y1} H${x + r} L${x},${y1 + r} V${y2 - r} L${x + r},${y2} H0` };
  });

  return { hypotheses, items, links, alternatives, arcs: Math.max(0, ...known.map(reach)), height };
}
