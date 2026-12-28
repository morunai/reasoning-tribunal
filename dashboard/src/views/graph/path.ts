/**
 * The path of one object: from the exhibits beneath it, through premises and statements, to the object itself and on to
 * the answer. Recorded links only, so it can hold less than the trace that the run computed: that one also counts
 * premises which another participant read in the same passage.
 */
import type { Edge, NodeType, Relation } from "@/lib/bundle-types";
import { NO_FILTERS, readingOrder, scene, type Filters, type Model, type Scene, type View } from "./model";

/** What an object names as its source, basis or quote. */
const DOWN = new Set<Relation>(["derived_from", "rests_on", "cites"]);
const SUPPORT = new Set<Relation>([...DOWN, "in_answer"]);
const DISPUTES = new Set<Relation>(["challenges", "objects_to"]);
const ANSWERED = new Set<Relation>(["answered_by_revision", "answered_by_withdrawal"]);
/** What an object of these kinds is about. Its path begins with that link. */
const ABOUT = new Set<Relation>(["challenges", "objects_to", "agrees_with"]);
const ABOUT_TYPES = new Set<NodeType>(["challenge", "objection", "participant"]);

export interface PathOptions {
  /** Down to the exhibits and up to the answer. Without it: what is one link away. */
  source: boolean;
  challenges: boolean;
  revisions: boolean;
}

export interface Path {
  anchor: string;
  /** Everything on the path. The rest is dimmed. */
  nodes: ReadonlySet<string>;
  /** Those of them that are drawn even if nobody has opened the way to them. */
  adds: ReadonlySet<string>;
  /** Place of each link in the order of drawing: exhibits first, then towards the answer, disputes last. */
  steps: ReadonlyMap<string, number>;
  length: number;
  /** What lies beneath the object, without the object. */
  beneath: ReadonlySet<string>;
  /** Challenges and audit objections aimed at the object or at something beneath it, shown or not. */
  disputes: { id: string; standing: boolean }[];
  /** The object and what lies beneath it, as far as the wording was changed or taken back. */
  revised: string[];
  answered: boolean;
}

export function pathOf(model: Model, anchor: string, options: PathOptions, filters: Filters = NO_FILTERS, changed: ReadonlySet<string> = new Set()): Path {
  const type = model.nodes.get(anchor)!.type;
  const far = options.source ? Infinity : 1;
  const passes = (edge: Edge, id: string, relations: ReadonlySet<Relation>) =>
    relations.has(edge.relation) && !filters.relations.has(edge.relation) && !filters.types.has(model.nodes.get(id)!.type);

  /** Breadth first; `from` keeps the first way to each object. */
  const walk = (index: Model["children"], relationsAt: (id: string) => ReadonlySet<Relation>, most: number) => {
    const depth = new Map([[anchor, 0]]);
    const from = new Map<string, string>();
    const links: { edge: Edge; at: number }[] = [];
    for (const [at, level] of depth) {
      if (level >= most) continue;
      for (const next of index.get(at) ?? []) {
        for (const edge of next.edges) {
          if (!passes(edge, next.id, relationsAt(at))) continue;
          links.push({ edge, at: level });
          if (!depth.has(next.id)) {
            depth.set(next.id, level + 1);
            from.set(next.id, at);
          }
        }
      }
    }
    return { depth, from, links };
  };

  // The answer names nearly everything. Its path stops at its findings; each of them has a path of its own.
  const down = type === "answer" ? walk(model.children, () => SUPPORT, 1) : walk(model.children, () => DOWN, far);
  const up = walk(model.parents, (id) => (id === anchor && ABOUT_TYPES.has(type) ? new Set([...SUPPORT, ...ABOUT]) : SUPPORT), far);

  const beneath = new Set([...down.depth.keys()].filter((id) => id !== anchor));
  const nodes = new Set([anchor, ...beneath, ...up.depth.keys()]);
  const adds = new Set([anchor]);
  const answer = [...up.depth.keys()].find((id) => model.nodes.get(id)!.type === "answer");
  if (options.source) {
    for (const id of beneath) adds.add(id);
    // One way to the answer is enough; an exhibit can have dozens.
    for (let id = answer; id !== undefined; id = up.from.get(id)) adds.add(id);
  }

  const steps = new Map<string, number>();
  const deepest = down.links.reduce((most, { at }) => Math.max(most, at), -1);
  for (const { edge, at } of down.links) steps.set(edge.id, deepest - at);
  for (const { edge, at } of up.links) if (!steps.has(edge.id)) steps.set(edge.id, deepest + 1 + at);
  let last = Math.max(-1, ...steps.values());

  const disputes = new Map<string, boolean>();
  const revised = new Set<string>();
  const shown: Edge[] = [];
  for (const id of [anchor, ...beneath]) {
    if (changed.has(model.nodes.get(id)!.ref)) revised.add(id);
    for (const child of model.children.get(id) ?? []) {
      for (const edge of child.edges) {
        if (DISPUTES.has(edge.relation)) disputes.set(child.id, disputes.get(child.id) || edge.attributes.standing === true);
        if (ANSWERED.has(edge.relation)) revised.add(id);
        if ((options.challenges && passes(edge, child.id, DISPUTES)) || (options.revisions && passes(edge, child.id, ANSWERED))) shown.push(edge);
      }
    }
  }
  // A challenge that is itself selected, and the change made in reply to it.
  if (options.revisions) for (const parent of model.parents.get(anchor) ?? []) shown.push(...parent.edges.filter((edge) => passes(edge, parent.id, ANSWERED)));
  if (shown.length) last += 1;
  for (const edge of shown) {
    if (!steps.has(edge.id)) steps.set(edge.id, last);
    for (const id of [edge.source, edge.target]) {
      nodes.add(id);
      adds.add(id);
    }
  }
  return {
    anchor, nodes, adds, steps, beneath,
    length: last + 1,
    disputes: [...disputes].map(([id, standing]) => ({ id, standing })),
    revised: [...revised],
    answered: answer !== undefined,
  };
}

