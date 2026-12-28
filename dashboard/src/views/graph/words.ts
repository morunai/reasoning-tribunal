/** Words for the graph. Those for outcomes, classes and kinds of object are in src/lib/labels.ts. */
import type { AgreementState, Edge, NodeType, Relation } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import type { GroupId, Model } from "./model";
import type { Path } from "./path";

/** `short` is written along a line of the selected object. `explain` follows the recorded direction. `below` stands in front of an object in the outline, seen from the one above it. */
export const RELATION: Record<Relation, { label: string; short: string; explain: string; below: string }> = {
  in_answer: { label: "In the answer", short: "in answer", explain: "The answer names this finding as part of its basis.", below: "built on" },
  derived_from: { label: "Derived from", short: "source", explain: "The finding names this as its source.", below: "derived from" },
  rests_on: { label: "Rests on", short: "basis", explain: "A statement, an answer or a step names this as its basis.", below: "rests on" },
  cites: { label: "Cites", short: "cites", explain: "It quotes words from this exhibit. That does not show that the exhibit supports it.", below: "cites" },
  challenges: { label: "Challenges", short: "disputes", explain: "Somebody disputes this. A solid line: it still stands. A broken one: it no longer does.", below: "challenged by" },
  answered_by_revision: { label: "Answered by a revision", short: "revised", explain: "The wording at the other end was changed in reply to the challenge.", below: "revised in reply to" },
  answered_by_withdrawal: { label: "Answered by a withdrawal", short: "taken back", explain: "What the challenge disputed was taken back in reply.", below: "taken back in reply to" },
  objects_to: { label: "Objects to", short: "objects", explain: "The audit objects to this wording.", below: "objected to by" },
  agrees_with: { label: "Agrees with", short: "agrees", explain: "A participant agreed with this outright.", below: "agreed to by" },
};

export const TYPE: Record<NodeType, string> = {
  answer: "Answer",
  finding: "Findings",
  statement: "Statements",
  ledger_item: "Premises",
  challenge: "Challenges",
  objection: "Audit objections",
  entry: "Exhibits",
  next_step: "Suggested steps",
  participant_answer: "Participants' answers",
  participant: "Participants",
  framing: "Framing of the question",
  synthesis: "Synthesis",
  open_question: "Open questions",
};

export const GROUP: Record<GroupId, string> = {
  answer: "Answer",
  findings: "Findings outside the answer",
  steps: "Suggested steps",
  answers: "Participants' answers",
  frame: "Framing and synthesis",
  questions: "Open questions (no links recorded)",
  rest: "Not used by anything above",
};

const AGREEMENT: Record<AgreementState, string> = {
  current: "agreement applies to the present wording",
  "earlier wording": "agreement was to an earlier wording",
  retracted: "what was agreed with has been taken back",
  "challenged later": "what was agreed with was challenged later",
};

/** What a link says beyond its name. */
export function edgeNote(edge: Edge): string | null {
  const { ambiguous, agreement_state } = edge.attributes;
  if (ambiguous) return "the quoted words also occur elsewhere";
  return agreement_state && AGREEMENT[agreement_state];
}

export const standingWord = (standing: boolean) => (standing ? "still stands" : "no longer stands");

export function hiddenWords({ closed, filtered, limited }: { closed: number; filtered: number; limited: number }): string {
  const total = closed + filtered + limited;
  if (!total) return "Nothing is hidden";
  const why = [closed && `${closed} not opened`, filtered && `${filtered} by filters`, limited && `${limited} over the limit`].filter(Boolean);
  return `${plural(total, "object")} hidden: ${why.join(", ")}`;
}

/** One line about a path: what lies beneath, whether the answer names it, and what is disputed. Counts only. */
export function pathWords(path: Path, model: Model, traced: boolean): string {
  const anchor = model.nodes.get(path.anchor)!;
  const count = (type: NodeType) => [...path.beneath].filter((id) => model.nodes.get(id)!.type === type).length;
  const parts: string[] = [];
  if (anchor.type === "answer") {
    const findings = count("finding");
    parts.push(findings ? `The answer names ${plural(findings, "finding")}. Select one to trace it further.` : "The answer names no finding.");
  } else if (!traced) {
    parts.push(`${anchor.ref} and what is one link away from it.`);
  } else if (["finding", "statement", "ledger_item", "challenge", "next_step", "participant_answer"].includes(anchor.type)) {
    const through = [count("finding") && plural(count("finding"), "finding"), count("statement") && plural(count("statement"), "statement"), count("ledger_item") && plural(count("ledger_item"), "premise")].filter(Boolean).join(" and ");
    const exhibits = count("entry");
    parts.push(`${anchor.ref} is traced to ${exhibits ? plural(exhibits, "exhibit") : "no exhibit"}${through ? ` through ${through}` : ""}.`);
  } else {
    parts.push(`What leads to ${anchor.ref}, as far as it is drawn.`);
  }
  if (anchor.type === "finding") parts.push(path.answered ? "The answer names it." : "The answer does not name it.");
  const standing = path.disputes.filter((dispute) => dispute.standing).length;
  if (path.disputes.length) {
    const kind = path.disputes.some(({ id }) => model.nodes.get(id)!.type === "objection") ? ["challenge or objection", "challenges and objections"] : ["challenge", "challenges"];
    parts.push(`${plural(path.disputes.length, kind[0]!, kind[1])} ${path.disputes.length === 1 ? "is" : "are"} aimed at it or at what lies beneath; ${standing} still ${standing === 1 ? "stands" : "stand"}.`);
  }
  return parts.join(" ");
}

/** What the run's own trace of a finding counts although no link leads there. */
export function beyondWords(premises: number, challenges: number): string {
  const parts = [premises && plural(premises, "premise"), challenges && plural(challenges, "challenge")].filter(Boolean);
  return parts.length ? `The run's own trace also counts ${parts.join(" and ")} found through an overlapping quote, without a recorded link.` : "";
}
