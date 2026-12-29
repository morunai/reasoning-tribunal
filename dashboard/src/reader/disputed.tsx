import { ReviewMark } from "@/components/shared/review-mark";
import type { DigestReview } from "@/lib/bundle-types";

const CHECKED: Record<DigestReview["status"], string> = {
  unreviewed: "Not checked by a second model",
  confirmed: "Checked by a second model",
  disputed: "Disputed by a second model",
};

/** What a second model made of one part of the account, in a few quiet words. For the statements that everything else hangs on. */
export const CheckNote = ({ review }: { review: DigestReview }) => <span className="label text-faint">{CHECKED[review.status]}</span>;

/** The same for a whole part of the page, only where nobody checked any of it. */
export const Unchecked = ({ items }: { items: readonly { review: DigestReview }[] }) => (items.length > 0 && items.every(({ review }) => review.status === "unreviewed") ? <CheckNote review={items[0]!.review} /> : null);

/** Only where a second model disputes the retelling. How much it checked is counted once, under "How it was done". */
export function Disputed({ review }: { review: DigestReview | null | undefined }) {
  if (review?.status !== "disputed") return null;
  return (
    <p className="type-note mt-2 text-muted-foreground">
      <ReviewMark status="disputed" /> by a reviewer{review.note && `: ${review.note}`}
    </p>
  );
}
