/** What the comparison shows of one hypothesis, in the words of the analysis. Nothing here is chosen by strength. */
import type { Hypothesis, ReviewedLink } from "@/lib/bundle-types";
import { splitLead } from "@/components/shared/long-text";
import { firstConfirmed } from "@/lib/selectors";
import { countedLinks, type Side } from "./model";

export const FIRST_IN: Record<Side, string> = {
  supporting: "First confirmed item in support, in the analysis' order",
  counter: "First confirmed item against, in the analysis' order",
};
export const NOT_STATED = "not stated in the analysis";

/** The item to show, or in words why there is none. */
export function firstItem(h: Hypothesis, side: Side): { link: ReviewedLink; none: null } | { link: null; none: string } {
  const link = firstConfirmed(h[side]);
  if (link) return { link, none: null };
  if (countedLinks(h[side], false).length) return { link: null, none: "No link here was confirmed by a second model. The dossier has the others." };
  return { link: null, none: h[side].length ? "Every link here was rejected by the reviewer." : "The analysis lists nothing here." };
}

/** Who confirmed a link. A bundle can hold a confirmation without a name, or by the author itself. */
export function confirmedBy({ review }: ReviewedLink, author: string): string {
  if (!review.reviewer_model) return "reviewer not named";
  return review.reviewer_model === author ? `by ${author}, which also wrote the analysis` : `by ${review.reviewer_model}`;
}

export interface HypothesisBrief {
  /** The first sentence of the statement, whole. */
  claim: string;
  /** Whether the statement goes on after it. */
  more: boolean;
  /** The first of its unknowns. */
  question: string | null;
  /** Its other unknowns, and the explanations it names beside itself. */
  unexplained: { unknowns: string[]; alternatives: string[] };
  /** Instead of `unexplained`, when both of its lists are empty. */
  notStated: string | null;
}

export function briefOf(h: Hypothesis): HypothesisBrief {
  const [claim, rest] = splitLead(h.statement);
  const [question = null, ...unknowns] = h.unknowns;
  const nothing = !unknowns.length && !h.alternatives.length;
  return {
    claim,
    more: rest !== null,
    question,
    unexplained: { unknowns, alternatives: h.alternatives },
    notStated: nothing ? (question ? `${NOT_STATED}, apart from the unresolved question` : NOT_STATED) : null,
  };
}
