/** From what is shown to places on the map: the conclusion at the left, every step one column further right. */
import type { Link, Shown } from "./model";

export interface Box {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Between two columns, and between two cards of a column. */
export const GAP = { x: 44, y: 12 } as const;
const WIDTH = { least: 244, most: 420 } as const;
/** Where a line meets a card: at the height of its first line of text. */
export const ANCHOR = 21;

export interface Columns {
  /** Column of each object, 0 for the conclusion. */
  at: Map<string, number>;
  count: number;
  /** The card that each one hangs on. Its other links are drawn as well, but do not move it. */
  parent: Map<string, string>;
  /** Depth first, which is the order of reading and of the Tab key. */
  order: string[];
}

/** Every card stands to the right of all that name it. Objects that name each other keep the place they were found in. */
export function columns({ ids, links }: Pick<Shown, "ids" | "links">): Columns {
  const root = ids[0]!;
  const below = new Map<string, Link[]>();
  for (const link of links) below.set(link.from, [...(below.get(link.from) ?? []), link]);
  const at = new Map([[root, 0]]);
  const settle = (id: string, trail: ReadonlySet<string>) => {
    for (const { to } of below.get(id) ?? []) {
      if (trail.has(to) || (at.get(to) ?? 0) >= at.get(id)! + 1) continue;
      at.set(to, at.get(id)! + 1);
      settle(to, new Set(trail).add(to));
    }
  };
  settle(root, new Set([root]));
  const parent = new Map<string, string>();
  for (const { from, to } of links) if (!parent.has(to) && to !== root && at.get(from) === at.get(to)! - 1) parent.set(to, from);
  const order: string[] = [];
  const visit = (id: string) => {
    order.push(id);
    for (const { to } of below.get(id) ?? []) if (parent.get(to) === id && !order.includes(to)) visit(to);
  };
  visit(root);
  // Objects that name each other in a ring can be left without a card one column before them. They stand at the end.
  for (const id of ids) if (!order.includes(id)) visit(id);
  return { at, count: Math.max(...at.values()) + 1, parent, order };
}

/** The columns share the room. Below a width that can be read the map becomes wider than its place and scrolls sideways. */
export const columnWidth = (count: number, room: number) => Math.round(Math.min(WIDTH.most, Math.max(WIDTH.least, (room - (count - 1) * GAP.x) / count)));

/** Cards that hang on one another begin at the same height, and every branch has a band of its own, so nothing overlaps. */
export function place(cols: Columns, width: number, height: (id: string) => number): Map<string, Box> {
  const boxes = new Map<string, Box>();
  const hanging = new Map<string, string[]>();
  for (const id of cols.order) {
    const parent = cols.parent.get(id);
    if (parent) hanging.set(parent, [...(hanging.get(parent) ?? []), id]);
  }
  const put = (id: string, top: number): number => {
    const own = height(id);
    boxes.set(id, { id, x: cols.at.get(id)! * (width + GAP.x), y: top, width, height: own });
    let next = top;
    for (const child of hanging.get(id) ?? []) next = put(child, next) + GAP.y;
    return Math.max(top + own, next - GAP.y);
  };
  let next = 0;
  for (const id of cols.order) if (!boxes.has(id)) next = put(id, next) + GAP.y;
  return boxes;
}

/** A line from the right side of one card to the left side of another, with round corners. */
export function line(from: Box, to: Box, round = 8): string {
  const start = { x: from.x + from.width, y: from.y + ANCHOR };
  const end = { x: to.x, y: to.y + ANCHOR };
  if (start.y === end.y && end.x > start.x) return `M${start.x} ${start.y}H${end.x}`;
  const bend = start.x + GAP.x / 2;
  const down = Math.sign(end.y - start.y) || 1;
  const right = end.x > bend ? 1 : -1;
  const r = Math.min(round, Math.abs(end.y - start.y) / 2);
  return `M${start.x} ${start.y}H${bend - r}Q${bend} ${start.y} ${bend} ${start.y + down * r}V${end.y - down * r}Q${bend} ${end.y} ${bend + right * r} ${end.y}H${end.x}`;
}

export type Direction = "left" | "right" | "up" | "down";

/** The nearest card in a direction. A step to the side counts more than one ahead, so that keys follow rows and columns. */
export function neighbour(boxes: Iterable<Box>, from: Box, direction: Direction): Box | null {
  let best: Box | null = null;
  let least = Infinity;
  for (const box of boxes) {
    if (box.id === from.id) continue;
    // Measured where the lines meet the cards: cards of one row begin at the same height.
    const [dx, dy] = [box.x - from.x, box.y - from.y];
    const [ahead, aside] = direction === "right" ? [dx, dy] : direction === "left" ? [-dx, dy] : direction === "down" ? [dy, dx] : [-dy, dx];
    if (ahead <= 1) continue;
    const cost = ahead + 2.5 * Math.abs(aside);
    if (cost < least) [best, least] = [box, cost];
  }
  return best;
}
