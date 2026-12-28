import { MiniMap, ReactFlow, ReactFlowProvider, useReactFlow, useViewport, ViewportPortal, type Node as FlowNode, type NodeProps } from "@xyflow/react";
import { Maximize, Minus, Plus } from "lucide-react";
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { isStill } from "@/app/settings";
import { useMedia } from "@/app/use-media";
import { Button } from "@/components/ui/knowns/button";
import { Spinner } from "@/components/ui/knowns/spinner";
import type { Node } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { spoken, State, type Facts } from "./facts";
import { LayoutEngine, type Layout } from "./layout";
import { Terminal } from "./marks";
import { bevelled, frame, neighbour, type Box, type Direction, type Point, type Scene } from "./model";
import { RELATION } from "./words";

/** Where to look next. A new `turn` is a new request, also for the same object. */
export interface Aim {
  turn: number;
  /** Null: everything that is drawn. */
  id: string | null;
  /** Looked at together with it. */
  with: string[];
  /** Marks the object once, as a search hit. */
  pulse: boolean;
  /** Takes the focus as well, because the control that asked for it is gone. */
  focus?: boolean;
}

interface CanvasProps {
  scene: Scene;
  facts: (node: Node) => Facts;
  /** Whether an object is open, null when nothing lies beneath it, and how many objects it leads to. */
  contents: (id: string) => { open: boolean | null; count: number };
  selected: string | null;
  aim: Aim;
  onInspect: (id: string) => void;
  onToggle: (id: string) => void;
  onOutline: () => void;
  /** Stands below the canvas, beside the overview map. */
  legend: ReactNode;
}

const SMALLEST = 0.04;
/** Text of a card is then 12 pixels high. A view that does not fit is moved, not shrunk. */
const READABLE = 0.93;
/** From here on a picture is an overview first. */
const MANY = 40;
/** With many objects the view does not go below this by itself: references must stay legible. "Fit everything" does. */
const LEGIBLE = 0.36;
/** Below this zoom the cards show their reference only. */
const FAR = 0.42;
/** Words along the lines of the selected object, as long as there are few. */
const WORDS = 12;

const KEYS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

interface Shared extends Pick<CanvasProps, "facts" | "contents" | "selected" | "onInspect" | "onToggle"> {
  near: ReadonlySet<string>;
  /** The one card that Tab reaches. */
  active: string | null;
  hit: { id: string; turn: number } | null;
  setActive: (id: string) => void;
  onKey: (event: KeyboardEvent, id: string) => void;
}
const SharedContext = createContext<Shared | null>(null);

type CardNode = FlowNode<{ node: Node }, "card">;

const Card = memo(function Card({ data: { node } }: NodeProps<CardNode>) {
  const shared = useContext(SharedContext)!;
  const { id } = node;
  const facts = useMemo(() => shared.facts(node), [shared.facts, node]);
  const { open, count } = shared.contents(id);
  const selected = shared.selected === id;
  const tab = shared.active === id ? 0 : -1;
  const hit = shared.hit?.id === id ? shared.hit.turn : null;
  return (
    <div
      // A new key plays the pulse again.
      key={hit}
      className={cn("graph-card relative", (node.type === "answer" || node.type === "finding") && "chamfer", selected && "brackets", hit !== null && "pulse-once")}
      data-type={node.type}
      data-origin={node.origin}
      data-near={shared.near.has(id) || undefined}
      aria-current={selected || undefined}
      onKeyDown={(event) => shared.onKey(event, id)}
      onFocus={() => shared.setActive(id)}
    >
      <button type="button" className="graph-open" data-graph-node={id} tabIndex={tab} aria-label={spoken(facts)} title={facts.text} onClick={() => shared.onInspect(id)}>
        <span className="graph-head">
          {facts.glyph}
          <span className="graph-ref">{facts.ref}</span>
          {facts.kind.toLowerCase() !== facts.ref && <span className="graph-kind label ml-auto pr-1 text-muted-foreground">{facts.kind}</span>}
        </span>
        {node.type !== "participant" && <span className="graph-text">{facts.text}</span>}
        {facts.state && (
          <span className="graph-foot">
            <State facts={facts} />
          </span>
        )}
      </button>
      {open !== null && (
        <button
          type="button"
          className="graph-more"
          tabIndex={tab}
          aria-expanded={open}
          aria-label={`${open ? "Close" : "Open"} ${facts.ref}: ${plural(count, "object")} directly beneath`}
          title={`${open ? "Close" : "Open"} (${plural(count, "object")} directly beneath)`}
          onClick={() => shared.onToggle(id)}
        >
          {open ? "−" : `+${count}`}
        </button>
      )}
    </div>
  );
});

