/**
 * The argument behind one conclusion, as pure functions. The map and the outline use the same ones, so that they cannot
 * tell different stories.
 *
 * The recorded links form a web, not a tree. To open things step by step, every link gets a reading order: what one
 * opens (`parent`) and what appears beneath it (`child`). A challenge stands beneath what it disputes, a passage beneath
 * what quotes it. This order is about the screen only; each link keeps its recorded direction.
 */
import type { Change, Edge, Graph, Node, NodeType, Relation } from "@/lib/bundle-types";

export const TYPES: NodeType[] = [
  "answer", "finding", "statement", "ledger_item", "challenge", "objection", "entry",
  "next_step", "participant_answer", "participant", "framing", "synthesis", "open_question",
];

/** Relations whose source appears beneath their target. */
const UPWARD = new Set<Relation>(["in_answer", "challenges", "answered_by_revision", "answered_by_withdrawal", "objects_to", "agrees_with"]);

export const readingOrder = (edge: Edge) =>
  UPWARD.has(edge.relation) ? { parent: edge.target, child: edge.source } : { parent: edge.source, child: edge.target };

/** What one object can open, one at a time, in this order. */
export const FACETS = ["support", "quotes", "challenges", "earlier", "agreement"] as const;
export type Facet = (typeof FACETS)[number];

const FACET_OF: Record<Relation, Facet> = {
  in_answer: "support",
  derived_from: "support",
  rests_on: "support",
  cites: "quotes",
  challenges: "challenges",
  objects_to: "challenges",
  answered_by_revision: "challenges",
  answered_by_withdrawal: "challenges",
  agrees_with: "agreement",
};

/** An object of the graph, or the wording that a statement had before the run changed it. */
export interface Item {
  id: string;
  /** What the evidence panel opens. For an earlier wording the object that was reworded. */
  ref: string;
  node: Node | null;
  /** Set for an earlier wording. The graph has no object for it; the run lists it among its changes. */
  change: Change | null;
}

export interface Child {
  id: string;
  /** Every link between the two, for example a challenge and the revision that answered it. None for an earlier wording. */
  edges: Edge[];
}

export interface Step {
  facet: Facet;
  children: Child[];
}

export type GroupId = "answer" | "named" | "findings" | "steps" | "answers" | "frame" | "questions" | "rest";

export interface Model {
  items: Map<string, Item>;
  /** By reference, for addresses and for the evidence panel. */
  byRef: Map<string, string>;
  steps: Map<string, Step[]>;
  parents: Map<string, Child[]>;
  /** Where one can start. Together their contents reach every object of the graph. */
  groups: { id: GroupId; roots: string[] }[];
}

const NO_STEPS: Step[] = [];
export const stepsOf = (model: Model, id: string): Step[] => model.steps.get(id) ?? NO_STEPS;

const textBefore = ({ before }: Change) => (typeof before === "string" ? before : (before?.text ?? ""));

