import { BaseEdge, Handle, Panel, Position, ReactFlow, ReactFlowProvider, useReactFlow, useViewportStore, type Edge, type EdgeProps, type Node, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { Maximize, Minus, Plus } from "lucide-react";
import { createContext, use, useEffect, useMemo, useState, type CSSProperties, type FocusEvent, type ReactNode } from "react";
import { useArmScope } from "@/app/arm-context";
import { isStill } from "@/app/settings";
import { useMedia } from "@/app/use-media";
import { Section } from "@/components/shared/layout";
import { ReviewMark } from "@/components/shared/review-mark";
import { KindGlyph, RefLink } from "@/components/shared/ref-link";
import { Button } from "@/components/ui/knowns/button";
import { useInspector } from "@/inspector/inspector-context";
import type { Hypothesis } from "@/lib/bundle-types";
import { KIND, REVIEW } from "@/lib/labels";
import { plural } from "@/lib/format";
import type { Resolved } from "@/lib/resolver";
import { cn } from "@/lib/utils";
import { notesOf } from "./link-table";
import { LinkNotes, PROPOSED, SIDE, SideGlyph, StatedStatus } from "./marks";
import { layoutMap, SIZE, type ItemBox, type MapLayout } from "./map-layout";
import { alternativePairs, countedLinks, isRejected, type Matrix, type Pair } from "./model";
import { useTargets } from "./use-targets";

type HypothesisNode = Node<{ hypothesis: Hypothesis; count: string }, "hypothesis">;
type ItemNode = Node<{ item: ItemBox; target: Resolved | null }, "item">;
type CaptionNode = Node<{ text: string }, "caption">;
type LinkEdge = Edge<{ path: string; dash: string }, "proposed">;

/** Up to this many items, those of a single hypothesis are drawn from the start. */
const FEW = 10;
const DASH = { supporting: "7 4", counter: "2 4", alternative: "12 4 2 4" };
const move = () => ({ duration: isStill() ? 0 : 220 });

/** Takes no part in the picture: lines are placed by the layout, but the library asks for these. */
const Ends = () => (
  <>
    <Handle type="target" position={Position.Left} isConnectable={false} className="opacity-0" />
    <Handle type="source" position={Position.Right} isConnectable={false} className="opacity-0" />
  </>
);

/** An object of the map. A real button, so that Tab, Enter and a screen reader work as everywhere else. */
function MapButton({ id, to, label, className, children }: { id: string; to: string; label: string; className: string; children: ReactNode }) {
  const { open, current } = useInspector();
  const { fitView, getZoom } = useReactFlow();
  const selected = current?.id === id;
  // Brings what the keyboard reaches into the picture.
  const onFocus = ({ currentTarget: button }: FocusEvent<HTMLButtonElement>) => {
    if (!button.matches(":focus-visible")) return;
    const [box, frame] = [button.getBoundingClientRect(), button.closest(".react-flow")!.getBoundingClientRect()];
    const inside = box.left >= frame.left && box.right <= frame.right && box.top >= frame.top && box.bottom <= frame.bottom;
    if (!inside) void fitView({ nodes: [{ id }], minZoom: getZoom(), maxZoom: getZoom(), ...move() });
  };
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      onFocus={onFocus}
      onClick={() => open(to)}
      className={cn("pointer-events-auto border bg-panel text-left hover:border-primary", selected ? "brackets border-primary bg-accent" : "border-border-strong", className)}
    >
      {children}
    </button>
  );
}

function HypothesisBox({ data: { hypothesis: h, count } }: NodeProps<HypothesisNode>) {
  return (
    <>
      <MapButton id={h.id} to={h.id} label={`Hypothesis ${h.id}: ${h.title}. ${count.replace("\n", " ")}`} className="flex size-full flex-col gap-2 border-dashed px-3.5 py-2.5">
        <span className="flex items-center gap-2.5">
          <span className="font-mono text-[13px] font-medium text-primary">{h.id}</span>
          <StatedStatus status={h.epistemic_status} />
        </span>
        <span className="line-clamp-2 text-[14px] leading-snug font-semibold">{h.title}</span>
        <span className="mt-auto text-[11.5px] leading-[1.4] whitespace-pre-line text-muted-foreground tabular-nums">{count}</span>
      </MapButton>
      <Ends />
    </>
  );
}

