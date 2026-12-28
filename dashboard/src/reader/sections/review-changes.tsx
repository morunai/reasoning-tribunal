/** What review changed: every recorded change, one open at a time in a window that reads like a pull request. */
import { useMemo } from "react";
import { DisclosureLine } from "@/components/shared/disclosure";
import { Panel } from "@/components/ui/panel";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { useChosenChange } from "../review/address";
import { ChangeList, ChangePicker } from "../review/change-list";
import { countMeaning, firstShown, reviewItems, rewordedSentence, type ReviewItem } from "../review/model";
import { ReviewWindow } from "../review/review-window";
import { ReaderSection } from "../section";

export function ReviewChanges(_: SectionProps) {
  const { run, digest, arm } = useReader();
  const items = useMemo(() => (run ? reviewItems(run, digest, arm?.id ?? null) : []), [run, digest, arm]);
  return items.length ? <Changes items={items} first={run!.participants[0]?.id} /> : null;
}

function Changes({ items, first }: { items: ReviewItem[]; first?: string }) {
  const keys = useMemo(() => items.map((i) => i.key), [items]);
  const { chosen, choose } = useChosenChange(keys, firstShown(items)?.key);
  const item = items.find((i) => i.key === chosen) ?? items[0]!;
  const one = items.length === 1;
  return (
    <ReaderSection id="changes" origin="experiment" aside={rewordedSentence(items) ?? undefined} lead={countMeaning(items)}>
      <div className="@container">
        <Panel className={one ? "overflow-hidden p-0" : "overflow-hidden p-0 @4xl:grid @4xl:grid-cols-[16.5rem_minmax(0,1fr)]"}>
          {!one && (
            <>
              <ChangePicker items={items} chosen={item.key} onChoose={choose} className="@4xl:hidden" />
              <ChangeList items={items} chosen={item.key} onChoose={choose} className="hidden border-r border-border @4xl:block" />
            </>
          )}
          <ReviewWindow key={item.key} item={item} first={first} />
        </Panel>
      </div>
      <DisclosureLine line="How to read this" className="mt-4">
        <p>
          A full circle: the run counts the challenge as settled, because the claim was made more careful or taken back, or because the challenge was a minor one. A half circle: a
          challenge still stands, most often because nobody looked at the new wording again. That does not make the challenge right. A broken circle: the record links no challenge to the
          change.
        </p>
        <p className="mt-2">The words are compared by a program. Where too little of the first text is left, both stand whole.</p>
      </DisclosureLine>
    </ReaderSection>
  );
}
