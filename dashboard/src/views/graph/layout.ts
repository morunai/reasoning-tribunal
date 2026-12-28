/** From a scene to positions. ELK runs in a worker of its own, so that a dense graph does not block the page. */
import ELK, { type ELK as Elk, type ElkExtendedEdge, type ElkNode } from "elkjs/lib/elk-api.js";
import workerUrl from "elkjs/lib/elk-worker.min.js?url";
import type { NodeType } from "@/lib/bundle-types";
import { readingOrder, type Box, type Point } from "./model";
import type { TracedScene } from "./path";

/** Cards have fixed sizes, which graph.css fills. Then the layout needs no measuring. */
export const SIZE: Record<NodeType, readonly [width: number, height: number]> = {
  answer: [430, 236],
  finding: [320, 88],
  statement: [276, 88],
  ledger_item: [260, 88],
  challenge: [288, 88],
  objection: [276, 88],
  entry: [284, 72],
  next_step: [276, 72],
  participant_answer: [288, 72],
  participant: [200, 40],
  framing: [240, 72],
  synthesis: [240, 72],
  open_question: [276, 72],
};

/** Beside a path the answer is narrower and higher, so that the exhibits at the other end fit too. It stays the largest card. */
const ANSWER_OF_PATH = [290, 316] as const;

/** Characters that fit on a card of that size: two lines, on the answer six or seven of larger type. */
export const claimLength = (type: NodeType) => (type === "answer" ? 215 : Math.floor((SIZE[type][0] - 30) / 4.05));

/** With a path its links are kept short and straight and the columns close, so that more of it is in sight. */
type LaidScene = Pick<TracedScene, "nodes" | "edges"> & { path?: TracedScene["path"] };

export interface Layout {
  boxes: Map<string, Box>;
  /** Corners of each link, from its recorded source to its target. */
  routes: Map<string, Point[]>;
}

/** Above this many links, fewer attempts at avoiding crossings. */
const DENSE = 250;

const COLUMN = 6;

export function toElk(scene: LaidScene): ElkNode {
  const dense = scene.edges.length > DENSE;
  // While only the answer and its findings are there, they would stand in one long column.
  const flat = scene.nodes.length > COLUMN && scene.edges.every((edge) => edge.relation === "in_answer");
  const tight = Boolean(scene.path) && !flat;
  return {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": flat ? "9" : "16",
      "elk.spacing.edgeEdge": tight ? "5" : "7",
      "elk.spacing.edgeNode": "12",
      "elk.spacing.componentComponent": "36",
      "elk.layered.spacing.nodeNodeBetweenLayers": flat ? "48" : tight ? "40" : "60",
      "elk.layered.spacing.edgeNodeBetweenLayers": tight ? "12" : "14",
      "elk.layered.spacing.edgeEdgeBetweenLayers": tight ? "4" : "7",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.considerModelOrder.strategy": dense ? "NONE" : "NODES_AND_EDGES",
      "elk.layered.thoroughness": dense ? "3" : "7",
      "elk.aspectRatio": "1.5",
      ...(flat && { "elk.layered.layering.strategy": "COFFMAN_GRAHAM", "elk.layered.layering.coffmanGraham.layerBound": String(COLUMN) }),
    },
    children: scene.nodes.map(({ id, type }) => {
      const [width, height] = tight && type === "answer" ? ANSWER_OF_PATH : SIZE[type];
      return { id, width, height };
    }),
    edges: scene.edges.map((edge) => {
      const { parent, child } = readingOrder(edge);
      const onPath = scene.path?.steps.has(edge.id);
      return { id: edge.id, sources: [parent], targets: [child], ...(onPath && { layoutOptions: { "elk.layered.priority.straightness": "10", "elk.layered.priority.shortness": "10" } }) };
    }),
  };
}

export function fromElk(root: ElkNode, scene: LaidScene): Layout {
  const boxes = new Map<string, Box>();
  for (const { id, x = 0, y = 0, width = 0, height = 0 } of root.children ?? []) boxes.set(id, { id, x, y, width, height });
  const laid = new Map((root.edges ?? []).map((edge: ElkExtendedEdge) => [edge.id, edge.sections?.[0]]));
  const routes = new Map<string, Point[]>();
  for (const edge of scene.edges) {
    const section = laid.get(edge.id);
    if (!section) continue;
    const points = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint];
    routes.set(edge.id, readingOrder(edge).parent === edge.source ? points : points.reverse());
  }
  return { boxes, routes };
}

/** One layout at a time. A new request ends the one that is still running. */
export class LayoutEngine {
  private elk: Elk | null = null;
  private busy = false;
  private fail: (reason: Error) => void = () => {};

  private worker() {
    const worker = new Worker(workerUrl);
    worker.addEventListener("error", () => {
      this.stop();
      this.fail(new Error("The layout worker could not run."));
    });
    return worker;
  }

  /** The promise of a request that was ended by a newer one never settles. */
  async run(scene: LaidScene): Promise<Layout> {
    if (this.busy) this.stop();
    // ELK does not notice when its worker cannot start.
    const failure = new Promise<never>((_, reject) => (this.fail = reject));
    this.elk ??= new ELK({ workerFactory: () => this.worker() });
    const elk = this.elk;
    this.busy = true;
    try {
      return fromElk(await Promise.race([elk.layout(toElk(scene)), failure]), scene);
    } finally {
      if (this.elk === elk) this.busy = false;
    }
  }

  stop() {
    this.elk?.terminateWorker();
    this.elk = null;
    this.busy = false;
  }
}
