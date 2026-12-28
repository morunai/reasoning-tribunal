/** The path of the selected object: what it shows, in words and as three switches. */
import type { ReactNode } from "react";
import { Button } from "@/components/ui/knowns/button";
import type { PathOptions } from "./path";

export function PathBar({ options, onOptions, challenges, revisions, active, onClear, children }: {
  options: PathOptions;
  onOptions: (next: PathOptions) => void;
  /** Null while no path is shown. */
  challenges: number | null;
  revisions: number | null;
  active: boolean;
  onClear: () => void;
  children: ReactNode;
}) {
  const count = (value: number | null) => (value === null ? "" : ` (${value})`);
  const switches: [keyof PathOptions, string, string][] = [
    ["source", "Trace to source", "Down to the exhibits and up to the answer. Off: only what is one link away."],
    ["challenges", `Show challenges${count(challenges)}`, "Challenges and audit objections aimed at anything on the path"],
    ["revisions", `Show revisions${count(revisions)}`, "What was reworded or taken back on the path, and the challenges it answers"],
  ];
  return (
    <div className="border border-b-0 border-border-strong bg-surface px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <div role="group" aria-label="Path of the selected object" className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          {switches.map(([key, label, title]) => (
            <label key={key} title={title} className="flex cursor-pointer items-center gap-2 text-[13px] font-medium pointer-coarse:py-1.5">
              <input type="checkbox" className="check" checked={options[key]} onChange={() => onOptions({ ...options, [key]: !options[key] })} />
              {label}
            </label>
          ))}
        </div>
        {active && (
          <Button variant="quiet" size="xs" className="ml-auto" title="Clear the path (Escape)" onClick={onClear}>
            Clear the path
          </Button>
        )}
      </div>
      <p role="status" className="type-note mt-1 text-muted-foreground">
        {children}
      </p>
    </div>
  );
}
