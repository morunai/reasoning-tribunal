/** The argument as a tree: the same objects and the same steps as on the map, for the keyboard and for narrow screens. */
import { ChevronRight } from "lucide-react";
import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { claimLine, opening } from "./claim";
import { State } from "./facts";
import type { ArgumentParts } from "./map";
import { outline, stepsOf, type Row } from "./model";
import { edgeNote, facetName } from "./words";

export function ArgumentOutline({ model, root, view, facts, quoted, selected, onInspect, onStep, onClose }: Omit<ArgumentParts, "onStart"> & { onClose: (id: string) => void }) {
  const rows = useMemo(() => outline(model, root, view), [model, root, view]);
  const byKey = useMemo(() => new Map(rows.map((row) => [row.key, row])), [rows]);
  const tree = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const current = active !== null && byKey.has(active) ? active : rows[0]!.key;
  // An object can stand in several rows. Only one of them is marked: where the reader is, else the first.
  const chosen = selected === null ? undefined : (rows.find((row) => row.key === current && row.kind === "object" && row.id === selected) ?? rows.find((row) => row.kind === "object" && row.id === selected))?.key;

  const focus = (row: Row | undefined) => {
    if (!row) return;
    setActive(row.key);
    tree.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(row.key)}"]`)?.focus();
  };
  const toggle = (row: Row) => {
    if (row.kind !== "object") return onStep(row.id, row.facet!, row.kind === "more");
    // An object opens with its first step. The others stand closed beside it.
    if (row.open) onClose(row.id);
    else if (row.open === false) onStep(row.id, stepsOf(model, row.id)[0]!.facet);
  };
  const act = (row: Row, index: number) => {
    if (row.kind === "object") return onInspect(row.id);
    toggle(row);
    // The row goes away with its use, and the first of the new ones takes its place.
    if (row.kind === "more") requestAnimationFrame(() => tree.current?.querySelectorAll<HTMLElement>("[data-row]")[index]?.focus());
  };

  const onKeyDown = (event: KeyboardEvent, row: Row, index: number) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const keys: Record<string, () => void> = {
      ArrowDown: () => focus(rows[index + 1]),
      ArrowUp: () => focus(rows[index - 1]),
      Home: () => focus(rows[0]),
      End: () => focus(rows.at(-1)),
      ArrowRight: () => {
        if (row.listed) focus(byKey.get(row.listed!));
        else if (row.open === false) toggle(row);
        else if (row.open) focus(rows[index + 1]);
      },
      ArrowLeft: () => {
        const parent = byKey.get(row.parent ?? "");
        if (!row.open) return focus(parent);
        toggle(row);
        // When its last step closes, an object closes with it, and this row is gone.
        if (row.kind === "step" && !rows.some((r) => r.parent === row.parent && r.kind === "step" && r.open && r !== row)) focus(parent);
      },
      Enter: () => act(row, index),
      " ": () => act(row, index),
    };
    const run = keys[event.key];
    if (!run) return;
    event.preventDefault();
    run();
  };

  return (
    <div ref={tree} role="tree" aria-label="Argument as an outline" aria-describedby="argument-keys">
      {rows.map((row, index) => {
        const item = row.kind === "object" ? facts(row.id) : null;
        const type = model.items.get(row.id)!.node?.type ?? null;
        const isRoot = row.parent === null;
        const above = row.parent === null ? undefined : byKey.get(row.parent)?.id;
        const words = item?.type === "entry" && above ? quoted(above, row.id) : null;
        const note = row.edges.map(edgeNote).find(Boolean);
        return (
          <div
            key={row.key}
            role="treeitem"
            data-row={row.key}
            data-kind={row.kind}
            aria-level={row.level}
            aria-posinset={row.position}
            aria-setsize={row.siblings}
            aria-expanded={row.open ?? undefined}
            aria-selected={row.key === chosen}
            tabIndex={row.key === current ? 0 : -1}
            onFocus={() => setActive(row.key)}
            onKeyDown={(event) => onKeyDown(event, row, index)}
            onClick={() => act(row, index)}
            style={{ "--level": row.level } as CSSProperties}
            className="arg-row cursor-pointer focus-visible:outline-offset-[-2px]"
          >
            <span aria-hidden className="arg-guide" />
            <div className={cn("flex min-w-0 items-start gap-1 rounded-control pr-3 transition-colors duration-(--dur-state) hover:bg-muted", row.key === chosen && "bg-accent hover:bg-accent", row.key === chosen && "is-chosen")}>
              {row.open === null ? (
                <span className="w-7 flex-none pointer-coarse:w-10" />
              ) : (
                <span
                  aria-hidden
                  title={row.open ? "Close" : "Open"}
                  onClick={(event) => {
                    event.stopPropagation();
                    setActive(row.key);
                    toggle(row);
                  }}
                  className={cn("flex w-7 flex-none items-center justify-center text-faint hover:text-strong pointer-coarse:w-10", item ? "h-9 pointer-coarse:h-11" : "h-8 pointer-coarse:h-11")}
                >
                  <ChevronRight className={cn("size-3.5 transition-transform duration-(--dur-state)", row.open && "rotate-90")} />
                </span>
              )}
              {item ? (
                <div className={cn("min-w-0 flex-1", isRoot ? "py-2.5" : "py-2")}>
                  <p className="flex flex-wrap items-baseline gap-x-3 text-[12.5px] text-muted-foreground">
                    <span>{item.name}</span>
                    {item.type !== "answer" && item.type !== "entry" && item.type !== "participant" && <span className="machine text-faint">{item.ref}</span>}
                  </p>
                  {item.type !== "participant" && (
                    <p className={cn("mt-0.5 max-w-[80ch]", isRoot ? "text-[17px] leading-[1.45] font-semibold tracking-[-0.018em] text-strong" : "text-[14px] leading-normal", item.type === "earlier" && "text-muted-foreground")}>
                      {item.type === "earlier" && <span aria-hidden className="mr-2 font-mono text-faint">−</span>}
                      {words ? `“${words}”` : isRoot ? opening(item.text, 340) : claimLine(item.text, 220)}
                    </p>
                  )}
                  <p className="mt-1 flex flex-wrap gap-x-3 text-[12px] text-muted-foreground empty:hidden">
                    <State facts={item} />
                    {note && <span>{note}</span>}
                    {row.listed && <span>Opened further up. The right arrow key goes there.</span>}
                  </p>
                </div>
              ) : (
                <p className={cn("flex h-8 items-center gap-2 text-[13px] font-medium pointer-coarse:h-11", row.kind === "more" ? "text-primary" : row.open ? "text-foreground" : "text-muted-foreground")}>
                  {row.kind === "more" ? (
                    `Show ${row.count} more`
                  ) : (
                    <>
                      {facetName(row.facet!, type)} <span className="machine font-normal text-faint">{row.count}</span>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
