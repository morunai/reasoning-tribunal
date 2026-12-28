/**
 * What the argument graph shows, as pure functions. The canvas and the outline use the same ones, so that they cannot
 * tell different stories.
 *
 * The recorded links form a web, not a tree. To open and close things, every link gets a reading order: what one opens
 * (`parent`) and what appears beneath it (`child`). A challenge stands beneath what it disputes, an exhibit beneath
 * what quotes it. This order is about the screen only; each link keeps its recorded direction.
 */
import type { Edge, Graph, Node, NodeType, Relation } from "@/lib/bundle-types";

export const TYPES: NodeType[] = [
  "answer", "finding", "statement", "ledger_item", "challenge", "objection", "entry",
  "next_step", "participant_answer", "participant", "framing", "synthesis", "open_question",
];
export const RELATIONS: Relation[] = [
  "in_answer", "derived_from", "rests_on", "cites", "challenges",
  "answered_by_revision", "answered_by_withdrawal", "objects_to", "agrees_with",
];

/** Relations whose source appears beneath their target. */
const UPWARD = new Set<Relation>(["in_answer", "challenges", "answered_by_revision", "answered_by_withdrawal", "objects_to", "agrees_with"]);

export const readingOrder = (edge: Edge) =>
  UPWARD.has(edge.relation) ? { parent: edge.target, child: edge.source } : { parent: edge.source, child: edge.target };

export type GroupId = "answer" | "findings" | "steps" | "answers" | "frame" | "questions" | "rest";

/** Starting points. Together their contents reach every object of the graph. */
export interface Group {
  id: GroupId;
  roots: string[];
}

export interface Child {
  id: string;
  /** Every link between the two, for example a challenge and the revision that answered it. */
  edges: Edge[];
}

export interface Model {
  graph: Graph;
  nodes: Map<string, Node>;
  children: Map<string, Child[]>;
  parents: Map<string, Child[]>;
  groups: Group[];
}

const byType = (nodes: Map<string, Node>) => (a: Child, b: Child) =>
  TYPES.indexOf(nodes.get(a.id)!.type) - TYPES.indexOf(nodes.get(b.id)!.type);

export function createModel(graph: Graph): Model {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const children = new Map<string, Child[]>();
  const parents = new Map<string, Child[]>();
  const link = (index: Map<string, Child[]>, from: string, to: string, edge: Edge) => {
    let list = index.get(from);
    if (!list) index.set(from, (list = []));
    const known = list.find((item) => item.id === to);
    if (known) known.edges.push(edge);
    else list.push({ id: to, edges: [edge] });
  };
  for (const edge of graph.edges) {
    if (!nodes.has(edge.source) || !nodes.has(edge.target)) continue;
    const { parent, child } = readingOrder(edge);
    link(children, parent, child, edge);
    link(parents, child, parent, edge);
  }
  for (const list of children.values()) list.sort(byType(nodes));

  const model: Model = { graph, nodes, children, parents, groups: [] };
  const of = (...types: NodeType[]) => graph.nodes.filter((node) => types.includes(node.type)).map((node) => node.id);
  const answer = of("answer");
  const inAnswer = new Set(answer.flatMap((id) => (children.get(id) ?? []).map((c) => c.id)));
  const named: Group[] = [
    { id: "answer", roots: answer },
    { id: "findings", roots: of("finding").filter((id) => !inAnswer.has(id)) },
    { id: "steps", roots: of("next_step") },
    { id: "answers", roots: of("participant_answer") },
    { id: "frame", roots: of("framing", "synthesis").filter((id) => children.has(id)) },
    { id: "questions", roots: of("open_question") },
  ];
  // What none of these leads to. Its own tops come first; a ring without a top is entered where the bundle lists it.
  const reached = reach(model, named.flatMap((group) => group.roots), () => true, NO_FILTERS);
  const left = graph.nodes.filter((node) => !reached.has(node.id)).map((node) => node.id);
  const rest: string[] = [];
  for (const id of [...left.filter((id) => !parents.has(id)), ...left]) {
    if (reached.has(id)) continue;
    rest.push(id);
    for (const below of reach(model, [id], () => true, NO_FILTERS)) reached.add(below);
  }
  model.groups = [...named, { id: "rest" as const, roots: rest }].filter((group) => group.roots.length > 0);
  return model;
}

