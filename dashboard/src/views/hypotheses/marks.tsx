/** Words and shapes of this view. A shape never stands without its word. */
import type { ReactNode } from "react";
import { ClassTag, FlagTag } from "@/components/shared/origin";
import type { Hypothesis, ReviewedLink, ReviewStatus } from "@/lib/bundle-types";
import { REVIEW } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { ClassGlyph } from "@/components/shared/glyph";
import type { Side } from "./model";

export const SIDE: Record<Side, string> = { supporting: "supports", counter: "counts against" };
export const PROPOSED = "proposed, not established";

const SHORT_REVIEW: Record<ReviewStatus, string> = { unreviewed: "not reviewed", confirmed: "confirmed", disputed: "disputed", rejected: "rejected" };

const EXPLAIN: Record<Hypothesis["epistemic_status"], string> = {
  supported_as_self_report: "Someone says so in the input. Nothing independent backs it.",
  contested: "The linked items point both ways, or the models disagreed.",
  unresolved: "The input does not settle it.",
  insufficient_evidence: "The input has too little on it to say more.",
};

/** The status that the author of the analysis gave, as glyph and word. */
export function StatusTag({ status }: { status: Hypothesis["epistemic_status"] }) {
  return (
    <span title={EXPLAIN[status]} className="inline-flex">
      {status === "contested" ? (
        <FlagTag>Contested</FlagTag>
      ) : status === "unresolved" ? (
        <ClassTag value="unresolved" />
      ) : (
        <span
          className="label inline-flex items-center gap-1.5 border border-border-strong px-1.5 py-px"
          style={{ color: `var(--ep-${status === "supported_as_self_report" ? "self_report" : "hypothesis"})` }}
        >
          <ClassGlyph value={status === "supported_as_self_report" ? "self_report" : "hypothesis"} className="size-2.5" />
          {status === "supported_as_self_report" ? "Self-report only" : "Too little evidence"}
        </span>
      )}
    </span>
  );
}
export const statusText = (status: Hypothesis["epistemic_status"]) => EXPLAIN[status];

/** A line that ends in a block (for) or at a bar (against). */
export function SideGlyph({ side, className }: { side: Side; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className={cn("size-3 flex-none", className)}>
      {side === "supporting" ? (
        <>
          <path d="M0 8h8" />
          <path d="M8 4.5h7v7H8z" fill="currentColor" />
        </>
      ) : (
        <path d="M0 8h10M10 2.5v11M14 2.5v11" />
      )}
    </svg>
  );
}

const REVIEW_SHAPE: Record<ReviewStatus, ReactNode> = {
  unreviewed: <path d="M3 3h10v10H3z" strokeDasharray="2.5 2.5" />,
  confirmed: <path d="M2.5 8.5 6.5 12.5 13.5 4" />,
  disputed: <path d="M8 2v7M8 12v2" strokeWidth="2" />,
  rejected: <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />,
};

export function ReviewMark({ status, wordHidden = false }: { status: ReviewStatus; wordHidden?: boolean }) {
  return (
    <span title={REVIEW[status]} className={cn("inline-flex items-center gap-1 whitespace-nowrap", status === "confirmed" ? "text-foreground" : status === "disputed" ? "text-flag" : "text-muted-foreground")}>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className="size-2.5 flex-none">
        {REVIEW_SHAPE[status]}
      </svg>
      <span className={wordHidden ? "sr-only" : undefined}>{SHORT_REVIEW[status]}</span>
    </span>
  );
}

/** What the author says about a link, and what the reviewer says about that. */
export function LinkNotes({ link, className }: { link: ReviewedLink; className?: string }) {
  if (!link.note && !link.review.note) return null;
  return (
    <span className={cn("block text-[12px] leading-snug", className)}>
      {link.note && <span className={cn("block", link.review.status === "rejected" && "text-muted-foreground line-through")}>{link.note}</span>}
      {link.review.note && <span className="mt-0.5 block text-muted-foreground">Reviewer: {link.review.note}</span>}
    </span>
  );
}
