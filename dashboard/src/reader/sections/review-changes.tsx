/** What review changed: every recorded change, one open at a time in a window that reads like a pull request. */
import { useMemo } from "react";
import { DisclosureLine } from "@/components/shared/disclosure";
import { Panel } from "@/components/ui/panel";
import type { TribunalRun } from "@/lib/bundle-types";
import type { SectionProps } from "../parts";
import { AuditChanges } from "../review/audit-changes";
import { useReader } from "../reader-context";
import { useChosenChange } from "../review/address";
import { ChangeList, ChangePicker } from "../review/change-list";
import { firstShown, reviewItems, rewordedSentence, type ReviewItem } from "../review/model";
import { ReviewWindow } from "../review/review-window";
import { ReaderSection } from "../section";

export function ReviewChanges(_: SectionProps) {
  const { run, digest, arm } = useReader();
  const items = useMemo(() => (run ? reviewItems(run, digest, arm?.id ?? null) : []), [run, digest, arm]);
  return items.length ? <Changes items={items} run={run!} /> : null;
}

function Changes({ items, run }: { items: ReviewItem[]; run: TribunalRun }) {
  const keys = useMemo(() => items.map((i) => i.key), [items]);
  const { chosen, choose } = useChosenChange(keys, firstShown(items)?.key);
  const item = items.find((i) => i.key === chosen) ?? items[0]!;
  const one = items.length === 1;
  return (
    <ReaderSection id="changes" origin="experiment" meta={rewordedSentence(items, run)}>
      <div className="lit-head @container">
        <Panel className={one ? "overflow-hidden p-0" : "overflow-hidden p-0 @4xl:grid @4xl:grid-cols-[16.5rem_minmax(0,1fr)]"}>
          {!one && (
            <>
              <ChangePicker items={items} chosen={item.key} onChoose={choose} className="@4xl:hidden" />
              <ChangeList items={items} chosen={item.key} onChoose={choose} className="hidden border-r border-border @4xl:block" />
            </>
          )}
          <ReviewWindow key={item.key} item={item} first={run.participants[0]?.id} />
        </Panel>
      </div>
      <AuditChanges run={run} />
      <DisclosureLine line="How to read this" className="mt-4">
        <p>
          A full circle: nothing stands against the change any more. For a challenge that is what the run's own rule says, because the claim was made more careful or taken back, or because the challenge was a
          minor one; nobody checked the new wording. A half circle: something still stands. That does not make it right. A broken circle: the record links no challenge to the change.
        </p>
        <p className="mt-2">The words are compared by a program. Where too little of the first text is left, nothing is marked.</p>
        <p className="mt-2">A rewrite is not proof that the first wording was wrong.</p>
      </DisclosureLine>
    </ReaderSection>
  );
}
