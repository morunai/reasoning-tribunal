/**
 * "As known on": the timeline without anything that was sent after a day. It goes by when passages were sent and by
 * nothing else. What the models wrote has no such date: it is held back when it quotes a passage from a later day.
 */
import { plural } from "@/lib/format";
import type { DatedEntry, Placed, Tension } from "./model";

/** The last day that counts, or null for everything. */
export type Cutoff = number | null;

export const sentBy = (at: number, cutoff: Cutoff) => cutoff === null || at < cutoff + 1;

export interface Known {
  entries: DatedEntry[];
  findings: Placed[];
  hypotheses: Placed[] | null;
  tensions: Tension[];
  /** How many of each are held back. */
  hidden: { entries: number; findings: number; hypotheses: number };
}

/** An object goes as soon as one passage it cites, or may cite, is later: what is left would misstate what it rests on. */
export function knownBy(all: Omit<Known, "hidden">, cutoff: Cutoff): Known {
  const entries = all.entries.filter((e) => sentBy(e.at, cutoff));
  const early = <T extends { last: number }>(items: T[]) => items.filter((item) => sentBy(item.last, cutoff));
  const findings = early(all.findings);
  const hypotheses = all.hypotheses && early(all.hypotheses);
  // A connector of a hypothesis goes with it, also when the two passages it joins are early enough.
  const gone = new Set((all.hypotheses ?? []).filter((h) => !hypotheses!.includes(h)).map((h) => h.ref));
  return {
    entries,
    findings,
    hypotheses,
    tensions: early(all.tensions).filter((t) => !gone.has(t.ref)),
    hidden: {
      entries: all.entries.length - entries.length,
      findings: all.findings.length - findings.length,
      hypotheses: (all.hypotheses?.length ?? 0) - (hypotheses?.length ?? 0),
    },
  };
}

/** What the page says while something is held back. `actions` counts the dated next actions that lose their lane. */
export function heldBackText({ hidden }: Known, { actions, undated }: { actions: number; undated: number }): string[] {
  const later = [hidden.findings ? plural(hidden.findings, "finding") : "", hidden.hypotheses ? plural(hidden.hypotheses, "hypothesis", "hypotheses") : ""].filter(Boolean);
  return [
    hidden.entries ? `Everything sent after this day is hidden: ${plural(hidden.entries, "passage")}.` : "No dated passage was sent after this day.",
    ...(later.length ? [`Also hidden, because they quote or link to a later passage: ${later.join(" and ")}.`] : []),
    ...(actions ? ["The recommended next actions are hidden too, because they were written with every passage in view."] : []),
    ...(undated ? [`${plural(undated, "passage")} without a send time cannot be placed before or after it.`] : []),
    "Only the passages were there on that day. The findings and hypotheses that are left were written later, with every passage in view. The evidence panel and the other views still show everything.",
  ];
}
