import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The id of a participant as a name: `claude` becomes `Claude`. */
export const participantName = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** The letter in the tile. Two participants the engine knows begin with a C. */
const TILE: Record<string, string> = { codex: "X" };

/**
 * Who did something: a letter in a tile, the name, and what they did as `children` ("objected"). The tile is filled for
 * the first participant of the run and an outline for the others, so that two of them can be told apart in a list.
 */
export function Participant({ id, first = false, children, className }: { id: string; first?: boolean; children?: ReactNode; className?: string }) {
  const name = participantName(id);
  return (
    <span className={cn("inline-flex items-center gap-2 text-[13.5px] text-muted-foreground", className)}>
      <span aria-hidden className={cn("grid size-5 flex-none place-items-center rounded-[6px] text-[11px] leading-none font-semibold", first ? "bg-button text-button-foreground" : "border border-control text-foreground")}>
        {TILE[id] ?? name.charAt(0)}
      </span>
      <span>
        <span className="font-medium text-foreground">{name}</span>
        {children && <> {children}</>}
      </span>
    </span>
  );
}
