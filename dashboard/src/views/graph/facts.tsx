/** One object of the graph in words and signs, the same on the canvas and in the outline. */
import type { ReactNode } from "react";
import { FlagGlyph } from "@/components/shared/glyph";
import { KindGlyph } from "@/components/shared/ref-link";
import type { Node } from "@/lib/bundle-types";
import { EPISTEMIC, KIND, OBJECTION_OUTCOME, OUTCOME } from "@/lib/labels";
import type { Resolved, Resolver } from "@/lib/resolver";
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
  contested: boolean;
  target: Resolved | null;
}

export function factsOf(node: Node, resolver: Resolver, arm: string): Facts {
  const target = resolver.resolveRef(node.ref, arm);
  const facts: Facts = {
    ref: node.ref,
    kind: node.type === "entry" ? "Exhibit" : KIND[node.type],
    text: target?.text || node.label,
    glyph: <TypeGlyph type={node.type} />,
    state: "",
    standing: null,
    contested: false,
    target,
  };
  switch (target?.kind) {
    case "finding":
    case "statement":
    case "ledger_item":
      facts.state = EPISTEMIC[target.data.epistemic_class].label;
      facts.contested = target.kind === "finding" && target.data.contested;
      facts.glyph = <KindGlyph target={target} />;
      break;
    case "challenge":
    case "objection":
      facts.state = target.kind === "challenge" ? OUTCOME[target.data.outcome].label : (OBJECTION_OUTCOME[target.data.outcome].split(":")[0] ?? "");
      facts.standing = target.data.standing;
      facts.glyph = <KindGlyph target={target} />;
  }
  return facts;
}

export const spoken = (facts: Facts) =>
  [`${facts.kind} ${facts.ref}`, facts.state, facts.standing === null ? "" : standingWord(facts.standing), facts.contested ? "contested" : "", facts.text]
    .filter(Boolean)
    .join(", ");

export function State({ facts }: { facts: Facts }) {
  const { state, standing, contested } = facts;
  // For an objection the recorded word is often "stands" itself.
  const word = standing === null || state === "stands" ? null : standingWord(standing);
  return (
    <>
      {state && <span className={standing ? "text-flag" : "text-muted-foreground"}>{state}</span>}
      {word && <span className={standing ? "text-flag" : "text-muted-foreground"}>/ {word}</span>}
      {contested && (
        <span className="inline-flex items-center gap-1 text-flag">
          <FlagGlyph standing className="size-2.5" />
          Contested
        </span>
      )}
    </>
  );
}
