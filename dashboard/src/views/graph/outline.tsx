import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import type { Node } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Aim } from "./canvas";
import { claimLine, opening } from "./claim";
import { State, type Facts } from "./facts";
import type { GroupId, Row } from "./model";
import { edgeNote, GROUP, RELATION } from "./words";

/** The graph as a tree: the same objects, the same opening and closing, the same inspector. */
export function GraphOutline({
  rows,
  facts,
  selected,
  aim,
  onInspect,
  onToggle,
  onGroup,
  onActive,
}: {
  rows: Row[];
  facts: (node: Node) => Facts;
  selected: string | null;
  aim: Aim;
  onInspect: (id: string) => void;
  onToggle: (id: string) => void;
  onGroup: (id: GroupId, show: boolean) => void;
  /** The row the reader is on, for "Expand selected branch". */
  onActive: (row: { node: string | null; group: GroupId }) => void;
}) {
  const tree = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const [hit, setHit] = useState<{ key: string; turn: number } | null>(null);
  const current = rows.some((row) => row.key === active) ? active : (rows[0]?.key ?? null);
  // An object can stand in several rows. The brackets are around one of them: where the reader is, else the first.
  const chosen = selected === null ? undefined : (rows.find((row) => row.key === current && row.node?.id === selected) ?? rows.find((row) => row.node?.id === selected))?.key;
  const settle = (row: Row) => {
    setActive(row.key);
    onActive({ node: row.node?.id ?? null, group: row.group });
  };
  const element = (key: string) => tree.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`);

  const turn = useRef(aim.turn);
  const seen = useRef(false);
  useEffect(() => {
    // On opening the outline an earlier request is not repeated, except one that came with the page.
    if (turn.current === aim.turn && (seen.current || !aim.pulse)) return;
    seen.current = true;
    turn.current = aim.turn;
    if (!aim.pulse) return;
    const row = rows.find((r) => r.node?.id === aim.id);
    if (!row) return;
    settle(row);
    setHit({ key: row.key, turn: aim.turn });
    element(row.key)?.scrollIntoView({ block: "center" });
  }, [aim, rows]);

  const focus = (row: Row | undefined) => {
    if (!row) return;
    settle(row);
    element(row.key)?.focus();
  };
  const toggle = (row: Row) => (row.node ? onToggle(row.node.id) : onGroup(row.group, !row.open));

  const onKeyDown = (event: KeyboardEvent, row: Row, index: number) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const act: Record<string, () => void> = {
      ArrowDown: () => focus(rows[index + 1]),
      ArrowUp: () => focus(rows[index - 1]),
      Home: () => focus(rows[0]),
      End: () => focus(rows.at(-1)),
      ArrowRight: () => {
        if (row.listed) focus(rows.find((r) => r.key === row.listed));
        else if (row.open === false) toggle(row);
        else if (row.open) focus(rows[index + 1]);
      },
      ArrowLeft: () => {
        if (row.open) toggle(row);
        else focus(rows.find((r) => r.key === row.parent));
      },
      Enter: () => (row.node ? onInspect(row.node.id) : toggle(row)),
      " ": () => (row.node ? onInspect(row.node.id) : toggle(row)),
    };
    const run = act[event.key];
    if (!run) return;
    event.preventDefault();
    run();
  };

  return (
    <div ref={tree} role="tree" aria-label="Argument graph as an outline" aria-describedby="graph-keys" className="border-y border-border-strong">
      {rows.map((row, index) => {
        const item = row.node && facts(row.node);
        const isSelected = row.node !== null && row.node.id === selected;
        const Chevron = row.open ? ChevronDown : ChevronRight;
        const pulse = hit?.key === row.key;
        const notes = row.edges.flatMap((edge) => edgeNote(edge) ?? []);
        return (
          <div
            key={pulse ? `${row.key}#${hit.turn}` : row.key}
            role="treeitem"
            data-row={row.key}
            aria-level={row.level}
            aria-posinset={row.position}
            aria-setsize={row.siblings}
            aria-expanded={row.open ?? undefined}
            aria-selected={row.key === chosen}
            tabIndex={row.key === current ? 0 : -1}
            onFocus={() => settle(row)}
            onKeyDown={(event) => onKeyDown(event, row, index)}
            onClick={() => (row.node ? onInspect(row.node.id) : toggle(row))}
            style={{ "--level": row.level } as CSSProperties}
            className={cn("graph-row cursor-pointer border-b border-border last:border-b-0 focus-visible:outline-offset-[-2px]", pulse && "pulse-once")}
          >
            <div className={cn("flex min-w-0 items-start gap-1.5 py-1.5 pr-2 hover:bg-panel pointer-coarse:py-2.5", isSelected && "bg-accent hover:bg-accent", row.key === chosen && "brackets")}>
              {row.open === null ? (
                <span className="w-6 flex-none" />
              ) : (
                <span
                  aria-hidden
                  title={row.open ? "Close" : "Open"}
                  onClick={(event) => {
                    event.stopPropagation();
                    settle(row);
                    toggle(row);
                  }}
                  className="-my-1 flex size-7 flex-none items-center justify-center text-primary hover:bg-muted pointer-coarse:size-9"
                >
                  <Chevron className="size-4" />
                </span>
              )}
              {item ? (
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
                    {row.edges.length > 0 && <span className="text-muted-foreground">{row.edges.map((edge) => RELATION[edge.relation].below).join(", ")}</span>}
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      {item.glyph}
                      <span className={item.kind === item.ref ? undefined : "machine"}>{item.ref}</span>
                    </span>
                    {item.kind !== item.ref && <span className="label text-muted-foreground">{item.kind}</span>}
                    <State facts={item} />
                    {row.open === false && <span className="machine text-primary">+{row.count}</span>}
                  </p>
                  {row.node!.type !== "participant" && <p className="mt-0.5 max-w-[80ch] text-[14px] leading-normal">{row.node!.type === "answer" ? opening(item.text, 320) : claimLine(item.text, 150)}</p>}
                  {notes.length > 0 && <p className="text-[12px] text-muted-foreground">{notes.join("; ")}</p>}
                  {row.listed && <p className="text-[12px] text-muted-foreground">What lies beneath it is listed at its first place. The right arrow key goes there.</p>}
                </div>
              ) : (
                <p className="flex-1 font-medium">
                  {GROUP[row.group]} <span className="ml-1 text-[12px] font-normal text-muted-foreground">{plural(row.count, "object")}</span>
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