export function createModel(graph: Graph, changes: readonly Change[] = []): Model {
  const items = new Map<string, Item>(graph.nodes.map((node) => [node.id, { id: node.id, ref: node.ref, node, change: null }]));
  const byRef = new Map(graph.nodes.map((node) => [node.ref, node.id]));
  const parents = new Map<string, Child[]>();
  const opened = new Map<string, Map<Facet, Child[]>>();
  const put = (list: Child[], id: string, edge: Edge | null) => {
    let known = list.find((child) => child.id === id);
    if (!known) list.push((known = { id, edges: [] }));
    if (edge) known.edges.push(edge);
  };
  const beneath = (parent: string, facet: Facet) => {
    let facets = opened.get(parent);
    if (!facets) opened.set(parent, (facets = new Map()));
    let list = facets.get(facet);
    if (!list) facets.set(facet, (list = []));
    return list;
  };
  for (const edge of graph.edges) {
    if (!items.has(edge.source) || !items.has(edge.target)) continue;
    const { parent, child } = readingOrder(edge);
    put(beneath(parent, FACET_OF[edge.relation]), child, edge);
    let above = parents.get(child);
    if (!above) parents.set(child, (above = []));
    put(above, parent, edge);
  }
  changes.forEach((change, i) => {
    const of = byRef.get(change.ref);
    // Only a change of words has an earlier wording to show. A new label or other sources stand in the evidence panel.
    if (!of || !textBefore(change) || (change.after !== null && textBefore(change) === textBefore({ ...change, before: change.after }))) return;
    const id = `earlier:${i}:${change.ref}`;
    items.set(id, { id, ref: change.ref, node: null, change });
    put(beneath(of, "earlier"), id, null);
  });
  const order = (child: Child) => {
    const type = items.get(child.id)!.node?.type;
    return type ? TYPES.indexOf(type) : TYPES.length;
  };
  const steps = new Map(
    [...opened].map(([id, facets]) => [id, FACETS.flatMap((facet) => (facets.has(facet) ? [{ facet, children: facets.get(facet)!.sort((a, b) => order(a) - order(b)) }] : []))]),
  );

  const model: Model = { items, byRef, steps, parents, groups: [] };
  const of = (...types: NodeType[]) => graph.nodes.filter((node) => types.includes(node.type)).map((node) => node.id);
  const answer = of("answer");
  const inAnswer = new Set(answer.flatMap((id) => stepsOf(model, id).flatMap((step) => (step.facet === "support" ? step.children.map((c) => c.id) : []))));
  const findings = of("finding");
  const known: Model["groups"] = [
    { id: "answer", roots: answer },
    { id: "named", roots: findings.filter((id) => inAnswer.has(id)) },
    { id: "findings", roots: findings.filter((id) => !inAnswer.has(id)) },
    { id: "steps", roots: of("next_step") },
    { id: "answers", roots: of("participant_answer") },
    { id: "frame", roots: of("framing", "synthesis").filter((id) => steps.has(id)) },
    { id: "questions", roots: of("open_question") },
  ];
  // What none of these leads to. Its own tops come first; a ring without a top is entered where the bundle lists it.
  const reached = new Set(known.flatMap((group) => group.roots.flatMap((id) => [...reach(model, id)])));
  const left = graph.nodes.filter((node) => !reached.has(node.id)).map((node) => node.id);
  const rest: string[] = [];
  for (const id of [...left.filter((id) => !parents.has(id)), ...left]) {
    if (reached.has(id)) continue;
    rest.push(id);
    for (const below of reach(model, id)) reached.add(below);
  }
  model.groups = [...known, { id: "rest" as const, roots: rest }].filter((group) => group.roots.length > 0);
  return model;
}

/** An object and everything that can be opened beneath it. */
export function reach(model: Model, root: string): Set<string> {
  const seen = new Set([root]);
  // A set visits what is added while it is walked.
  for (const id of seen) for (const step of stepsOf(model, id)) for (const child of step.children) seen.add(child.id);
  return seen;
}

/** One step the reader has opened. */
export interface Opened {
  id: string;
  facet: Facet;
  /** Also what lies beyond the first few. */
  all: boolean;
}
/** In the order in which the steps were opened. */
export type View = readonly Opened[];

/** So many objects of one step are shown before the reader asks for the others. */
export const FIRST = 12;
/** The map never holds more. The outline has the rest. */
export const LIMIT = 40;

export const openedStep = (view: View, id: string, facet: Facet) => view.find((step) => step.id === id && step.facet === facet);

/** The conclusion with its first step: what it is derived from. */
export function startView(model: Model, root: string): View {
  const first = stepsOf(model, root)[0];
  return first ? [{ id: root, facet: first.facet, all: false }] : [];
}

export interface Link {
  from: string;
  to: string;
  facet: Facet;
  edges: Edge[];
}

export interface Shown {
  /** In the order of discovery, the conclusion first. */
  ids: string[];
  links: Link[];
  /** Everything beneath the conclusion, shown or not, without the conclusion. */
  beneath: number;
  /** Opened, but over the limit. */
  limited: number;
}

