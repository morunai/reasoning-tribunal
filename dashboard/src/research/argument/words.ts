/** Words for the argument. Those for outcomes, classes and kinds of object are in src/lib/labels.ts. */
import type { AgreementState, Edge, NodeType, Relation } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import type { Facet, GroupId, Shown, Stage } from "./model";

/** The name of a step, by the object that opens it. */
export function facetName(facet: Facet, type: NodeType | null): string {
  switch (facet) {
    case "support":
      return type === "answer" ? "Built on" : type === "finding" ? "Derived from" : "Rests on";
    case "quotes":
      return "Quotes";
    case "challenges":
      return "Challenged";
    case "earlier":
      return "Reworded";
    case "agreement":
      return "Agreed to";
  }
}

export const STAGE: Record<Stage, { label: string; explain: string }> = {
  beneath: { label: "What those rest on", explain: "Statements and premises, down to the last one" },
  quotes: { label: "Passages", explain: "The words of the input that the objects on screen quote" },
  challenges: { label: "Challenges", explain: "Challenges and audit objections aimed at the objects on screen" },
  earlier: { label: "Rewrites", explain: "What the objects on screen said before the run changed their words" },
};

/** What stands in front of an object, seen from the one it hangs on. */
export const RELATION: Record<Relation, string> = {
  in_answer: "Basis of the answer",
  derived_from: "Derived from",
  rests_on: "Rests on",
  cites: "Quotes",
  challenges: "Challenged by",
  answered_by_revision: "Reworded in reply to",
  answered_by_withdrawal: "Taken back in reply to",
  objects_to: "Objected to by",
  agrees_with: "Agreed to by",
};

/** The same link read upwards: where an object leads. */
export const UPWARDS: Record<Relation, string> = {
  in_answer: "Basis of",
  derived_from: "Source of",
  rests_on: "Basis of",
  cites: "Quoted by",
  challenges: "Aimed at",
  answered_by_revision: "Aimed at",
  answered_by_withdrawal: "Aimed at",
  objects_to: "Aimed at",
  agrees_with: "Agrees with",
};

export const GROUP: Record<GroupId, string> = {
  answer: "The answer",
  named: "Findings in the answer",
  findings: "Other findings",
  steps: "Suggested steps",
  answers: "Participants' answers",
  frame: "Framing and synthesis",
  questions: "Open questions",
  rest: "Used by none of these",
};

const AGREEMENT: Record<AgreementState, string> = {
  current: "Agreed to the present wording",
  "earlier wording": "Agreed to an earlier wording",
  retracted: "What was agreed to has been taken back",
  "challenged later": "What was agreed to was challenged later",
};

/** What a link says beyond its name. */
export function edgeNote(edge: Edge): string | null {
  const { ambiguous, agreement_state } = edge.attributes;
  if (ambiguous) return "The quoted words also occur elsewhere";
  return agreement_state && AGREEMENT[agreement_state];
}

/** How much is on screen and how much is not. The two always add up to everything beneath the conclusion. */
export function countWords({ ids, beneath, limited }: Pick<Shown, "ids" | "beneath" | "limited">): [shown: string, hidden: string] {
  const here = ids.length - 1;
  if (!beneath) return ["The run recorded nothing beneath it.", ""];
  const left = beneath - here;
  if (!left) return [beneath === 1 ? "Showing the one object beneath it." : `Showing all ${beneath} objects beneath it.`, ""];
  return [`Showing ${here} of ${plural(beneath, "object")} beneath it.`, limited ? `${left} not shown; ${limited} of them do not fit on the map, but stand in the outline.` : `${left} not opened yet.`];
}

/** What the run's own trace of a finding counts although no link leads there. */
export function beyondWords(premises: number, challenges: number): string {
  const parts = [premises && plural(premises, "premise"), challenges && plural(challenges, "challenge")].filter(Boolean);
  return parts.length ? `The run's own trace also counts ${parts.join(" and ")} found through an overlapping quote, without a recorded link.` : "";
}
