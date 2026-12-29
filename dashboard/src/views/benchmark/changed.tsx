/** What each procedure left on record, and what the extra effort did not bring. Counts of the bundle and nothing else. */
import type { ReactNode } from "react";
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { BarSet, UnitStrip, type UnitFill, type UnitGroup } from "@/components/shared/charts";
import { LayerMark, LayerObject } from "@/components/shared/layer-mark";
import { firstParagraph } from "@/components/shared/long-text";
import type { Arm, ChallengeOutcome, DecisionStudy, TribunalRun } from "@/lib/bundle-types";
import { integer, plural } from "@/lib/format";
import { METHOD, OUTCOME } from "@/lib/labels";
import { negativeText, studyOptions } from "@/lib/selectors";
import { cn } from "@/lib/utils";
import { wayNames } from "@/lib/ways";
import { aheadOf, changedBy, choiceText, countWord, criterionName, groupArms, listed, studySummary, type Ahead, type Changed } from "./model";

type RunArm = Arm & { tribunal: TribunalRun };

/** A line of the record: the number first, because the numbers are what is compared. */
function Count({ value, name, note, swatch }: { value: number; name: string; note?: ReactNode; swatch?: UnitFill }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4">
      <dt className={cn("flex min-w-0 items-baseline gap-2.5", swatch ? "type-note text-muted-foreground" : "text-[14px] font-medium")}>
        {swatch && (
          <span aria-hidden className="flex size-2.5 flex-none self-center">
            <span className="unit" data-fill={swatch} />
          </span>
        )}
        {name}
      </dt>
      <dd className={cn("num", swatch ? "text-[13px]" : "text-[16px] text-strong")}>{integer(value)}</dd>
      {note && <dd className="type-note col-span-2 text-muted-foreground">{note}</dd>}
    </div>
  );
}

const FILL: Record<ChallengeOutcome, UnitFill> = {
  answered_by_revision: "solid",
  answered_by_withdrawal: "soft",
  challenge_withdrawn: "soft",
  defended: "dashed",
  qualified: "dashed",
  reinstated: "dashed",
  unanswered: "dashed",
  not_put_to_a_participant: "open",
};

/** One unit per challenge. Rewrites that the run's rule did not close are half filled. Nobody checked the wording of the others either. */
function unitsOf({ outcomes, revisedStanding }: Changed): UnitGroup[] {
  return outcomes.flatMap(({ outcome, count }): UnitGroup[] =>
    outcome === "answered_by_revision"
      ? [
          { name: "closed by the run's rule", count: count - revisedStanding, fill: "solid" },
          { name: "reworded, still standing", count: revisedStanding, fill: "half" },
        ]
      : [{ name: OUTCOME[outcome].label.toLowerCase(), count, fill: FILL[outcome] }],
  );
}