export interface Filters {
  types: ReadonlySet<NodeType>;
  relations: ReadonlySet<Relation>;
}
/** The sets hold what is hidden. */
export const NO_FILTERS: Filters = { types: new Set(), relations: new Set() };

export interface View {
  /** Starting points that are shown. */
  roots: ReadonlySet<string>;
  /** Objects whose contents are shown. */
  expanded: ReadonlySet<string>;
}

/** The answer and its findings. Without a basis for the answer, all findings. */
export function startView(model: Model): View {
  const answer = model.groups.find((group) => group.id === "answer")?.roots ?? [];
  const based = answer.some((id) => model.children.has(id));
  const findings = model.groups.find((group) => group.id === "findings")?.roots ?? [];
  return { roots: new Set(based ? answer : [...answer, ...findings]), expanded: new Set(answer) };
}

export const fullView = (model: Model): View => ({
  roots: new Set(model.groups.flatMap((group) => group.roots)),
  expanded: new Set(model.children.keys()),
});

export const shownChildren = (model: Model, id: string, filters: Filters): Child[] => {
  const list = model.children.get(id) ?? [];
  if (!filters.types.size && !filters.relations.size) return list;
  return list.flatMap((child) => {
    if (filters.types.has(model.nodes.get(child.id)!.type)) return [];
    const edges = child.edges.filter((edge) => !filters.relations.has(edge.relation));
    return edges.length ? [{ id: child.id, edges }] : [];
  });
};

/** Breadth first, so that a limit keeps what is nearest to the starting points. */
function reach(model: Model, roots: Iterable<string>, isOpen: (id: string) => boolean, filters: Filters): Set<string> {
  const seen = new Set<string>();
  for (const id of roots) {
    const node = model.nodes.get(id);
    if (node && !filters.types.has(node.type)) seen.add(id);
  }
  // A set visits what is added while it is walked.
  for (const id of seen) if (isOpen(id)) for (const child of shownChildren(model, id, filters)) seen.add(child.id);
  return seen;
}

export interface Scene {
  nodes: Node[];
  edges: Edge[];
  /** Why the others are not there. Their sum and `nodes` make up the whole graph. */
  hidden: { closed: number; filtered: number; limited: number };
}

export function scene(model: Model, view: View, filters: Filters, limit = Infinity): Scene {
  const isOpen = (id: string) => view.expanded.has(id);
  const open = reach(model, view.roots, isOpen, NO_FILTERS);
  const passed = filters.types.size || filters.relations.size ? reach(model, view.roots, isOpen, filters) : open;
  const kept = new Set([...passed].slice(0, limit));
  return {
    nodes: [...kept].map((id) => model.nodes.get(id)!),
    edges: model.graph.edges.filter((edge) => kept.has(edge.source) && kept.has(edge.target) && !filters.relations.has(edge.relation)),
    hidden: { closed: model.nodes.size - open.size, filtered: open.size - passed.size, limited: passed.size - kept.size },
  };
}

/** What a finding leads to is opened in one go; everything else opens one step at a time. */
const OPENS_THROUGH = new Set<NodeType>(["statement", "ledger_item"]);

export function expand(model: Model, view: View, id: string): View {
  const expanded = new Set(view.expanded).add(id);
  if (model.nodes.get(id)?.type === "finding") {
    const through = (at: string) => at === id || OPENS_THROUGH.has(model.nodes.get(at)!.type);
    for (const below of reach(model, [id], through, NO_FILTERS)) if (through(below) && model.children.has(below)) expanded.add(below);
  }
  return { ...view, expanded };
}

/** Closes an object, and what was open only because of it, so that opening it again starts afresh. */
export function collapse(model: Model, view: View, id: string): View {
  const expanded = new Set(view.expanded);
  expanded.delete(id);
  const before = reach(model, view.roots, (at) => view.expanded.has(at), NO_FILTERS);
  const after = reach(model, view.roots, (at) => expanded.has(at), NO_FILTERS);
  for (const open of view.expanded) if (before.has(open) && !after.has(open)) expanded.delete(open);
  return { ...view, expanded };
}

/** Everything beneath one object, for the outline on a narrow screen. Goes through findings, statements and premises. */
export function expandBranch(model: Model, view: View, id: string): View {
  const through = (at: string) => at === id || BRANCH.has(model.nodes.get(at)!.type);
  const expanded = new Set(view.expanded);
  for (const at of reach(model, [id], through, NO_FILTERS)) if (through(at) && model.children.has(at)) expanded.add(at);
  return { ...view, expanded };
}
const BRANCH = new Set<NodeType>(["finding", ...OPENS_THROUGH]);