/** What is on screen. Breadth first, so that a limit keeps what is nearest to the conclusion. */
export function shown(model: Model, root: string, view: View, limit = Infinity): Shown {
  const ids = new Set([root]);
  const links: Link[] = [];
  const over = new Set<string>();
  for (const id of ids) {
    for (const { facet, children } of stepsOf(model, id)) {
      const step = openedStep(view, id, facet);
      if (!step) continue;
      for (const child of step.all ? children : children.slice(0, FIRST)) {
        if (!ids.has(child.id) && ids.size >= limit) {
          over.add(child.id);
          continue;
        }
        ids.add(child.id);
        links.push({ from: id, to: child.id, facet, edges: child.edges });
      }
    }
  }
  return { ids: [...ids], links, beneath: reach(model, root).size - 1, limited: over.size };
}

/** Without the steps of objects that are no longer on screen, so that opening one again starts afresh. */
function prune(model: Model, root: string, view: View): View {
  const ids = new Set(shown(model, root, view).ids);
  return view.every((step) => ids.has(step.id)) ? view : view.filter((step) => ids.has(step.id));
}

export const close = (model: Model, root: string, view: View, id: string, facet?: Facet): View =>
  prune(model, root, view.filter((step) => step.id !== id || (facet !== undefined && step.facet !== facet)));

/** One way from the conclusion to an object, both included. */
export function wayTo(links: readonly Link[], root: string, id: string): string[] {
  const way = [id];
  while (way[0] !== root) {
    const link = links.find((l) => l.to === way[0] && !way.includes(l.from));
    if (!link) return [id];
    way.unshift(link.from);
  }
  return way;
}

/**
 * Opens a step. When the map would then hold more than `limit`, the steps opened longest ago are closed, but none on
 * the way to the new one. `closed` counts them, so that the screen can say so.
 */
export function open(model: Model, root: string, view: View, step: Opened, limit = Infinity): { view: View; closed: number } {
  let next: View = [...view.filter((s) => s.id !== step.id || s.facet !== step.facet), step];
  const keep = new Set(wayTo(shown(model, root, next).links, root, step.id));
  let closed = 0;
  for (;;) {
    const now = shown(model, root, next);
    if (now.ids.length <= limit) break;
    const oldest = next.find((s) => s !== step && !keepsWay(now.links, s, keep));
    if (!oldest) break;
    const pruned = prune(model, root, next.filter((s) => s !== oldest));
    closed += next.length - pruned.length;
    next = pruned;
  }
  return { view: next, closed };
}
const keepsWay = (links: readonly Link[], step: Opened, way: ReadonlySet<string>) => way.has(step.id) && links.some((l) => l.from === step.id && l.facet === step.facet && way.has(l.to));

/** The same step for everything on screen at once. `beneath` goes down as far as there is something to rest on. */
export const STAGES = ["beneath", "quotes", "challenges", "earlier"] as const;
export type Stage = (typeof STAGES)[number];

export interface StageState {
  /** Different objects that the stage shows for what is on screen now. */
  count: number;
  open: boolean;
  /** False: the map would hold more than its limit. */
  fits: boolean;
  /** The view after the switch is used. */
  next: View;
}

export function stage(model: Model, root: string, view: View, which: Stage, limit = Infinity): StageState {
  const facet: Facet = which === "beneath" ? "support" : which;
  const covers = (id: string) => which !== "beneath" || id !== root;
  let next = view;
  for (;;) {
    const missing = shown(model, root, next).ids.filter((id) => covers(id) && !openedStep(next, id, facet) && stepsOf(model, id).some((s) => s.facet === facet));
    // Challenges can be disputed themselves; one round is one step, except for what a claim rests on.
    if (!missing.length) break;
    next = [...next, ...missing.map((id) => ({ id, facet, all: false }))];
    if (which !== "beneath") break;
  }
  const after = shown(model, root, next);
  const count = new Set(after.links.filter((link) => link.facet === facet && covers(link.from)).map((link) => link.to)).size;
  const isOpen = next === view && count > 0;
  return {
    count,
    open: isOpen,
    fits: after.ids.length <= limit,
    next: isOpen ? prune(model, root, view.filter((step) => step.facet !== facet || !covers(step.id))) : next,
  };
}

/**
 * Where the objects of one step stand that are beneath the conclusion but not on screen, so that "0" is never the whole
 * answer. `first`: only these count, when any of them is there, such as the serious challenges that the run names itself.
 */
