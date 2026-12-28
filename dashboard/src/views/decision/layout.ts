/** What the decision map holds and where it stands. Pure: the measured heights come in, positions go out. */
import type { Decision, DecisionOption } from "@/lib/bundle-types";

export type FacetId = "requires" | "constraints" | "uncertainties" | "opportunity_costs" | "reversibility" | "failure_scenarios" | "refs";

export interface Facet {
  id: FacetId;
  title: string;
  /** Sentences. Empty for `refs`, which are links. */
  items: string[];
  refs: string[];
}

export const REVERSIBILITY: Record<DecisionOption["reversibility"]["level"], string> = {
  easily_reversible: "Easy to undo",
  partly_reversible: "Can be undone in part",
  hard_to_reverse: "Hard to undo",
  unknown: "Not known whether it can be undone",
};

/** The parts of an option that say something, and the titles of those that do not. */
export function facetsOf(option: DecisionOption): { facets: Facet[]; unstated: string[] } {
  const { level, basis } = option.reversibility;
  const all: Facet[] = [
    { id: "requires", title: "Requires", items: option.requires, refs: [] },
    { id: "constraints", title: "Constraints", items: option.constraints, refs: [] },
    { id: "uncertainties", title: "Not known", items: option.uncertainties, refs: [] },
    { id: "opportunity_costs", title: "What it gives up", items: option.opportunity_costs, refs: [] },
    { id: "reversibility", title: "Undoing it", items: [`${REVERSIBILITY[level]}.${basis ? ` ${basis}` : ""}`], refs: [] },
    { id: "failure_scenarios", title: "How it could go wrong", items: option.failure_scenarios, refs: [] },
    { id: "refs", title: "Linked to", items: [], refs: option.refs },
  ];
  const says = (facet: Facet) => facet.items.length + facet.refs.length > 0;
  return { facets: all.filter(says), unstated: all.filter((f) => !says(f)).map((f) => f.title) };
}

export type MapItem =
  | { id: string; kind: "root"; parent: null }
  | { id: string; kind: "option"; parent: string; option: DecisionOption }
  | { id: string; kind: "facet"; parent: string; option: DecisionOption; facet: Facet };

export const ROOT = "decision";
export const optionNode = (id: string) => `option/${id}`;

/** The nodes in reading order: the question, then each option followed by its parts if it is open. */
export const mapItems = (decision: Decision, open: ReadonlySet<string>): MapItem[] => [
  { id: ROOT, kind: "root", parent: null },
  ...decision.options.flatMap((option): MapItem[] => [
    { id: optionNode(option.id), kind: "option", parent: ROOT, option },
    ...(open.has(option.id)
      ? facetsOf(option).facets.map((facet): MapItem => ({ id: `${optionNode(option.id)}/${facet.id}`, kind: "facet", parent: optionNode(option.id), option, facet }))
      : []),
  ]),
];

/** Horizontal room between columns, where the lines run. */
export const GAP_X = 56;
const GAP_FACET = 10;
const GAP_OPTION = 28;
/** Lines meet a node this far below its top edge, level with its label. */
export const PORT_Y = 22;

export interface Columns {
  root: number;
  option: number;
  facet: number;
}

/** Column widths for the room there is. Below the smallest widths the map is wider than its frame and can be moved. */
export function columnsFor(width: number): Columns {
  const root = width >= 1000 ? 232 : 200;
  const option = width >= 1000 ? 288 : 256;
  return { root, option, facet: Math.round(Math.min(480, Math.max(280, width - root - option - 2 * GAP_X))) };
}

export const mapWidth = (c: Columns) => c.root + c.option + c.facet + 2 * GAP_X;

export interface Placed {
  x: number;
  y: number;
  width: number;
}

/** Tops are aligned, so that the question and each open option stay level with the first of their branches. */
export function place(items: readonly MapItem[], heights: ReadonlyMap<string, number>, columns: Columns): { at: Map<string, Placed>; height: number } {
  const GUESS = 110;
  const h = (id: string) => heights.get(id) ?? GUESS;
  const at = new Map<string, Placed>();
  const optionX = columns.root + GAP_X;
  const facetX = optionX + columns.option + GAP_X;
  let y = 0;
  let bottom = 0;
  for (const item of items) {
    if (item.kind === "root") {
      at.set(item.id, { x: 0, y: 0, width: columns.root });
      bottom = h(item.id);
    } else if (item.kind === "option") {
      at.set(item.id, { x: optionX, y, width: columns.option });
      let facetY = y;
      for (const facet of items) {
        if (facet.parent !== item.id) continue;
        at.set(facet.id, { x: facetX, y: facetY, width: columns.facet });
        facetY += h(facet.id) + GAP_FACET;
      }
      const end = Math.max(y + h(item.id), facetY - GAP_FACET);
      bottom = Math.max(bottom, end);
      y = end + GAP_OPTION;
    }
  }
  return { at, height: bottom };
}

/** A line that runs level, down a shared trunk with cut corners, and level again. */
export function elbow(sx: number, sy: number, tx: number, ty: number, cut = 8): string {
  const x = (sx + tx) / 2;
  const down = ty - sy;
  if (Math.abs(down) < 1) return `M${sx} ${sy}H${tx}`;
  const c = Math.min(cut, Math.abs(down) / 2, Math.abs(tx - sx) / 2);
  const s = Math.sign(down);
  return `M${sx} ${sy}H${x - c}L${x} ${sy + s * c}V${ty - s * c}L${x + c} ${ty}H${tx}`;
}