export interface Focus {
  anchor: string;
  options: PathOptions;
  /** References of objects whose wording the run changed. */
  changed: ReadonlySet<string>;
}

export interface TracedScene extends Scene {
  path: Path | null;
}

/** The scene, and with a focus the path of one object in it, whether or not the reader has opened the way to it. */
export function tracedScene(model: Model, view: View, filters: Filters, limit: number, focus: Focus | null): TracedScene {
  const type = focus && model.nodes.get(focus.anchor)?.type;
  if (!focus || !type || filters.types.has(type)) return { ...scene(model, view, filters, limit), path: null };
  const path = pathOf(model, focus.anchor, focus.options, filters, focus.changed);
  const passed = new Set([...scene(model, view, filters).nodes.map((node) => node.id), ...path.adds]);
  const open = new Set([...scene(model, view, NO_FILTERS).nodes.map((node) => node.id), ...pathOf(model, focus.anchor, focus.options).adds, ...passed]);
  // When there are too many, the path is what stays.
  const kept = passed.size > limit ? new Set([...path.adds, ...passed].slice(0, limit)) : passed;
  return {
    nodes: [...kept].map((id) => model.nodes.get(id)!),
    edges: model.graph.edges.filter((edge) => kept.has(edge.source) && kept.has(edge.target) && !filters.relations.has(edge.relation)),
    hidden: { closed: model.nodes.size - open.size, filtered: open.size - passed.size, limited: passed.size - kept.size },
    path,
  };
}

/**
 * Which object the path belongs to after another one was opened. A finding always gets its own path. Anything else that
 * stands on the present path keeps it, so that a reader can look at each exhibit without losing the finding.
 */
export function nextAnchor(model: Model, path: Path | null, id: string, drawn: boolean): string | null {
  if (model.nodes.get(id)?.type === "finding") return id;
  if (path?.nodes.has(id)) return path.anchor;
  return drawn ? id : (path?.anchor ?? null);
}

/** A link is drawn from what lies further from the answer to what lies nearer. True when that is against its recorded direction. */
export const drawnBackwards = (edge: Edge) => readingOrder(edge).parent === edge.source;
