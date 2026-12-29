/**
 * The argument as a map: cards in columns, the conclusion at the left. It is a part of the page and scrolls with it, so
 * its text always has the size of text. Only a deep argument scrolls sideways.
 */
import { ChevronLeft, ChevronRight, Crosshair } from "lucide-react";
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

import { claimLine, opening } from "./claim";
import { phrase, State, stateWords, type Facts } from "./facts";
import { columns, columnWidth, GAP, line, neighbour, place, type Box, type Direction } from "./layout";
import { FIRST, openedStep, stepsOf, wayTo, type Facet, type Item, type Link, type Model, type Shown, type View } from "./model";
import { edgeNote, facetName } from "./words";

export interface ArgumentParts {
  model: Model;
  root: string;
  view: View;
  facts: (id: string) => Facts;
  /** The words that an object quotes from a passage. */
  quoted: (parent: string, entry: string) => string | null;
  selected: string | null;
  onInspect: (id: string) => void;
  onStep: (id: string, facet: Facet, all?: boolean) => void;
  /** Makes an object the conclusion that the argument starts from. */
  onStart: (id: string) => void;
}

const KEYS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

interface CardProps {
  item: Item;
  facts: Facts;
  root: boolean;
  head: string;
  text: string;
  note: string | null;
  steps: { facet: Facet; name: string; count: number; open: boolean; left: number }[];
  selected: boolean;
  onWay: boolean;
  tab: boolean;
  style: CSSProperties;
  onInspect: (id: string) => void;
  onStep: (id: string, facet: Facet, all?: boolean) => void;
  onStart: (id: string) => void;
  onKey: (event: KeyboardEvent, id: string) => void;
  onActive: (id: string) => void;
}

const Card = memo(function Card({ item, facts, root, head, text, note, steps, selected, onWay, tab, style, onInspect, onStep, onStart, onKey, onActive }: CardProps) {
  const { id } = item;
  const tabIndex = tab ? 0 : -1;
  return (
    <div
      data-card={id}
      data-kind={facts.type}
      data-origin="experiment"
      data-root={root || undefined}
      data-way={onWay || undefined}
      data-standing={facts.standing ?? undefined}
      aria-current={selected || undefined}
      className="arg-card"
      style={style}
      onKeyDown={(event) => onKey(event, id)}
      onFocus={() => onActive(id)}
    >
      <button type="button" className="arg-open" data-graph-node={id} tabIndex={tabIndex} aria-label={[head, facts.ref === "answer" ? "" : facts.ref, stateWords(facts), text].filter(Boolean).join(". ")} onClick={() => onInspect(id)}>
        <span className="arg-head">
          <span className="min-w-0 truncate">{head}</span>
          {facts.type !== "answer" && facts.type !== "entry" && <span className="machine flex-none text-faint">{facts.ref}</span>}
        </span>
        <span className="arg-text">
          {facts.type === "earlier" && <span aria-hidden className="mr-2 font-mono text-faint">−</span>}
          {text}
        </span>
        {(stateWords(facts) || note) && (
          <span className="arg-state">
            <State facts={facts} />
            {note && <span>{note}</span>}
          </span>
        )}
      </button>
      {(steps.length > 0 || !root) && (
        <div className="arg-steps">
          {steps.map((step) => (
            <button key={step.facet} type="button" tabIndex={tabIndex} data-step={step.facet} aria-expanded={step.open} aria-label={`${step.name} ${step.count}, beneath ${facts.ref}`} onClick={() => onStep(id, step.facet)}>
              {step.name} <span className="machine">{step.count}</span>
              {step.open ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />}
            </button>
          ))}
          {steps.map((step) => step.open && step.left > 0 && (
            <button key={`${step.facet}+`} type="button" tabIndex={tabIndex} className="text-primary!" onClick={() => onStep(id, step.facet, true)}>
              {step.left} more
            </button>
          ))}
          {!root && steps.length > 0 && facts.type !== "earlier" && (
            <button type="button" tabIndex={tabIndex} className="arg-start" aria-label={`Start from ${facts.ref}`} title="Start from here" onClick={() => onStart(id)}>
              <Crosshair aria-hidden />
            </button>
          )}
        </div>
      )}
    </div>
  );
});

function Lines({ links, boxes, parent, way }: { links: readonly Link[]; boxes: ReadonlyMap<string, Box>; parent: ReadonlyMap<string, string>; way: readonly string[] }) {
  const on = (link: Link) => way.includes(link.to) && way[way.indexOf(link.to) - 1] === link.from;
  // Those on the way to the selected card come last, so that no other lies on them.
  const sorted = [...links].sort((a, b) => Number(on(a)) - Number(on(b)));
  return (
    <svg aria-hidden className="arg-lines" width="1" height="1">
      {sorted.map((link) => {
        const [from, to] = [boxes.get(link.from), boxes.get(link.to)];
        if (!from || !to) return null;
        return <path key={`${link.from}|${link.to}|${link.facet}`} d={line(from, to)} data-facet={link.facet} data-way={on(link) || undefined} data-aside={parent.get(link.to) !== link.from || undefined} />;
      })}
    </svg>
  );
}