function ItemBoxNode({ data: { item, target } }: NodeProps<ItemNode>) {
  // As on every reference: the run is named only when it is not the one the analysis is about.
  const scope = useArmScope();
  const label = !target ? `${item.row.ref} (not found)` : target.arm && target.arm !== scope ? target.id : target.ref;
  const name = target ? `${KIND[target.kind]} ${label}` : label;
  const links = item.ports.map((p) => `${SIDE[p.side]} ${p.hypothesis}, ${REVIEW[p.link.review.status]}`).join("; ");
  return (
    <div className="flex size-full">
      <div className="relative flex-none" style={{ width: SIZE.port.width }} aria-hidden>
        {item.ports.map((p, i) => (
          <span
            key={i}
            title={`${p.hypothesis}: ${SIDE[p.side]}, ${REVIEW[p.link.review.status]}`}
            className="absolute inset-x-0 flex items-center gap-1.5 bg-background pl-0.5 text-[12px] font-medium whitespace-nowrap text-(--origin-post_hoc_analysis)"
            style={{ top: p.offset - SIZE.port.height / 2, height: SIZE.port.height }}
          >
            <SideGlyph side={p.side} />
            {SIDE[p.side]}
            <ReviewMark status={p.link.review.status} wordHidden />
          </span>
        ))}
      </div>
      <MapButton id={item.id} to={item.row.ref} label={`${name}: ${links}`} className="chamfer flex min-w-0 flex-1 flex-col justify-center gap-0.5 border-l-[3px] px-3">
        <span className="flex items-center gap-1.5 font-mono text-[12px] text-primary">
          {target && <KindGlyph target={target} />}
          {label}
        </span>
        <span className="line-clamp-2 text-[12px] leading-[1.35]">{target?.text ?? "leads to nothing in the bundle"}</span>
      </MapButton>
      <Ends />
    </div>
  );
}

const Caption = ({ data }: NodeProps<CaptionNode>) => (
  <>
    <span className="label block whitespace-nowrap text-muted-foreground">{data.text}</span>
    <Ends />
  </>
);

/** Whether the inspected object is on the map. Only then are the lines of others pushed back. */
const Dimmed = createContext(false);

function Proposed({ data, source, target }: EdgeProps<LinkEdge>) {
  const { current } = useInspector();
  const touched = current?.id === source || current?.id === target;
  return (
    <BaseEdge
      path={data!.path}
      interactionWidth={0}
      style={{
        stroke: "var(--origin-post_hoc_analysis)",
        strokeWidth: touched ? 2 : 1.25,
        strokeDasharray: data!.dash,
        opacity: use(Dimmed) && !touched ? 0.25 : 1,
        transition: "opacity var(--dur-state)",
      }}
    />
  );
}

const NODES = { hypothesis: HypothesisBox, item: ItemBoxNode, caption: Caption };
const EDGES = { proposed: Proposed };
/** Tokens for the names of the library, so that it brings no colour of its own. */
const THEME = {
  "--xy-background-color": "transparent",
  "--xy-node-color": "var(--foreground)",
  "--xy-edge-stroke": "var(--origin-post_hoc_analysis)",
  "--xy-handle-background-color": "transparent",
} as CSSProperties;

function Controls() {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const width = useViewportStore((s) => s.width);
  // The inspector takes space from the canvas when it opens.
  useEffect(() => {
    if (width) void fitView({ ...FIT, ...move() });
  }, [width, fitView]);
  const buttons = [
    ["Zoom in", <Plus />, () => zoomIn(move())],
    ["Zoom out", <Minus />, () => zoomOut(move())],
    ["Show the whole map", <Maximize />, () => fitView({ ...FIT, minZoom: 0.2, ...move() })],
  ] as const;
  return (
    <Panel position="bottom-right" className="m-2! flex gap-1">
      {buttons.map(([label, icon, act]) => (
        <Button key={label} variant="secondary" size="sm" aria-label={label} title={label} icon={icon} onClick={() => void act()} />
      ))}
    </Panel>
  );
}
const FIT = { padding: "16px", minZoom: 0.6, maxZoom: 1 } as const;

