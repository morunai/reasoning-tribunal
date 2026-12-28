import { ReviewMark } from "@/components/shared/review-mark";
import type { DigestReview } from "@/lib/bundle-types";

/** Only where a second model disputes the retelling. What it confirmed or did not read is said once, under "How it was done". */
export function Disputed({ review }: { review: DigestReview | null | undefined }) {
  if (review?.status !== "disputed") return null;
  return (
    <p className="type-note mt-2 text-muted-foreground">
      <ReviewMark status="disputed" /> by a reviewer{review.note && `: ${review.note}`}
    </p>
  );
}