export const toggle = (model: Model, view: View, id: string): View =>
  view.expanded.has(id) ? collapse(model, view, id) : expand(model, view, id);

/** A group is open in the outline as soon as one of its objects is a starting point of the canvas. */
export const groupIsOpen = (group: Group, view: View) => group.roots.some((id) => view.roots.has(id));

export function showGroup(group: Group, view: View, show: boolean): View {
  const roots = new Set(view.roots);
  for (const id of group.roots) {
    if (show) roots.add(id);
    else roots.delete(id);
  }
  return { ...view, roots };
}

/** Opens the shortest way to an object. Of several, the one from something that is already shown wins. */
export function reveal(model: Model, view: View, id: string): View {
  if (!model.nodes.has(id)) return view;
  const shown = reach(model, view.roots, (at) => view.expanded.has(at), NO_FILTERS);
  if (shown.has(id)) return view;
  const climb = (isTop: (id: string) => boolean): string[] | null => {
    const from = new Map<string, string | null>([[id, null]]);
    for (const [at] of from) {
      if (isTop(at)) {
        const path: string[] = [];
        for (let step: string | null = at; step !== null; step = from.get(step) ?? null) path.push(step);
        return path;
      }
      for (const parent of model.parents.get(at) ?? []) if (!from.has(parent.id)) from.set(parent.id, at);
    }
    return null;
  };
  const starts = new Set(model.groups.flatMap((group) => group.roots));
  const path = climb((at) => shown.has(at)) ?? climb((at) => starts.has(at)) ?? [id];
  return { roots: shown.has(path[0]!) ? view.roots : new Set(view.roots).add(path[0]!), expanded: new Set([...view.expanded, ...path.slice(0, -1)]) };
}

/** Filters without those that would keep an object, or the way to it, out of sight. */
export function admit(model: Model, view: View, filters: Filters, id: string): Filters {
  if (scene(model, view, filters).nodes.some((node) => node.id === id)) return filters;
  const type = model.nodes.get(id)?.type;
  const less = { ...filters, types: new Set([...filters.types].filter((t) => t !== type)) };
  return scene(model, view, less).nodes.some((node) => node.id === id) ? less : NO_FILTERS;
}

// Letters without their marks, so that a search works from any keyboard.
export const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[đĐ]/g, "d").toLowerCase().trim();

/** References first: exact, then those that start with the term. Then wordings, in the order of the bundle. */
export function search(graph: Graph, term: string, textOf: (node: Node) => string = (node) => node.label): string[] {
  const wanted = fold(term);
  if (!wanted) return [];
  const ranked: { id: string; rank: number }[] = [];
  for (const node of graph.nodes) {
    const ref = fold(node.ref);
    const rank = ref === wanted ? 0 : ref.startsWith(wanted) ? 1 : ref.includes(wanted) ? 2 : fold(textOf(node)).includes(wanted) ? 3 : -1;
    if (rank >= 0) ranked.push({ id: node.id, rank });
  }
  return ranked.sort((a, b) => a.rank - b.rank).map((hit) => hit.id);
}

export interface Row {
  /** Unique within the outline. One object can stand in several places. */
  key: string;
  /** Null for the heading of a group. */
  node: Node | null;
  group: GroupId;
  parent: string | null;
  level: number;
  position: number;
  siblings: number;
  /** Links to the row above it in the tree. */
  edges: Edge[];
  /** Null when there is nothing beneath. */
  open: boolean | null;
  count: number;
  /** Key of the row where the contents of this object are already listed. */
  listed: string | null;
}

export const groupKey = (id: GroupId) => `group:${id}`;

/**
 * The same graph as a tree, as one flat list of the visible rows. The contents of an object are listed once, at its
 * first open place. Without that, shared premises would repeat without end.
 */