/** One number for both sides: two side by side would read as votes. The marks on the lines say what each link is. */
const countText = (h: Hypothesis, confirmedOnly: boolean) =>
  `${plural([...h.supporting, ...h.counter].filter((link) => countedLinks([link], confirmedOnly).length).length, "link")} for and against.\nA count, not a vote.`;

function Canvas({ layout, hypotheses, confirmedOnly }: { layout: MapLayout; hypotheses: Hypothesis[]; confirmedOnly: boolean }) {
  const lookup = useTargets();
  const { nodes, edges } = useMemo(() => {
    const byId = new Map(hypotheses.map((h) => [h.id, h]));
    const caption = (id: string, text: string, x: number): CaptionNode => ({ id, type: "caption", position: { x, y: -34 }, data: { text } });
    const nodes = [
      // The captions also count when the picture is fitted, so this one keeps the arcs inside it.
      ...(layout.arcs ? [caption("caption alternatives", "Alternatives", -Math.max(112, layout.arcs + 8))] : []),
      caption("caption hypotheses", "Explanations", 0),
      ...(layout.items.length ? [caption("caption links", `Links: ${PROPOSED}`, SIZE.hypothesis.width + 26), caption("caption items", "Recorded by the run", SIZE.hypothesis.width + 170 + SIZE.port.width)] : []),
      ...layout.hypotheses.map(({ id, x, y, width, height }): HypothesisNode => ({ id, type: "hypothesis", position: { x, y }, width, height, data: { hypothesis: byId.get(id)!, count: countText(byId.get(id)!, confirmedOnly) } })),
      ...layout.items.map((item): ItemNode => ({ id: item.id, type: "item", position: item, width: item.width, height: item.height, data: { item, target: lookup(item.row.ref) } })),
    ];
    const edges = [
      ...layout.links.map((l): LinkEdge => ({ id: l.id, type: "proposed", source: l.source, target: l.target, data: { path: l.path, dash: DASH[l.side] } })),
      ...layout.alternatives.map((l): LinkEdge => ({ id: l.id, type: "proposed", source: l.source, target: l.target, data: { path: l.path, dash: DASH.alternative } })),
    ];
    return { nodes, edges };
  }, [layout, hypotheses, confirmedOnly, lookup]);
  const { current } = useInspector();
  return (
    <Dimmed value={nodes.some((node) => node.id === current?.id)}>
      {/* As high as the map needs: the page scrolls, and the names stay readable. */}
      <div className="dot-grid border border-border" style={{ height: Math.min(1200, Math.max(380, layout.height + 110)) }}>
        <ReactFlow
          aria-label="Relation map of the hypotheses"
          style={THEME}
          nodes={nodes}
          edges={edges}
          nodeTypes={NODES}
          edgeTypes={EDGES}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          // The wheel scrolls the page. Pinching and the buttons zoom.
          zoomOnScroll={false}
          preventScrolling={false}
          zoomOnDoubleClick={false}
          minZoom={0.2}
          maxZoom={1.5}
          fitView
          fitViewOptions={FIT}
          // Credit is given in the text below the map, because this app holds no links to other sites.
          proOptions={{ hideAttribution: true }}
        >
          <Controls />
        </ReactFlow>
      </div>
    </Dimmed>
  );
}

function LegendLine({ dash, children }: { dash: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <svg width="40" height="8" aria-hidden className="flex-none">
        <path d="M0 4h40" stroke="var(--origin-post_hoc_analysis)" strokeWidth="1.5" strokeDasharray={dash} />
      </svg>
      <span>{children}</span>
    </li>
  );
}

const pairText = (pair: Pair) => (pair.namedBy.length > 1 ? "each names the other as an alternative" : `named as alternatives by ${pair.namedBy[0]} only`);

