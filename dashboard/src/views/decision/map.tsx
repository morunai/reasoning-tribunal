/** The options as a tree: the question, the options, and the parts of every option that is open. */
import { Handle, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps, type OnNodesChange, Position } from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { Maximize, Minus, Plus } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isStill } from "@/app/settings";
import { Button } from "@/components/ui/button";
import type { Decision } from "@/lib/bundle-types";
import { cn } from "@/lib/utils";
import "./decision.css";
import { columnsFor, elbow, facetsOf, mapItems, mapWidth, place, PORT_Y, REVERSIBILITY, type MapItem } from "./layout";
import { Id, OptionStamps } from "./marks";
import { FacetBody, unstatedText, type OptionsState } from "./options";

const PAD = 24;
const SMALLEST = 0.7;

type MapNode = Node<{ item: MapItem }, "item">;
type MapEdge = Edge<{ favoured: boolean; draw: boolean }, "line">;

const State = createContext<(OptionsState & { question: string }) | null>(null);

/** Where lines leave and arrive: level with the label, not half-way down. The line draws its own terminal. */
const PORT = { top: PORT_Y, width: 0, height: 0, minWidth: 0, minHeight: 0, border: 0 };

function ItemNode({ data: { item } }: NodeProps<MapNode>) {
  return (
    <>
      {item.kind !== "root" && <Handle type="target" position={Position.Left} isConnectable={false} style={PORT} />}
      <ItemBox item={item} />
      {item.kind !== "facet" && <Handle type="source" position={Position.Right} isConnectable={false} style={PORT} />}
    </>
  );
}

function ItemBox({ item }: { item: MapItem }) {
  const state = useContext(State)!;
  // `nopan` leaves the pointer to the text, so that it can be selected and its references clicked.
  const box = "nopan nodrag cursor-auto rounded-[10px] border text-left text-[13px] leading-normal select-text";
  if (item.kind === "root") {
    return (
      <div className={cn(box, "border-border-strong bg-popover p-3.5")}>
        <p className="label text-muted-foreground">The decision</p>
        <p className="mt-2 text-[16px] leading-snug font-semibold">{state.question}</p>
        <p className="mt-2 type-note text-muted-foreground">The options are in the order of the analysis, not of preference.</p>
      </div>
    );
  }
  const { option } = item;
  if (item.kind === "facet") {
    return (
      <div className={cn(box, "appear border-border bg-background px-3 py-2.5")}>
        <p className="label mb-1 text-muted-foreground">{item.facet.title}</p>
        <FacetBody facet={item.facet} />
      </div>
    );
  }
  const open = state.open.has(option.id);
  const rules = state.rulesFor(option.id);
  const { unstated } = facetsOf(option);
  return (
    <div className={cn(box, "bg-panel p-3.5", rules.length ? "border-primary-fill outline outline-primary-fill" : "border-border-strong")}>
      <p className="label mb-1.5 text-muted-foreground">
        Option <Id>{option.id}</Id>
      </p>
      <p className="mb-2 text-[16px] leading-snug font-semibold">{option.label}</p>
      <OptionStamps option={option} chosen={option.id === state.chosen} rules={rules} />
      {option.description && <p className="mt-2">{option.description}</p>}
      <p className="mt-1.5 type-note text-muted-foreground">{REVERSIBILITY[option.reversibility.level]}</p>
      {open && unstated.length > 0 && <p className="mt-1.5 type-note text-muted-foreground">{unstatedText(unstated)}</p>}
      <Button
        variant="secondary"
        size="xs"
        className="mt-3"
        aria-expanded={open}
        aria-label={`Parts of the option: ${option.label}`}
        icon={open ? <Minus /> : <Plus />}
        onClick={() => state.toggle(option.id)}
      >
        {open ? "Close" : "Open"}
      </Button>
    </div>
  );
}

/** No arrowhead: a line says "is an option for" or "is a part of", nothing about cause. */
function LineEdge({ sourceX, sourceY, targetX, targetY, data }: EdgeProps<MapEdge>) {
  const favoured = data?.favoured ?? false;
  return (
    <g className={favoured ? "text-(--primary-fill)" : "text-border-strong"}>
      <path d={elbow(sourceX, sourceY, targetX, targetY)} pathLength={1} fill="none" stroke="currentColor" strokeWidth={favoured ? 2 : 1} className={cn(data?.draw && "decision-line")} />
      <rect x={targetX - 5} y={targetY - 2.5} width={5} height={5} fill="currentColor" />
    </g>
  );
}

const nodeTypes = { item: ItemNode };
const edgeTypes = { line: LineEdge };