export function outline(model: Model, view: View, filters: Filters): Row[] {
  const rows: Row[] = [];
  const listed = new Map<string, string>();
  const add = (child: Child, group: GroupId, parent: string | null, level: number, position: number, siblings: number) => {
    const node = model.nodes.get(child.id)!;
    const key = `${parent ?? group}/${child.id}`;
    const below = shownChildren(model, child.id, filters);
    const elsewhere = listed.get(child.id) ?? null;
    const open = below.length === 0 || elsewhere ? null : view.expanded.has(child.id);
    rows.push({ key, node, group, parent, level, position, siblings, edges: child.edges, open, count: below.length, listed: below.length ? elsewhere : null });
    if (!open) return;
    listed.set(child.id, key);
    below.forEach((next, i) => add(next, group, key, level + 1, i + 1, below.length));
  };
  const tops = model.groups
    .map((group) => ({ ...group, roots: group.roots.filter((id) => !filters.types.has(model.nodes.get(id)!.type)) }))
    .filter((group) => group.roots.length > 0);
  const siblings = tops.reduce((sum, group) => sum + (group.id === "answer" ? group.roots.length : 1), 0);
  let position = 0;
  for (const group of tops) {
    const { id, roots } = group;
    if (id === "answer") {
      for (const root of roots) add({ id: root, edges: [] }, id, null, 1, ++position, siblings);
      continue;
    }
    const open = groupIsOpen(group, view);
    const key = groupKey(id);
    rows.push({ key, node: null, group: id, parent: null, level: 1, position: ++position, siblings, edges: [], open, count: roots.length, listed: null });
    if (open) roots.forEach((root, i) => add({ id: root, edges: [] }, id, key, 2, i + 1, roots.length));
  }
  return rows;
}

export interface Box {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Direction = "left" | "right" | "up" | "down";

/** The nearest box in a direction. A step to the side counts more than one ahead, so that keys follow rows and columns. */
export function neighbour(boxes: Iterable<Box>, from: Box, direction: Direction): Box | null {
  const middle = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  const start = middle(from);
  let best: Box | null = null;
  let least = Infinity;
  for (const box of boxes) {
    if (box.id === from.id) continue;
    const to = middle(box);
    const [dx, dy] = [to.x - start.x, to.y - start.y];
    const [ahead, aside] = direction === "right" ? [dx, dy] : direction === "left" ? [-dx, dy] : direction === "down" ? [dy, dx] : [-dy, dx];
    if (ahead <= 1) continue;
    const cost = ahead + 2.5 * Math.abs(aside);
    if (cost < least) [best, least] = [box, cost];
  }
  return best;
}

export interface Point {
  x: number;
  y: number;
}

/** An SVG path along right-angled lines whose corners are cut. */
export function bevelled(points: Point[], cut = 7): string {
  const [first, ...others] = points;
  if (!first) return "";
  let path = `M${first.x} ${first.y}`;
  others.forEach((corner, i) => {
    const before = i === 0 ? first : others[i - 1]!;
    const after = others[i + 1];
    if (!after) {
      path += `L${corner.x} ${corner.y}`;
      return;
    }
    const near = (other: Point) => {
      const length = Math.hypot(other.x - corner.x, other.y - corner.y) || 1;
      const t = Math.min(cut, length / 2) / length;
      return `${+(corner.x + (other.x - corner.x) * t).toFixed(1)} ${+(corner.y + (other.y - corner.y) * t).toFixed(1)}`;
    };
    path += `L${near(before)}L${near(after)}`;
  });
  return path;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

/** The part of the canvas that shows these boxes. When they do not fit at a readable size, the first one stays in sight. */
export function frame(boxes: Box[], pane: { width: number; height: number }, least: number, most = 1, margin = 28): Viewport | null {
  const first = boxes[0];
  if (!first || !pane.width || !pane.height) return null;
  const axis = (at: "x" | "y", size: "width" | "height") => {
    const from = Math.min(...boxes.map((box) => box[at]));
    const to = Math.max(...boxes.map((box) => box[at] + box[size]));
    return { from, length: to - from, room: Math.max(1, pane[size] - 2 * margin), start: first[at], own: first[size] };
  };
  const [x, y] = [axis("x", "width"), axis("y", "height")];
  const zoom = Math.min(most, Math.max(least, Math.min(x.room / x.length, y.room / y.length)));
  const place = ({ from, length, room, start, own }: typeof x, lead: boolean) => {
    if (length * zoom <= room + 1) return margin + (room - length * zoom) / 2 - from * zoom;
    // Not further than needed: no empty strip at the far end while something is cut off here.
    return lead ? Math.max(margin - start * zoom, margin + room - (from + length) * zoom) : margin + room / 2 - (start + own / 2) * zoom;
  };
  return { x: place(x, true), y: place(y, false), zoom };
}