/** Everything the canvas shows, as text. It is the whole view on narrow screens. */
function InWords({ matrix, pairs }: { matrix: Matrix; pairs: Pair[] }) {
  const lookup = useTargets();
  const rows = [...matrix.shared, ...matrix.single];
  return (
    <div className="grid gap-x-12 gap-y-6 text-[13px] @4xl:grid-cols-[1fr_20rem]">
      <section>
        <h3 className="label mb-2 text-muted-foreground">Linked items</h3>
        {rows.length ? (
          <ul className="divide-y divide-border border-y border-border">
            {rows.map((row) => (
              <li key={row.key} className="py-2.5">
                <RefLink to={row.ref} /> <span className="text-muted-foreground">{lookup(row.ref)?.text}</span>
                <ul className="mt-1.5 space-y-1 pl-4">
                  {[...row.cells.values()].flat().filter((c) => !isRejected(c.link)).map((c, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-x-1.5">
                      <SideGlyph side={c.side} className="text-(--origin-post_hoc_analysis)" /> {SIDE[c.side]} <RefLink to={c.hypothesis} />
                      <span className="text-[12px]">
                        <ReviewMark status={c.link.review.status} />
                      </span>
                      <LinkNotes link={c.link} className="basis-full" />
                    </li>
                  ))}
                </ul>
                {notesOf(row).map((note, i) => (
                  <p key={i} className="mt-1.5 font-medium">
                    {note}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">No link is left to show.</p>
        )}
      </section>
      <section>
        <h3 className="label mb-2 text-muted-foreground">Alternatives</h3>
        {pairs.length ? (
          <ul className="space-y-2">
            {pairs.map((pair) => (
              <li key={`${pair.a} ${pair.b}`}>
                <RefLink to={pair.a} /> and <RefLink to={pair.b} />: {pairText(pair)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">No hypothesis names an alternative.</p>
        )}
      </section>
    </div>
  );
}

export function RelationMap({ hypotheses, matrix, confirmedOnly }: { hypotheses: Hypothesis[]; matrix: Matrix; confirmedOnly: boolean }) {
  const wide = useMedia("(min-width: 700px)");
  const few = matrix.shared.length + matrix.single.length <= FEW;
  const [asked, setAsked] = useState<boolean | null>(null);
  const all = asked ?? few;
  const pairs = useMemo(() => alternativePairs(hypotheses), [hypotheses]);
  const layout = useMemo(
    () => layoutMap(hypotheses.map((h) => h.id), all ? [...matrix.shared, ...matrix.single] : matrix.shared, pairs),
    [hypotheses, matrix, all, pairs],
  );
  return (
    <>
      {wide ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px]">
            <ul aria-label={`Lines, all ${PROPOSED}`} className="flex flex-wrap gap-x-6 gap-y-1.5">
              <LegendLine dash={DASH.supporting}>cited in support</LegendLine>
              <LegendLine dash={DASH.counter}>cited against</LegendLine>
              <LegendLine dash={DASH.alternative}>named as alternatives</LegendLine>
            </ul>
            <ul aria-label="Marks for the review of a link" className="flex flex-wrap gap-x-4 gap-y-1.5">
              {(["confirmed", "disputed", "unreviewed"] as const).map((status) => (
                <li key={status}>
                  <ReviewMark status={status} />
                </li>
              ))}
            </ul>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" className="check" checked={all} onChange={(event) => setAsked(event.target.checked)} />
              Draw items of one explanation too <span className="text-muted-foreground tabular-nums">{matrix.single.length}</span>
            </label>
          </div>
          {!all && !matrix.shared.length && <p className="mb-3 text-[13px] text-muted-foreground">No item is linked to more than one explanation, so only the explanations are drawn.</p>}
          {/* A new key for another set of items: the picture is fitted again. */}
          <ReactFlowProvider key={layout.items.map((item) => item.id).join(" ")}>
            <Canvas layout={layout} hypotheses={hypotheses} confirmedOnly={confirmedOnly} />
          </ReactFlowProvider>
          <p className="measure mt-2.5 text-[12px] text-muted-foreground">
            Every line is {PROPOSED}: a model drew it after the run. Position, length and order mean nothing, and no line means that one thing caused another. Rejected links are not drawn; the dossiers and the comparison still show them. Drawn with React Flow.
          </p>
        </>
      ) : (
        <p className="mb-4 text-[13px] text-muted-foreground">The drawing needs a wider screen. This is the same map in words. Every relation is {PROPOSED}.</p>
      )}
      {wide ? (
        <Section title="The same map in words">
          <InWords matrix={matrix} pairs={pairs} />
        </Section>
      ) : (
        <InWords matrix={matrix} pairs={pairs} />
      )}
    </>
  );
}
