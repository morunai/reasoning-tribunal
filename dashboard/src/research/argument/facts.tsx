/** One object of the argument in words and signs, the same on the map and in the outline. */
import { ClassGlyph, FlagGlyph } from "@/components/shared/glyph";
import { participantName } from "@/components/shared/participant";
import { lineText, sourceName } from "@/components/shared/quote";
import { StatusWord } from "@/components/shared/status";
import type { Edge, EpistemicClass, NodeType } from "@/lib/bundle-types";
import { EPISTEMIC, KIND, OBJECT_STATUS, OBJECTION_OUTCOME, OUTCOME, type ObjectStatus } from "@/lib/labels";
import type { Resolved, Resolver } from "@/lib/resolver";
import { findingStatus } from "@/lib/selectors";
import type { Item } from "./model";
import { RELATION } from "./words";

export interface Facts {
  ref: string;
  type: NodeType | "earlier";
  /** What it is and whose: "Claude's statement", "Context, line 7". */
  name: string;
  text: string;
  /** What a claim rests on. */
  rests: EpistemicClass | null;
  /** What became of a challenge or an objection, in the words of the record. */
  outcome: string;
  /** Null when standing does not apply. */
  standing: boolean | null;
  /** The second axis, only where the record gives one. */
  status: { value: ObjectStatus; word: string } | null;
}

const whose = (id: string, thing: string) => `${participantName(id)}'s ${thing}`;

export function factsOf(item: Item, resolver: Resolver, arm: string): Facts {
  if (item.change) {
    const { before, participant, after } = item.change;
    return {
      ref: item.ref,
      type: "earlier",
      name: `${participantName(participant)}'s earlier wording`,
      text: typeof before === "string" ? before : (before?.text ?? ""),
      rests: null,
      outcome: after === null ? "Taken back" : "Replaced in review",
      standing: null,
      status: null,
    };
  }
  const node = item.node!;
  const target = resolver.resolveRef(node.ref, arm);
  const facts: Facts = { ref: node.ref, type: node.type, name: KIND[node.type], text: target?.text || node.label, rests: null, outcome: "", standing: null, status: null };
  const mark = (value: ObjectStatus, word = OBJECT_STATUS[value].label) => (facts.status = { value, word });
  switch (target?.kind) {
    case "finding": {
      facts.rests = target.data.epistemic_class;
      const status = findingStatus(target.data);
      // The class says "Unresolved" already.
      if (status && status !== "unresolved") mark(status);
      break;
    }
    case "statement":
      facts.name = whose(target.data.participant, "statement");
      facts.rests = target.data.epistemic_class;
      if (target.data.retracted) mark("rejected", "Taken back");
      break;
    case "ledger_item":
      facts.name = whose(target.data.author, "premise");
      facts.rests = target.data.epistemic_class;
      break;
    case "challenge":
      facts.name = whose(target.data.raised_by, "challenge");
      facts.outcome = OUTCOME[target.data.outcome].label;
      facts.standing = target.data.standing;
      break;
    case "objection":
      facts.outcome = OBJECTION_OUTCOME[target.data.outcome].split(":")[0]!;
      facts.outcome = facts.outcome.charAt(0).toUpperCase() + facts.outcome.slice(1);
      facts.standing = target.data.standing;
      break;
    case "participant":
      facts.name = participantName(target.ref);
      break;
    case "participant_answer":
      facts.name = whose(target.data.id, "answer");
      break;
    case "answer":
      if (target.run.answer_contested) mark("contested");
      if (!target.data.text) facts.outcome = "The run gave no answer";
      break;
    case "entry": {
      const { source_kind, document, first_line, last_line } = target.data;
      facts.name = `${sourceName(source_kind === "document" ? document : source_kind)}, ${lineText(first_line, last_line)}`;
    }
  }
  return facts;
}

/** The words that one object quotes from a passage, as the run located them. Null where the parent quotes nothing there. */
export function quotedIn(parent: Resolved | null, entry: string): string | null {
  if (parent?.kind !== "finding" && parent?.kind !== "statement" && parent?.kind !== "ledger_item" && parent?.kind !== "challenge") return null;
  const words = parent.data.quotes.filter((quote) => quote.entry_ids.includes(entry)).map((quote) => quote.text);
  return words.length ? words.join(" … ") : null;
}

/** "Derived from Claude's statement": the link and the object at its end as one phrase. */
export function phrase(edges: readonly Edge[], facts: Facts): string {
  if (facts.type === "earlier" || !edges.length) return facts.name;
  const relations = edges.map((edge) => edge.relation);
  if (relations.includes("in_answer")) return "Finding in the answer";
  // A revision answers the challenge that stands beneath it, so the challenge is what the reader has to know first.
  const relation = relations.find((r) => r === "challenges" || r === "objects_to") ?? relations[0]!;
  if (facts.type === "challenge") return `${RELATION[relation]} ${facts.name.replace(/'s challenge$/, "")}`;
  if (facts.type === "objection") return `${RELATION[relation]} the audit`;
  const own = facts.type === "finding" || facts.type === "answer" ? facts.name.toLowerCase() : facts.name;
  return `${RELATION[relation]} ${own}`;
}

export const standingWord = (standing: boolean) => (standing ? "still stands" : "no longer stands");

/** Everything on the last line of a card, as text. */
export const stateWords = ({ rests, outcome, standing, status }: Facts) =>
  [rests && EPISTEMIC[rests].label, outcome, standing !== null && standingWord(standing), status?.word].filter(Boolean).join(", ");

export function State({ facts }: { facts: Facts }) {
  const { rests, outcome, standing, status } = facts;
  // For an objection the recorded word is often "stands" itself.
  const word = standing === null || outcome === "Stands" ? "" : standingWord(standing);
  return (
    <>
      {rests && (
        <span title={EPISTEMIC[rests].explain} className="status-word">
          <ClassGlyph value={rests} className="size-2.5" />
          {EPISTEMIC[rests].label}
        </span>
      )}
      {outcome && (
        <span className="status-word">
          {standing !== null && <FlagGlyph standing={standing} className="size-2.5" />}
          <span>
            {outcome}
            {word && <span className={standing ? "text-foreground" : undefined}>, {word}</span>}
          </span>
        </span>
      )}
      {status && <StatusWord status={status.value} className="text-[13px]">{status.word}</StatusWord>}
    </>
  );
}
