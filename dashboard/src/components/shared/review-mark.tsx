/** What a reviewer made of a link, as shape and word. The same everywhere, so that a disputed link never looks like an unreviewed one. */
import type { ReactNode } from "react";
import type { ReviewStatus } from "@/lib/bundle-types";
import { REVIEW } from "@/lib/labels";
import { cn } from "@/lib/utils";

const SHORT: Record<ReviewStatus, string> = { unreviewed: "not reviewed", confirmed: "confirmed", disputed: "disputed", rejected: "rejected" };

const SHAPE: Record<ReviewStatus, ReactNode> = {
  unreviewed: <path d="M3 3h10v10H3z" strokeDasharray="2.5 2.5" />,
  confirmed: <path d="M2.5 8.5 6.5 12.5 13.5 4" />,
  disputed: <path d="M8 2v7M8 12v2" strokeWidth="2" />,
  rejected: <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />,
};

export function ReviewMark({ status, wordHidden = false }: { status: ReviewStatus; wordHidden?: boolean }) {
  return (
    <span title={REVIEW[status]} className={cn("inline-flex items-center gap-1 whitespace-nowrap", status === "confirmed" ? "text-foreground" : status === "disputed" ? "text-flag" : "text-muted-foreground")}>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className="size-2.5 flex-none">
        {SHAPE[status]}
      </svg>
      <span className={wordHidden ? "sr-only" : undefined}>{SHORT[status]}</span>
    </span>
  );
}