function Canvas({ decision, state }: { decision: Decision; state: OptionsState }) {
  const frame = useRef<HTMLDivElement>(null);
  const { setViewport, getViewport, zoomIn, zoomOut } = useReactFlow();
  const [width, setWidth] = useState(0);
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(new Map());
  const [moved, setMoved] = useState(false);

  useLayoutEffect(() => {
    const element = frame.current!;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  const columns = useMemo(() => columnsFor(width - 2 * PAD), [width]);
  const zoom = Math.max(SMALLEST, Math.min(1, (width - 2 * PAD) / mapWidth(columns)));
  const items = useMemo(() => mapItems(decision, state.open), [decision, state.open]);
  const { at, height } = useMemo(() => place(items, heights, columns), [items, heights, columns]);

  const nodes = useMemo(
    () =>
      items.map((item): MapNode => {
        const { x, y, width: w } = at.get(item.id)!;
        const h = heights.get(item.id);
        return {
          id: item.id,
          type: "item",
          position: { x, y },
          data: { item },
          width: w,
          measured: h === undefined ? undefined : { width: w, height: h },
        };
      }),
    [items, at, heights],
  );
  const edges = useMemo(
    () =>
      items.flatMap((item): MapEdge[] =>
        item.kind === "root"
          ? []
          : [
              {
                id: `to ${item.id}`,
                type: "line",
                source: item.parent,
                target: item.id,
                data: { favoured: item.kind === "option" && state.rulesFor(item.option.id).length > 0, draw: item.kind === "facet" },
                // Lines in the structure's colour lie above the others where they share a trunk.
                zIndex: item.kind === "option" && state.rulesFor(item.option.id).length > 0 ? 1 : 0,
                ariaLabel: "",
              },
            ],
      ),
    [items, state],
  );

  const onNodesChange = useCallback<OnNodesChange<MapNode>>((changes) => {
    setHeights((now) => {
      const next = new Map(now);
      for (const change of changes.getByType("dimensions")) if (change.dimensions) next.set(change.id, change.dimensions.height);
      return [...next].every(([id, h]) => now.get(id) === h) ? now : next;
    });
  }, []);

  const home = useCallback(
    (duration = 0) => {
      setMoved(false);
      void setViewport({ x: PAD, y: PAD, zoom }, { duration });
    },
    [setViewport, zoom],
  );
  useEffect(() => {
    if (width && !moved) home();
  }, [width, moved, home]);

  /** Brings what the keyboard has reached into the frame. */
  const follow = (target: HTMLElement) => {
    const element = frame.current;
    if (!element || !target.matches(":focus-visible") || !target.closest(".react-flow__node")) return;
    for (const box of [element, ...element.querySelectorAll<HTMLElement>(".react-flow, .react-flow__renderer")]) box.scrollTo(0, 0);
    const [outer, inner] = [element.getBoundingClientRect(), target.getBoundingClientRect()];
    const off = (from: number, to: number, start: number, end: number) => (from < start + PAD ? start + PAD - from : to > end - PAD ? end - PAD - to : 0);
    const dx = off(inner.left, inner.right, outer.left, outer.right);
    const dy = off(inner.top, inner.bottom, outer.top, outer.bottom);
    if (!dx && !dy) return;
    const now = getViewport();
    setMoved(true);
    void setViewport({ ...now, x: now.x + dx, y: now.y + dy });
  };

  const change = (by: typeof zoomIn) => {
    setMoved(true);
    void by({ duration: isStill() ? 0 : 120 });
  };
  const measured = items.every((item) => heights.has(item.id));

  return (
    <div className="overflow-hidden rounded-panel border border-border">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-border bg-panel px-3 py-1.5 type-note text-muted-foreground">
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-0.5 w-6 bg-primary-fill" />
          favoured by a rule that applies now
          <span aria-hidden className="ml-3 h-px w-6 bg-border-strong" />
          part of the decision, no order and no cause
        </span>
        <span className="flex gap-1">
          <Button variant="ghost" size="xs" aria-label="Zoom out" title="Zoom out" icon={<Minus />} onClick={() => change(zoomOut)} />
          <Button variant="ghost" size="xs" aria-label="Zoom in" title="Zoom in" icon={<Plus />} onClick={() => change(zoomIn)} />
          <Button variant="ghost" size="xs" aria-label="Back to the starting position" title="Back to the starting position" icon={<Maximize />} onClick={() => home(isStill() ? 0 : 220)} />
        </span>
      </div>
      <div
        ref={frame}
        role="group"
        aria-label="Map of the options. The list has the same content."
        onFocus={(event) => follow(event.target)}
        className="decision-map overflow-hidden bg-background"
        // As high as its content: the page scrolls, the map does not trap the wheel.
        style={{ height: Math.ceil(height * zoom + 2 * PAD), visibility: measured ? undefined : "hidden" }}
      >
        {width > 0 && (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onMoveStart={(event) => event && setMoved(true)}
            defaultViewport={{ x: PAD, y: PAD, zoom }}
            minZoom={0.4}
            maxZoom={1.6}
            nodesDraggable={false}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            elementsSelectable={false}
            zoomOnScroll={false}
            zoomOnDoubleClick={false}
            preventScrolling={false}
            // Credit is given in the text below, because this app holds no links to other sites.
            proOptions={{ hideAttribution: true }}
          />
        )}
      </div>
      <p className="border-t border-border px-3 py-1.5 type-note text-muted-foreground">Drag to move the map. The list has the same content. Drawn with React Flow.</p>
    </div>
  );
}

export function DecisionMap({ decision, state }: { decision: Decision; state: OptionsState }) {
  const value = useMemo(() => ({ ...state, question: decision.question }), [state, decision]);
  return (
    <State value={value}>
      <ReactFlowProvider>
        <Canvas decision={decision} state={state} />
      </ReactFlowProvider>
    </State>
  );
}