export function deeper(model: Model, root: string, view: View, facet: Facet, first: readonly string[] = []): string[] {
  const here = new Set(shown(model, root, view).ids);
  const below = [...reach(model, root)].flatMap((id) => stepsOf(model, id).flatMap((step) => (step.facet === facet ? step.children.map((child) => child.id) : [])));
  const hidden = [...new Set(below)].filter((id) => !here.has(id));
  const named = hidden.filter((id) => first.includes(model.items.get(id)!.ref));
  return named.length ? named : hidden;
}

/** Opens every step on the shortest way from the conclusion to an object. */
export function openWay(model: Model, root: string, view: View, id: string, limit = Infinity): { view: View; closed: number } {
  const from = new Map<string, { id: string; facet: Facet; at: number }>();
  const queue = [root];
  for (let i = 0; i < queue.length && !from.has(id); i += 1) {
    for (const { facet, children } of stepsOf(model, queue[i]!)) {
      children.forEach((child, at) => {
        if (child.id === root || from.has(child.id)) return;
        from.set(child.id, { id: queue[i]!, facet, at });
        queue.push(child.id);
      });
    }
  }
  const way: { id: string; facet: Facet; at: number }[] = [];
  for (let step = from.get(id); step; step = from.get(step.id)) way.unshift(step);
  let [next, closed] = [view, 0];
  for (const { id: at, facet, at: position } of way) {
    if (openedStep(next, at, facet) && position < FIRST) continue;
    const opened = open(model, root, next, { id: at, facet, all: position >= FIRST }, limit);
    next = opened.view;
    closed += opened.closed;
  }
  return { view: next, closed };
}

export interface Row {
  /** Unique within the outline. One object can stand in several places. */
  key: string;
  kind: "object" | "step" | "more";
  /** The object, or the one whose step this is. */
  id: string;
  facet: Facet | null;
  parent: string | null;
  level: number;
  position: number;
  siblings: number;
  /** Links to the object above it. */
  edges: Edge[];
  /** Null when there is nothing beneath. */
  open: boolean | null;
  /** How many objects a step holds, or how many are left. */
  count: number;
  /** Key of the row where the contents of this object are already listed. */
  listed: string | null;
}

/**
 * The same argument as a tree, as one flat list of the visible rows: an object, its steps, their objects. The contents
 * of an object are listed once, at its first open place. Without that, shared premises would repeat without end.
 */
export function outline(model: Model, root: string, view: View): Row[] {
  const rows: Row[] = [];
  const listed = new Map<string, string>();
  const add = (child: Child, facet: Facet | null, parent: string | null, level: number, position: number, siblings: number) => {
    const { id, edges } = child;
    const key = parent ? `${parent}/${id}` : id;
    const steps = stepsOf(model, id);
    const elsewhere = listed.get(id) ?? null;
    const isOpen = steps.length === 0 || elsewhere ? null : steps.some((step) => openedStep(view, id, step.facet));
    const count = steps.reduce((sum, step) => sum + step.children.length, 0);
    rows.push({ key, kind: "object", id, facet, parent, level, position, siblings, edges, open: isOpen, count, listed: steps.length ? elsewhere : null });
    if (!isOpen) return;
    listed.set(id, key);
    steps.forEach((step, i) => {
      const own = openedStep(view, id, step.facet);
      const at = `${key}#${step.facet}`;
      const { length } = step.children;
      rows.push({ key: at, kind: "step", id, facet: step.facet, parent: key, level: level + 1, position: i + 1, siblings: steps.length, edges: [], open: Boolean(own), count: length, listed: null });
      if (!own) return;
      const here = own.all ? step.children : step.children.slice(0, FIRST);
      const inStep = here.length + (here.length < length ? 1 : 0);
      here.forEach((next, n) => add(next, step.facet, at, level + 2, n + 1, inStep));
      if (here.length < length) rows.push({ key: `${at}+`, kind: "more", id, facet: step.facet, parent: at, level: level + 2, position: inStep, siblings: inStep, edges: [], open: null, count: length - here.length, listed: null });
    });
  };
  add({ id: root, edges: [] }, null, null, 1, 1, 1);
  return rows;
}