const nodeTypes = { card: Card };

/** Apart, so that moving the canvas does not render all of it again. */
function Watch({ onFar }: { onFar: (far: boolean) => void }) {
  const { zoom } = useViewport();
  const far = zoom < FAR;
  useEffect(() => onFar(far), [far, onFar]);
  return null;
}

const Links = memo(function Links({ scene, routes, selected }: { scene: Scene; routes: Layout["routes"]; selected: string | null }) {
  const live = selected ? scene.edges.filter((edge) => edge.source === selected || edge.target === selected) : [];
  const words = live.length <= WORDS;
  const lines = [...scene.edges.filter((edge) => !live.includes(edge)), ...live];
  return (
    <svg aria-hidden className="graph-lines absolute overflow-visible" width="1" height="1" data-selection={live.length > 0 || undefined}>
      {lines.map((edge) => {
        const points = routes.get(edge.id);
        if (!points || points.length < 2) return null;
        const isLive = live.includes(edge);
        const [end, before] = [points.at(-1)!, points.at(-2)!];
        // Every link leaves and enters a card at its side, so the last stretch is level.
        const side = Math.sign(before.x - end.x) || 1;
        const path = bevelled(points);
        const far = edge.source === selected ? end : points[0]!;
        const way = Math.sign((edge.source === selected ? before.x : points[1]!.x) - far.x) || 1;
        return (
          <g key={edge.id} className="graph-link" data-relation={edge.relation} data-settled={edge.attributes.standing === false || undefined} data-live={isLive || undefined}>
            {isLive && <path className="graph-halo" d={path} pathLength={1} />}
            <path className="graph-line" d={path} />
            <Terminal relation={edge.relation} x={end.x + side * 6} y={end.y} />
            {isLive && words && (
              <text className="graph-word" x={far.x + way * 14} y={far.y - 5} textAnchor={way > 0 ? "start" : "end"}>
                {RELATION[edge.relation].short}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
});

const NOWHERE: Map<string, Box> = new Map();
const NO_ROUTES: Map<string, Point[]> = new Map();

function Canvas({ scene, facts, contents, selected, aim, onInspect, onToggle, onOutline, legend }: CanvasProps) {
  const flow = useReactFlow();
  const pane = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState<{ scene: Scene; layout: Layout } | null>(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [hit, setHit] = useState<Shared["hit"]>(null);
  const [far, setFar] = useState(false);
  const roomy = useMedia("(min-width: 768px)");

  const engine = useRef<LayoutEngine | null>(null);
  useEffect(() => {
    const own = (engine.current = new LayoutEngine());
    return () => own.stop();
  }, []);
  useEffect(() => {
    let wanted = true;
    setFailed(false);
    engine.current?.run(scene).then(
      (layout) => wanted && setDrawn({ scene, layout }),
      () => wanted && setFailed(true),
    );
    return () => {
      wanted = false;
    };
  }, [scene]);

  const boxes = drawn?.layout.boxes ?? NOWHERE;
  /** What the view was last put on. Null once the reader has moved it: then a new width does not move it back. */
  const framed = useRef<{ targets: Box[]; least: number } | null>(null);
  const look = useCallback(
    (targets: Box[], least: number, duration = 220) => {
      const room = pane.current;
      const next = room && frame(targets, { width: room.clientWidth, height: room.clientHeight }, least);
      framed.current = { targets, least };
      if (next) void flow.setViewport(next, { duration: isStill() ? 0 : duration });
    },
    [flow],
  );
  const fit = useCallback(() => look([...boxes.values()], SMALLEST), [look, boxes]);
  const zoom = (by: typeof flow.zoomIn) => {
    framed.current = null;
    void by({ duration: isStill() ? 0 : 120 });
  };

  // The view moves when a new layout arrives, or when an object is asked for that is already drawn.
  const done = useRef({ turn: -1, scene: null as Scene | null });
  useLayoutEffect(() => {
    if (!drawn || drawn.scene !== scene) return;
    const isNew = done.current.turn !== aim.turn;
    if (!isNew && done.current.scene === scene) return;
    done.current = { turn: aim.turn, scene };
    const own = aim.id === null ? undefined : boxes.get(aim.id);
    if (!isNew || !own) return look([...boxes.values()], boxes.size > MANY ? LEGIBLE : READABLE);
    look([own, ...aim.with.flatMap((id) => boxes.get(id) ?? [])], READABLE);
    setActive(own.id);
    if (aim.pulse) setHit({ id: own.id, turn: aim.turn });
    if (aim.focus) {
      requestAnimationFrame(() => {
        // Unless the reader has gone on in the meantime.
        if (document.activeElement !== pane.current && document.activeElement !== document.body) return;
        pane.current?.querySelector<HTMLElement>(`[data-graph-node="${CSS.escape(own.id)}"]`)?.focus({ preventScroll: true });
      });
    }
  }, [drawn, scene, aim, boxes, look]);

  /** Moves as little as needed to have a card in sight. */
  const keepInSight = useCallback(
    (id: string) => {
      const [box, room] = [boxes.get(id), pane.current];
      if (!box || !room) return;
      const { x, y, zoom } = flow.getViewport();
      const shift = (start: number, size: number, space: number) => {
        const [from, to] = [start - 24, start + size + 24];
        return from < 0 ? -from : to > space ? Math.max(space - to, -from) : 0;
      };
      const dx = shift(box.x * zoom + x, box.width * zoom, room.clientWidth);
      const dy = shift(box.y * zoom + y, box.height * zoom, room.clientHeight);
      if (dx || dy) void flow.setViewport({ x: x + dx, y: y + dy, zoom }, { duration: isStill() ? 0 : 220 });
    },
    [boxes, flow],
  );

  // The inspector and the legend take a part of the width when they open. The view is then put again on what it showed.
  const width = useRef(0);
  useEffect(() => {
    if (!pane.current) return;
    const observer = new ResizeObserver(() => {
      const now = pane.current?.clientWidth ?? 0;
      if (now === width.current) return;
      const begin = width.current === 0;
      width.current = now;
      if (begin) return;
      if (framed.current) look(framed.current.targets, framed.current.least, 0);
      if (selected) requestAnimationFrame(() => keepInSight(selected));
    });
    observer.observe(pane.current);
    return () => observer.disconnect();
  }, [selected, keepInSight, look]);

  const current = active && boxes.has(active) ? active : (drawn?.scene.nodes[0]?.id ?? null);
  const onKey = useCallback(
    (event: KeyboardEvent, id: string) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const { open } = contents(id);
      if ((event.key === "+" && open === false) || (event.key === "-" && open)) {
        event.preventDefault();
        onToggle(id);
        return;
      }
      const direction = KEYS[event.key];
      const from = boxes.get(id);
      if (!direction || !from) return;
      event.preventDefault();
      const next = neighbour(boxes.values(), from, direction);
      if (!next) return;
      setActive(next.id);
      pane.current?.querySelector<HTMLElement>(`[data-graph-node="${CSS.escape(next.id)}"]`)?.focus({ preventScroll: true });
      keepInSight(next.id);
    },
    [boxes, contents, onToggle, keepInSight],
  );

  const near = useMemo(() => {
    const ids = new Set<string>();
    if (selected) for (const { source, target } of scene.edges) if (source === selected || target === selected) ids.add(source === selected ? target : source);
    return ids;
  }, [scene, selected]);
  const shared = useMemo<Shared>(
    () => ({ facts, contents, selected, onInspect, onToggle, near, active: current, hit, setActive, onKey }),
    [facts, contents, selected, onInspect, onToggle, near, current, hit, onKey],
  );
  const nodes = useMemo<CardNode[]>(
    () =>
      (drawn?.scene.nodes ?? []).flatMap((node) => {
        const box = boxes.get(node.id);
        if (!box) return [];
        const { x, y, width, height } = box;
        return [{ id: node.id, type: "card" as const, position: { x, y }, width, height, measured: { width, height }, data: { node } }];
      }),
    [drawn, boxes],
  );
  const waiting = drawn?.scene !== scene && !failed;

  return (
    <>
    <div
      ref={pane}
      tabIndex={-1}
      role="group"
      aria-label={`Canvas with ${plural(scene.nodes.length, "object")} and ${plural(scene.edges.length, "link")}`}
      aria-describedby="graph-keys"
      aria-busy={waiting}
      data-far={far || undefined}
      className="graph-canvas dot-grid relative outline-none h-[clamp(24rem,calc(100dvh-20.5rem),56rem)] border border-border-strong"
    >
      <SharedContext value={shared}>
        <ReactFlow<CardNode>
          nodes={nodes}
          edges={[]}
          nodeTypes={nodeTypes}
          minZoom={SMALLEST}
          maxZoom={2}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          elementsSelectable={false}
          disableKeyboardA11y
          onMoveStart={(event) => {
            if (event) framed.current = null;
          }}
          // The wheel scrolls the page. With Ctrl or Cmd, or two fingers, it zooms.
          zoomOnScroll={false}
          zoomOnDoubleClick={false}
          preventScrolling={false}
          // Credit is given in the text below the canvas, because this app holds no links to other sites.
          proOptions={{ hideAttribution: true }}
          aria-label="Argument graph"
        >
          <Watch onFar={setFar} />
          <ViewportPortal>
            <Links scene={drawn?.scene ?? scene} routes={drawn?.layout.routes ?? NO_ROUTES} selected={selected} />
          </ViewportPortal>
        </ReactFlow>
      </SharedContext>
      {waiting && (
        <p role="status" className="label absolute top-2.5 left-2.5 z-10 flex items-center gap-2 border border-border bg-background px-2 py-1 text-muted-foreground">
          <Spinner /> Arranging {plural(scene.nodes.length, "object")}
        </p>
      )}
      {failed && (
        <div role="alert" className="absolute inset-x-4 top-4 z-10 border border-critical bg-background p-3 text-[13px]">
          <p>The canvas could not be arranged. The outline shows the same objects and links.</p>
          <Button className="mt-2" variant="secondary" size="sm" onClick={onOutline}>
            Show the outline
          </Button>
        </div>
      )}
    </div>
    {/* Below the canvas, so that neither the buttons nor the map ever cover a card. */}
    <div className="graph-below flex items-start gap-5 border border-t-0 border-border-strong bg-background px-3 py-2">
      <div className="min-w-0 flex-1">{legend}</div>
      <div role="group" aria-label="Zoom" className="flex flex-none gap-1">
        <Button variant="secondary" size="sm" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(flow.zoomIn)} icon={<Plus />} />
        <Button variant="secondary" size="sm" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(flow.zoomOut)} icon={<Minus />} />
        <Button variant="secondary" size="sm" aria-label="Fit everything" title="Fit everything" onClick={fit} icon={<Maximize />} />
      </div>
      {roomy && <MiniMap<CardNode> pannable ariaLabel="Overview map of the canvas" nodeClassName={(node) => `graph-mini-${node.data.node.type}`} nodeBorderRadius={0} style={{ width: 132, height: 76 }} />}
    </div>
    </>
  );
}

export function GraphCanvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}
