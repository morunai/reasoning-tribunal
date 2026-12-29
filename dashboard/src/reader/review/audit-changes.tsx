/** What else the audit changed in the summary. The new answer is in the window above; findings and steps are named here. */
import { Cite } from "@/components/shared/citation";
import { splitLead } from "@/components/shared/long-text";
import { langOf, plural } from "@/lib/format";
import { afterAudit } from "@/lib/narrative";
import type { TribunalRun } from "@/lib/bundle-types";

export function AuditChanges({ run }: { run: TribunalRun }) {
  const audit = afterAudit(run);
  if (!audit) return null;
  const findings = (items: typeof audit.reworded) => items.map((f) => ({ ref: f.id, text: f.text }));
  const groups = [
    { title: "Reworded", items: findings(audit.reworded) },
    { title: "Newly marked as contested, in the same words", items: findings(audit.contested) },
    { title: "The dissent was rewritten", items: findings(audit.dissent) },
    { title: `Suggested ${audit.steps.length === 1 ? "step" : "steps"} with a new wording`, items: audit.steps },
  ].filter(({ items }) => items.length);
  if (!groups.length) return null;
  const count = groups.reduce((sum, { items }) => sum + items.length, 0);
  return (
    <section className="mt-9" aria-labelledby="after-audit">
      <h3 id="after-audit" className="type-section">
        What else the audit changed
      </h3>
      <p className="type-small mt-1 mb-4 text-muted-foreground">{plural(count, "part")} of the summary, besides the final answer. The record does not say which earlier wording each new one replaced.</p>
      <dl className="border-t border-border">
        {groups.map(({ title, items }) => (
          <div key={title} className="grid gap-x-10 gap-y-1.5 border-b border-border py-4 min-[700px]:grid-cols-[14rem_minmax(0,1fr)]">
            <dt className="type-small text-muted-foreground">{title}</dt>
            <dd className="type-small space-y-2">
              {items.map(({ ref, text }) => (
                <p key={ref} lang={langOf(text)}>
                  {splitLead(text)[0]}
                  <Cite refs={[ref]} />
                </p>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
