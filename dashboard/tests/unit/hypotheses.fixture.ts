/** An invented analysis of the synthetic demonstration, with every kind of link. The people and events are fictional. */
import type { Bundle, Hypothesis, ReviewedLink, ReviewStatus } from "../../src/lib/bundle-types";
import { demo } from "../fixtures/bundles";

const link = (ref: string, note: string, status: ReviewStatus = "unreviewed", reviewer: string | null = null): ReviewedLink => ({
  ref,
  note,
  review: { status, reviewer_model: status === "unreviewed" ? null : "invented-reviewer", note: reviewer },
});

const hypotheses: Hypothesis[] = [
  {
    origin: "post_hoc_analysis",
    id: "H1",
    title: "He is waiting for the written terms",
    statement: "Bramwell's silence is a postponement. He has not decided, because he has not seen what the post would really involve.",
    epistemic_status: "unresolved",
    supporting: [
      link("F3", "His one reply contains no refusal.", "confirmed", "The finding says so directly."),
      link("F4", "He may not know the written terms yet.", "confirmed"),
      link("D:F1", "He has said neither that he would leave nor that he would come.", "disputed", "Silence fits every explanation here."),
      link("offer-letter:3", "The letter sets out the terms.", "rejected", "It does not say what he has read."),
    ],
    counter: [link("F5", "The coldness began before any terms were known.")],
    alternatives: ["H2", "H3"],
    model_disagreement: [{ refs: ["claude.S3", "codex.S1"], note: "One leaves the meaning of the reply open. The other says that it is not a refusal." }],
    unknowns: ["What she asked him in the car.", "Whether he has seen the letter."],
  },
  {
    origin: "post_hoc_analysis",
    id: "H2",
    title: "He is worn out by his own winter",
    statement: "The distance comes from the lost contract and the night shifts, and the offer only happened to arrive at the same time.",
    epistemic_status: "supported_as_self_report",
    supporting: [link("context:9", "He says himself that he is tired.", "confirmed", "His words, as she reports them."), link("F1", "He has not named the offer as a problem.")],
    counter: [link("F5", "By her account the change starts with the offer.", "confirmed"), link("F6", "The earlier episode was about distance.", "rejected")],
    alternatives: ["H1", "H3"],
    model_disagreement: [],
    unknowns: ["When exactly the strain began."],
  },
  {
    origin: "post_hoc_analysis",
    id: "H3",
    title: "He fears distance, as with his brother",
    statement: "He withdraws when somebody close moves away. The offer sets off the same reaction.",
    epistemic_status: "contested",
    supporting: [link("F5", "The change is tied to the offer in time.", "disputed", "Timing alone."), link("F6", "A single earlier case, known from one line.")],
    counter: [link("C:F5", "The other run finds the cause of the earlier case unknown.")],
    alternatives: ["H2"],
    model_disagreement: [{ refs: ["claude.S6", "codex.S3"], note: "Both see a reason to worry. They differ on how far one case carries." }],
    unknowns: [],
  },
  {
    origin: "post_hoc_analysis",
    id: "H4",
    title: "The question says more about her fear than about him",
    statement: "Expecting him to leave may spare her from asking whether she wants the post.",
    epistemic_status: "insufficient_evidence",
    supporting: [link("F12", "She once gave others a cover reason.", "rejected", "Another town, another year.")],
    counter: [],
    alternatives: [],
    model_disagreement: [],
    unknowns: ["Whether she would go if she were sure of him."],
  },
];

export const invented = (): Hypothesis[] => structuredClone(hypotheses);

export function withHypotheses(): Bundle {
  const bundle = demo();
  bundle.analysis = {
    provenance: { author_model: "invented-model", written_utc: "2026-12-28T10:00:00Z", inputs: ["demo-bundle.json"], note: "Invented for tests." },
    hypotheses: invented(),
    decision: null,
  };
  return bundle;
}
