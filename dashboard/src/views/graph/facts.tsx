/** One object of the graph in words and signs, the same on the canvas and in the outline. */
import type { ReactNode } from "react";
import { KindGlyph } from "@/components/shared/ref-link";
import type { Node } from "@/lib/bundle-types";
import { StatusTag } from "@/components/shared/status";
import { EPISTEMIC, KIND, OBJECT_STATUS, OBJECTION_OUTCOME, OUTCOME, type ObjectStatus } from "@/lib/labels";
import type { Resolved, Resolver } from "@/lib/resolver";
import { findingStatus } from "@/lib/selectors";
import { TypeGlyph } from "./marks";
import { standingWord } from "./words";

export interface Facts {
  ref: string;
  kind: string;
  text: string;
  glyph: ReactNode;
  /** What it rests on, or what became of it. Empty where the run records neither. */
  state: string;
  /** Null when standing does not apply. True is the only thing shown in amber. */
  standing: boolean | null;
  /** The second axis, only where the record gives one. */
  status: ObjectStatus | null;
  statusWord: string;
  target: Resolved | null;
}

export function factsOf(node: Node, resolver: Resolver, arm: string): Facts {
  const target = resolver.resolveRef(node.ref, arm);
  const facts: Facts = {
    // "answer" and "Answer" are one word too many.
    ref: KIND[node.type].toLowerCase() === node.ref ? KIND[node.type] : node.ref,
    kind: node.type === "entry" ? "Exhibit" : KIND[node.type],
    text: target?.text || node.label,
    glyph: <TypeGlyph type={node.type} />,
    state: "",
    standing: null,
    status: null,
    statusWord: "",
    target,
  };
  switch (target?.kind) {
    case "finding":
    case "statement":
    case "ledger_item":
      facts.state = EPISTEMIC[target.data.epistemic_class].label;
      if (target.kind === "finding") facts.status = findingStatus(target.data);
      // The class says "Unresolved" already.
      if (facts.status === "unresolved") facts.status = null;
      if (target.kind === "statement" && target.data.retracted) [facts.status, facts.statusWord] = ["rejected", "Taken back"];
      facts.glyph = <KindGlyph target={target} />;
      break;
    case "challenge":
    case "objection":
      facts.state = target.kind === "challenge" ? OUTCOME[target.data.outcome].label : (OBJECTION_OUTCOME[target.data.outcome].split(":")[0] ?? "");
      facts.standing = target.data.standing;
      facts.glyph = <KindGlyph target={target} />;
      break;
    case "answer":
      if (target.run.answer_contested) facts.status = "contested";
      facts.state = target.data.text ? "" : "The run gave no answer";
  }
  if (facts.status && !facts.statusWord) facts.statusWord = OBJECT_STATUS[facts.status].label;
  return facts;
}

export const spoken = (facts: Facts) =>
  [facts.kind === facts.ref ? facts.kind : `${facts.kind} ${facts.ref}`, facts.state, facts.standing === null ? "" : standingWord(facts.standing), facts.statusWord.toLowerCase(), facts.text]
    .filter(Boolean)
    .join(", ");

export function State({ facts }: { facts: Facts }) {
  const { state, standing, status, statusWord } = facts;
  // For an objection the recorded word is often "stands" itself.
  const word = standing === null || state === "stands" ? null : standingWord(standing);
  return (
    <>
      {state && <span className={standing ? "text-flag" : "text-muted-foreground"}>{state}</span>}
      {word && <span className={standing ? "text-flag" : "text-muted-foreground"}>/ {word}</span>}
      {status && <StatusTag status={status}>{statusWord}</StatusTag>}
    </>
  );
}