export function ArgumentMap({ model, root, view, shown, facts, quoted, selected, onInspect, onStep, onStart }: ArgumentParts & { shown: Shown }) {
  const pane = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [boxes, setBoxes] = useState<ReadonlyMap<string, Box>>(new Map());
  const [active, setActive] = useState(root);
  const cols = useMemo(() => columns(shown), [shown]);
  const width = columnWidth(cols.count, room);
  const known = shown.ids.includes(active) ? active : root;
  const way = useMemo(() => (selected && shown.ids.includes(selected) ? wayTo(shown.links, root, selected) : []), [selected, shown, root]);

  // The cards have the height of their text, so they are measured before they get their places. Nothing is painted in between.
  useLayoutEffect(() => {
    const box = pane.current;
    if (!box) return;
    const measure = () => {
      // Without the padding that keeps focus rings visible.
      const now = box.clientWidth - 8;
      if (now <= 0) return;
      setRoom(now);
      const heights = new Map([...box.querySelectorAll<HTMLElement>("[data-card]")].map((card) => [card.dataset.card!, card.offsetHeight]));
      const next = place(cols, width, (id) => heights.get(id) ?? 0);
      setBoxes((old) => (old.size === next.size && [...next].every(([id, b]) => (["x", "y", "width", "height"] as const).every((k) => old.get(id)?.[k] === b[k])) ? old : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    // Fonts that arrive late change the height of a card.
    for (const card of box.querySelectorAll("[data-card]")) observer.observe(card);
    return () => observer.disconnect();
  }, [cols, width]);

  const focus = (id: string) => {
    setActive(id);
    const card = pane.current?.querySelector<HTMLElement>(`[data-graph-node="${CSS.escape(id)}"]`);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  const latest = useRef({ boxes, focus });
  latest.current = { boxes, focus };
  const onKey = useMemo(
    () => (event: KeyboardEvent, id: string) => {
      const direction = KEYS[event.key];
      const { boxes, focus } = latest.current;
      const from = boxes.get(id);
      if (!direction || !from || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      const next = neighbour(boxes.values(), from, direction);
      if (next) focus(next.id);
    },
    [],
  );

  // A step that has just been opened can lie to the right of what is in sight.
  const before = useRef(new Set(shown.ids));
  useLayoutEffect(() => {
    const fresh = shown.ids.filter((id) => !before.current.has(id) && boxes.has(id));
    if (!shown.ids.every((id) => boxes.has(id))) return;
    before.current = new Set(shown.ids);
    const box = pane.current;
    if (!box || !fresh.length) return;
    const right = Math.max(...fresh.map((id) => boxes.get(id)!.x + width));
    const left = Math.min(...fresh.map((id) => boxes.get(id)!.x));
    if (right > box.scrollLeft + box.clientWidth) box.scrollTo({ left: Math.min(left - 24, right - box.clientWidth + 2), behavior: "smooth" });
  }, [shown, boxes, width]);

  const height = Math.max(0, ...[...boxes.values()].map((box) => box.y + box.height));
  const across = cols.count * width + (cols.count - 1) * GAP.x;
  return (
    <div ref={pane} role="group" aria-label="Map of the argument" aria-describedby="argument-keys" className="arg-map">
      <div className="relative" style={{ height, width: across }}>
        <Lines links={shown.links} boxes={boxes} parent={cols.parent} way={way} />
        {cols.order.map((id) => {
          const item = model.items.get(id)!;
          const own = facts(id);
          const parent = cols.parent.get(id) ?? null;
          const link = parent ? shown.links.find((l) => l.from === parent && l.to === id) : undefined;
          const words = own.type === "entry" && parent ? quoted(parent, id) : null;
          const box = boxes.get(id);
          return (
            <Card
              key={id}
              item={item}
              facts={own}
              root={id === root}
              head={link ? phrase(link.edges, own) : own.name}
              text={words ? `“${claimLine(words, 200)}”` : (id === root ? opening(own.text, 340) : claimLine(own.text, 150)).replace(/ …$/, "\u00a0…")}
              note={link?.edges.map(edgeNote).find(Boolean) ?? null}
              steps={stepsOf(model, id).map(({ facet, children: all }) => {
                const step = openedStep(view, id, facet);
                return { facet, name: facetName(facet, item.node?.type ?? null), count: all.length, open: Boolean(step), left: step && !step.all ? Math.max(0, all.length - FIRST) : 0 };
              })}
              selected={selected === id}
              onWay={way.includes(id)}
              tab={id === known}
              // Without a place yet it is measured, not seen.
              style={{ width, transform: `translate(${box?.x ?? cols.at.get(id)! * (width + GAP.x)}px, ${box?.y ?? 0}px)`, visibility: box ? undefined : "hidden" }}
              onInspect={onInspect}
              onStep={onStep}
              onStart={onStart}
              onKey={onKey}
              onActive={setActive}
            />
          );
        })}
      </div>
    </div>
  );
}