function RunRecord({ arm, names, most }: { arm: RunArm; names: ReadonlyMap<string, string>; /** Challenges of the run with the most, so that equal lengths are equal counts. */ most: number }) {
  const c = changedBy(arm.tribunal);
  const replies = arm.tribunal.rounds > 0;
  return (
    <LayerObject origin="experiment" label={false} aria-label={`What run ${arm.id} recorded`} className="flex flex-col">
      <h3 className="text-[17px] font-semibold tracking-[-0.02em]">
        {names.get(arm.id)} <span className="machine ml-1 font-normal text-faint">{arm.id}</span>
      </h3>
      <p className="type-note mt-0.5 text-muted-foreground">{arm.label}</p>
      <dl className="mt-5 grid gap-4">
        <Count name="Findings" value={c.findings} note={c.contested ? `${integer(c.contested)} marked as contested` : "none marked as contested"} />
        <div className="grid gap-2 border-t border-border pt-4">
          <Count
            name="Challenges raised"
            value={c.challenges}
            note={[replies ? "" : "This run had no round in which anybody could reply.", c.unrepeated ? `${integer(c.unrepeated)} more were lost to a formal correction, and nobody answered them.` : ""].filter(Boolean).join(" ") || undefined}
          />
          {c.challenges > 0 && (
            <div role="presentation" aria-hidden className="mt-1 mb-1.5" style={{ width: `${(c.challenges / most) * 100}%` }}>
              <UnitStrip groups={unitsOf(c)} height={22} legend={false} />
            </div>
          )}
          {c.outcomes.map(({ outcome, count }) => (
            <Count key={outcome} swatch={FILL[outcome]} name={OUTCOME[outcome].label} value={count} note={outcome === "answered_by_revision" && c.revisedStanding ? <span className="flex items-baseline gap-2.5"><span aria-hidden className="flex size-2.5 flex-none self-center"><span className="unit" data-fill="half" /></span><span>{integer(count - c.revisedStanding)} closed by the run's rule, {integer(c.revisedStanding)} still {c.revisedStanding === 1 ? "stands" : "stand"}. Nobody checked the new wording of either.</span></span> : undefined} />
          ))}
        </div>
        <div className="grid gap-3 border-t border-border pt-4">
          <Count name="Rewritten after a challenge" value={c.rewritten} note={c.answers ? `${plural(c.statements, "statement")} and ${plural(c.answers, "participant's answer", "participants' answers")} changed in all` : undefined} />
          <Count name="Taken back" value={c.withdrawn} />
        </div>
        <div className="border-t border-border pt-4">
          <Count
            name="Auditor objections left standing"
            value={c.objectionsStanding}
            note={`of ${integer(c.objections)} raised${c.remarks ? `; ${integer(c.remarks)} ${c.remarks === 1 ? "is a remark" : "are remarks"} that needed no answer` : ""}`}
          />
        </div>
      </dl>
    </LayerObject>
  );
}

export function Recorded() {
  const { arms } = useBundle().bundle;
  const { single, tribunal, empty } = groupArms(arms);
  const names = wayNames(arms);
  const most = Math.max(1, ...tribunal.map((arm) => arm.tribunal.challenges.length));
  return (
    <section className="mt-16" aria-labelledby="recorded">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="recorded" className="type-section">
          What each procedure recorded
        </h2>
        <LayerMark origin="experiment" />
      </div>
      <p className="measure mb-5 text-muted-foreground">
        {tribunal.length ? <span className="text-foreground">More findings, challenges or rewrites do not mean better quality.</span> : "No tribunal run has a result, so nothing was recorded that could be counted."}{" "}
        {single.length > 0 && `The ${single.length === 1 ? "way" : `${countWord(single.length)} ways`} with a single model ${single.length === 1 ? "leaves" : "leave"} an answer and no separate findings, so there is nothing to count there.`}
      </p>
      {tribunal.length > 0 && (
        <div className="grid gap-3 @3xl:grid-cols-2">
          {tribunal.map((arm) => (
            <RunRecord key={arm.id} arm={arm} names={names} most={most} />
          ))}
        </div>
      )}
      {empty.length > 0 && <p className="type-note mt-3 text-muted-foreground">Without a result: {listed(empty.map((a) => names.get(a.id)!))}. “Every number” below says why.</p>}
      {tribunal.length > 0 && (
        <p className="type-note mt-3">
          <a className="link" href={href("research/benchmark", { tab: "record" })}>
            What each number counts
          </a>
        </p>
      )}
    </section>
  );
}

const ORDINAL = ["First assessor", "Second assessor", "Third assessor", "Fourth assessor"];
export const assessorName = (i: number) => ORDINAL[i] ?? `Assessor ${i + 1}`;

/** Assessor by assessor, never one count for both. */
function AheadTable({ ahead: { arm, others, rows, counts } }: { ahead: Ahead }) {
  const count = (above: number) => `${above} of ${rows.length}`;
  return (
    <div role="region" aria-label={`Where ${arm} scored above ${listed(others)}`} tabIndex={0} className="overflow-x-auto">
      <table className="w-full border-collapse text-[13px]">
        <caption className="mb-3 text-left font-medium">
          Did {arm} score above {others.length === 2 ? `both ${listed(others)}` : listed(others)}?
        </caption>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="sr-only">
              Criterion
            </th>
            {counts.map((_, i) => (
              <th key={i} scope="col" className="label py-2 pl-4 text-left text-faint">
                {assessorName(i)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ criterion, above }) => (
            <tr key={criterion} className="border-b border-border">
              <th scope="row" className="py-2 text-left font-normal text-muted-foreground">
                {criterionName(criterion)}
              </th>
              {above.map((yes, i) => (
                <td key={i} className={cn("py-2 pl-4", yes ? "font-medium text-strong" : "text-faint")}>
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="flex h-2.5 w-4 flex-none">
                      <span className="unit" data-fill={yes ? "solid" : "open"} />
                    </span>
                    {yes ? "yes" : "no"}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="pt-2.5 text-left font-medium">
              Criteria with a yes
            </th>
            {counts.map((n, i) => (
              <td key={i} className="machine pt-2.5 pl-4 text-strong">
                {count(n)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function StudyResult({ study }: { study: DecisionStudy }) {
  const { bundle } = useBundle();
  const summary = studySummary(study);
  const options = studyOptions(study, bundle.analysis?.decision ?? null);
  const ahead = aheadOf(study);
  const { assessment } = study;
  const [lead, rest] = choiceText(summary).split(/(?<=\.)\s/, 2);
  const rule = assessment?.notes ? (firstParagraph(assessment.notes)?.[0] ?? assessment.notes) : null;
  return (
    <LayerObject origin="decision_recommendation" label={false} aria-label="What the decision study chose" className="p-0!">
      <div className="p-(--space-panel) @4xl:p-8">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p className="label text-muted-foreground">Decision study: {plural(study.arms.length, "way")} of deciding, the same findings</p>
          <LayerMark origin="decision_recommendation" />
        </div>
        <p className="type-verdict max-w-[26ch]">{lead}</p>
        {rest && <p className="mt-2 text-muted-foreground">{rest}</p>}
        <ul className="measure mt-4 space-y-1">
          {summary.choices.map(({ option, arms }) => (
            <li key={option}>
              {summary.choices.length > 1 && <span className="machine text-muted-foreground">{arms.join(", ")} </span>}
              {options.get(option)?.label ?? option}
            </li>
          ))}
        </ul>
      </div>
      <div className="grid border-t border-border @4xl:grid-cols-2">
        <div className="p-(--space-panel) @4xl:p-8">
          <h3 className="mb-4 text-[14px] font-medium">Model calls each one used</h3>
          <BarSet label="Model calls of each way of deciding" nameWidth="13rem" bars={study.arms.map((arm) => ({ id: arm.id, name: <><span className="machine text-faint">{arm.id}</span> {METHOD[arm.method]}</>, value: arm.calls, text: integer(arm.calls) }))} />
          {assessment?.negative_result != null && (
            <div className="mt-7 border-t border-border pt-5">
              <p className="measure font-medium">{negativeText(assessment.negative_result)}</p>
              {rule && (
                <details className="disclosure mt-3">
                  <summary className="type-note w-fit text-primary">The rule, in the study's words</summary>
                  <p className="type-note measure mt-2 whitespace-pre-line text-muted-foreground">{rule}</p>
                </details>
              )}
            </div>
          )}
          <p className="mt-5">
            <a className="link type-small" href={href("research/decision-study", { tab: "study" })}>
              The verdicts side by side
            </a>
          </p>
        </div>
        {ahead && (
          <div className="border-t border-border p-(--space-panel) @4xl:border-t-0 @4xl:border-l @4xl:p-8">
            <AheadTable ahead={ahead} />
          </div>
        )}
      </div>
    </LayerObject>
  );
}

/** What the run with the most review left unsettled, as three numbers at most. */
function LeftOpen({ arm }: { arm: RunArm }) {
  const c = changedBy(arm.tribunal);
  const unasked = c.outcomes.find((o) => o.outcome === "not_put_to_a_participant")?.count ?? 0;
  const items = [
    { value: c.standing, of: c.challenges, text: "challenges still stand at the end. That does not make them right." },
    { value: unasked, of: c.challenges, text: "challenges were put to nobody, because they are aimed at a premise or at the question." },
    { value: c.revisedStanding, of: c.challenges, text: "challenges led to a new wording and still stand, because nobody checked whether it meets the point." },
  ].filter((item) => item.value > 0);
  if (!items.length) return null;
  return (
    <LayerObject origin="experiment" label={false} as="section" aria-label={`What run ${arm.id} left open`} className="p-0!">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-(--space-panel) pt-5 pb-1 @4xl:px-8">
        <p className="label text-muted-foreground">
          Left open by the run {arm.tribunal.rounds > 0 ? "with review" : "without review"} <span className="machine text-faint">{arm.id}</span>
        </p>
        <LayerMark origin="experiment" />
      </div>
      <ul className="grid @3xl:auto-cols-fr @3xl:grid-flow-col">
        {items.map(({ value, of, text }) => (
          <li key={text} className="px-(--space-panel) py-5 not-first:border-t not-first:border-border @3xl:not-first:border-t-0 @3xl:not-first:border-l @4xl:px-8">
            <p className="text-[20px] leading-tight font-semibold tracking-[-0.035em] text-strong">
              {integer(value)} <span className="text-[14px] font-normal tracking-normal text-faint">of {integer(of)}</span>
            </p>
            <p className="type-small mt-1.5 max-w-[36ch] text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>
    </LayerObject>
  );
}

/** Negative results, at the size of the others. */
export function DidNotHelp() {
  const { bundle } = useBundle();
  const { decision_study: study, arms } = bundle;
  const run = groupArms(arms).tribunal.find((arm) => arm.id === bundle.bundle.primary_arm);
  if (!study && !run) return null;
  const negative = study?.assessment?.negative_result === true;
  return (
    <section className="mt-20" aria-labelledby="not-helped">
      <h2 id="not-helped" className="type-display">
        {negative ? "What did not help." : "What stayed open."} <span className="dimmed">{negative ? "By the study's own rule." : "More effort did not settle everything."}</span>
      </h2>
      {/* Room for the double edge of a recommendation. */}
      <div className="mt-7 grid gap-5">
        {study && <StudyResult study={study} />}
        {run && <LeftOpen arm={run} />}
      </div>
    </section>
  );
}
