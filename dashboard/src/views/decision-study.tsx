/** "How it was reached": ways of deciding, side by side. A separate experiment, never a ranking. */
import { ChevronDown } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { useMedia } from "@/app/use-media";
import { BarSet } from "@/components/shared/charts";
import { DataTable } from "@/components/shared/data-table";
import { DisclosureLine, DisclosureSection } from "@/components/shared/disclosure";
import { Facts } from "@/components/shared/layout";
import { LongText, splitLead } from "@/components/shared/long-text";
import { LayerMark } from "@/components/shared/layer-mark";
import { RefList } from "@/components/shared/ref-link";
import { EmptyState } from "@/components/ui/empty-state";
import type { DecisionStudy, ReasonedText, StudyArm, StudyAssessment, Verdict } from "@/lib/bundle-types";
import { duration, integer, NONE, plural, ratio } from "@/lib/format";
import { METHOD, NO_LISTED_CONDITIONS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { conditionLabels, negativeText, scoresDiffer, scoresOf, statusQuoText, studyOptions, studyReference } from "@/lib/selectors";
import { choiceText, criterionName, listed, studySummary } from "./benchmark/model";
import { UndoMark } from "./decision/marks";

/** Reversal conditions that are open from the start. */
const SHOWN = 3;
const none = <span className="text-muted-foreground">none stated</span>;

function Reasons({ items }: { items: ReasonedText[] }) {
  if (!items.length) return none;
  return (
    <ul className="space-y-3">
      {items.map((item, i) => (
        <li key={i}>
          {item.text} {item.refs.length > 0 && <RefList refs={item.refs} />}
        </li>
      ))}
    </ul>
  );
}

/** The first few in their first sentence, the rest and the full wording on demand. */
function Reversals({ items }: { items: ReasonedText[] }) {
  if (!items.length) return none;
  const lines = items.slice(0, SHOWN).map((item) => splitLead(item.text));
  const whole = items.length <= SHOWN && lines.every(([, rest]) => rest === null);
  if (whole) return <Reasons items={items} />;
  return (
    <>
      <ul className="space-y-2.5">
        {lines.map(([line], i) => (
          <li key={i} className="grid grid-cols-[1rem_minmax(0,1fr)]">
            <span aria-hidden className="text-faint">
              –
            </span>
            {line}
          </li>
        ))}
      </ul>
      <details className="disclosure mt-3">
        <summary className="type-note w-fit text-primary">All {items.length} in full</summary>
        <div className="mt-3">
          <Reasons items={items} />
        </div>
      </details>
    </>
  );
}

/** One line of the comparison. With `brief` it is closed at first and shows only how much there is. */
interface Row {
  name: string;
  cell: (arm: StudyArm) => ReactNode;
  brief?: (arm: StudyArm) => string;
}

export function DecisionStudyTab() {
  const { bundle } = useBundle();
  const study = bundle.decision_study;
  if (!study) {
    return (
      <EmptyState
        title="Nobody has compared ways of deciding"
        description="Such a study gives the same findings to several methods and compares what they recommend."
        actions={
          <a className="link" href={href("reader")}>
            See what the run concluded in the Reader
          </a>
        }
        help={
          <p>
            It is a separate experiment, added with the option <code className="machine whitespace-nowrap">--decision-study</code> of scripts/export_bundle.py.
          </p>
        }
      />
    );
  }
  return (
    <ArmScope arm={bundle.bundle.primary_arm}>
      <Study study={study} />
    </ArmScope>
  );
}

function Study({ study }: { study: DecisionStudy }) {
  const { bundle } = useBundle();
  const summary = studySummary(study);
  return (
    <>
      <p className="measure text-muted-foreground">{plural(study.arms.length, "way")} of deciding, given the same frozen findings.</p>
      <DisclosureLine className="mt-1.5 mb-10" line="How to read this">
        A verdict is a conditional recommendation from a model, not a finding of the run. The columns keep a fixed order and are not ranked. A longer list of reasons is not a better one.
      </DisclosureLine>

      <div className="mb-12">
        <p className="label mb-2 text-muted-foreground">The question they were given</p>
        <LongText className="measure type-lead" text={study.question} rest="The rest of the question" />
        {study.preferences_stated.length ? (
          <DisclosureLine className="mt-3" line={`${plural(study.preferences_stated.length, "preference")} the person stated`}>
            <ul className="space-y-2">
              {study.preferences_stated.map((p, i) => (
                <li key={i}>
                  {p.text} {p.refs.length > 0 && <RefList refs={p.refs} />}
                </li>
              ))}
            </ul>
          </DisclosureLine>
        ) : (
          <p className="type-note mt-3 text-muted-foreground">No preferences were given to the study.</p>
        )}
      </div>

      <h2 className="type-section">What each one recommended</h2>
      <p className="measure mt-1 text-muted-foreground">{choiceText(summary)}</p>
      {bundle.analysis?.decision?.note && (
        // Open: it says by which rule the verdict on display was chosen, and how narrow that was.
        <details open className="disclosure mt-3">
          <summary className="type-note w-fit text-muted-foreground hover:text-foreground">How the verdict on display was chosen and the options were matched, in the author's words</summary>
          <div className="type-small measure mt-2 space-y-3 border-l border-border-strong pl-4 whitespace-pre-line text-muted-foreground">{bundle.analysis.decision.note}</div>
        </details>
      )}
      <div className="mt-5" />
      <Verdicts study={study} />
      <Differences study={study} />

      <Assessment study={study} />

      <section className="mt-16" aria-labelledby="study-limits">
        <h2 id="study-limits" className="type-section">
          Limits
        </h2>
        <p className="measure mt-2">
          This is one case with one verdict per method, so another run could come out differently. {study.assessment ? "Each score is one assessor's judgment, and methods that agree can share the same mistake." : "Methods that agree can share the same mistake."}
        </p>
      </section>
      <div className="mt-8 border-b border-border">
        {study.assessment?.notes && (
          <DisclosureSection title="The study's own notes" hint="its rule, its scores and its limits, word for word" origin="decision_recommendation">
            <p className="measure type-small whitespace-pre-line">{study.assessment.notes}</p>
          </DisclosureSection>
        )}
        <Effort study={study} />
        <DisclosureSection title="The frozen input" hint="what every method was given" origin="decision_recommendation">
          <Facts
            items={[
              ["Input", <span className="measure block">{study.input.description}</span>],
              ["SHA-256", <span className="machine break-all text-muted-foreground">{study.input.sha256}</span>],
            ]}
          />
        </DisclosureSection>
      </div>
    </>
  );
}

const MethodName = ({ arm }: { arm: StudyArm }) => {
  const name = METHOD[arm.method];
  return (
    <>
      <span className="block text-[16px] leading-snug font-semibold tracking-[-0.012em] text-strong">{name.charAt(0).toUpperCase() + name.slice(1)}</span>
      <span className="type-note mt-1 block font-normal text-muted-foreground">
        <span className="machine">{arm.id}</span>, {plural(arm.calls, "model call")}
      </span>
    </>
  );
};

function Verdicts({ study }: { study: DecisionStudy }) {
  const { bundle } = useBundle();
  const options = studyOptions(study, bundle.analysis?.decision ?? null);
  const conditions = conditionLabels(bundle);
  const wide = useMedia("(min-width: 760px)");
  const given = (render: (verdict: Verdict) => ReactNode) =>
    function Cell(arm: StudyArm) {
      return arm.verdict ? render(arm.verdict) : <span className="text-muted-foreground">no verdict</span>;
    };
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (name: string) => setOpen((now) => (now.has(name) ? new Set([...now].filter((x) => x !== name)) : new Set([...now, name])));
  const howMany = (count: (verdict: Verdict) => number) => (arm: StudyArm) => (arm.verdict ? integer(count(arm.verdict)) : NONE);

  const rows: Row[] = [
    {
      name: "Recommends",
      cell: given((v) => (
        <p className="text-[16px] leading-snug font-medium text-strong">
          {options.get(v.chosen_option)?.label ?? v.chosen_option} <span className="machine font-normal text-faint">{v.chosen_option}</span>
        </p>
      )),
    },
    { name: "In its words", cell: given((v) => <LongText text={v.statement} rest="The rest of the statement" />) },
    {
      name: "Holds only if",
      cell: given((v) =>
        v.conditional_on.length ? (
          <ul className="space-y-2">
            {v.conditional_on.map((id) => (
              <li key={id}>
                <span className="machine text-faint">{id}</span> {conditions.get(id)}
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-muted-foreground">{NO_LISTED_CONDITIONS}</span>
        ),
      ),
    },
    { name: "Would reverse if", cell: given((v) => <Reversals items={v.would_reverse_if} />) },
    { name: "Status quo", cell: given((v) => statusQuoText(options.get(v.chosen_option))) },
    { name: "Because", cell: given((v) => <Reasons items={v.because} />), brief: howMany((v) => v.because.length) },
    {
      name: "Next actions",
      brief: howMany((v) => v.next_actions.length),
      cell: given((v) =>
        v.next_actions.length ? (
          <ol className="list-decimal space-y-2.5 pl-4 marker:text-faint">
            {v.next_actions.map((action, i) => (
              <li key={i}>
                {action.text}
                <span className="type-note mt-0.5 flex flex-wrap gap-x-3 text-muted-foreground">
                  <span>When: {action.by_when ?? "no date given"}</span> <UndoMark reversible={action.reversible} />
                </span>
              </li>
            ))}
          </ol>
        ) : (
          none
        ),
      ),
    },
    {
      name: "Objections raised",
      brief: ({ objections_raised: all }) => {
        const relevant = all.filter((o) => o.decision_relevant).length;
        return all.length ? `${integer(all.length)}, of which ${integer(relevant)} ${relevant === 1 ? "bears" : "bear"} on the decision` : "0";
      },
      cell: (arm) =>
        arm.objections_raised.length ? (
          <ul className="space-y-3">
            {arm.objections_raised.map((o, i) => (
              <li key={i}>
                <span className="type-note block font-medium text-foreground">{o.decision_relevant === null ? "Relevance not judged" : o.decision_relevant ? "Bears on the decision" : "Does not bear on the decision"}</span>
                {o.text} {o.refs.length > 0 && <RefList refs={o.refs} />}
              </li>
            ))}
          </ul>
        ) : (
          none
        ),
    },
    { name: "Its own note on how sure it is", brief: (arm) => (arm.verdict?.confidence_note ? "in its own words" : NONE), cell: given((v) => v.confidence_note || none) },
    { name: "Models and set-up", brief: (arm) => plural(arm.models.length, "model"), cell: (arm) => <><p>{arm.label}</p><p className="machine mt-1 break-words text-muted-foreground">{arm.models.join(", ") || "not named"}</p></> },
  ];

  if (!wide) {
    return (
      <div className="grid gap-5 px-[5px]">
        {study.arms.map((arm) => (
          <article key={arm.id} data-origin="decision_recommendation" className="object">
            <h3>
              <MethodName arm={arm} />
            </h3>
            {rows.map(({ name, cell, brief }) =>
              brief ? (
                <details key={name} className="disclosure type-small mt-3 border-t border-border pt-3">
                  <summary>
                    <h4 className="font-medium">{name}</h4> <span className="ml-auto text-right text-muted-foreground">{brief(arm)}</span>
                  </summary>
                  <div className="mt-2">{cell(arm)}</div>
                </details>
              ) : (
                <div key={name} className="type-small mt-4">
                  <h4 className="label mb-1 text-muted-foreground">{name}</h4>
                  <div>{cell(arm)}</div>
                </div>
              ),
            )}
          </article>
        ))}
      </div>
    );
  }
  /** Stays in sight while the rows scroll. Joined borders do not stick, so the line below is a shadow. */
  const head = "sticky top-0 @5xl:top-(--bar-height) z-10 bg-panel p-5 text-left align-top shadow-[inset_0_-1px_var(--border-strong)] first:rounded-tl-panel last:rounded-tr-panel";
  return (
    <div data-origin="decision_recommendation" className="panel p-0!">
      <div role="region" aria-label="Verdicts side by side" tabIndex={0} className="max-h-[80dvh] overflow-auto rounded-panel @5xl:max-h-none @5xl:overflow-visible">
        <table className="type-small w-full table-fixed border-separate border-spacing-0" style={{ minWidth: `${9 + study.arms.length * 17}rem` }}>
          <thead>
            <tr>
              <th scope="col" className={cn(head, "w-40")}>
                <span className="sr-only">Part</span>
              </th>
              {study.arms.map((arm) => (
                <th key={arm.id} scope="col" className={head}>
                  <MethodName arm={arm} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ name, cell, brief }) => {
              const closed = brief && !open.has(name);
              return (
                <tr key={name} className="*:border-border not-last:*:border-b">
                  <th scope="row" className="p-5 pr-2 text-left align-top font-medium text-muted-foreground">
                    {brief ? (
                      <button type="button" aria-expanded={!closed} onClick={() => toggle(name)} className="flex items-start gap-1.5 text-left text-foreground hover:text-strong">
                        <ChevronDown aria-hidden className={cn("mt-1 size-3.5 flex-none text-faint transition-transform duration-(--dur-expand)", closed && "-rotate-90")} />
                        {name}
                      </button>
                    ) : (
                      name
                    )}
                  </th>
                  {study.arms.map((arm) => (
                    <td key={arm.id} className="p-5 align-top">
                      {closed ? <span className="text-muted-foreground tabular-nums">{brief(arm)}</span> : cell(arm)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** What the verdicts cite and list, compared by reference. Nothing is read out of the wording. */
function Differences({ study }: { study: DecisionStudy }) {
  const { bundle } = useBundle();
  const { conditions, cited, lists } = studySummary(study);
  if (conditions.length < 2) return null;
  const labels = conditionLabels(bundle);
  const listing = conditions.filter((c) => c.ids.length);
  const silent = conditions.filter((c) => !c.ids.length).map((c) => c.arm);
  return (
    <div className="mt-6 border-b border-border">
      <DisclosureSection title="Where they differ" hint="conditions, references and lengths" origin="decision_recommendation">
        <div className="grid gap-x-12 gap-y-7 @4xl:grid-cols-2">
          <div>
            <h3 className="mb-2 text-[16px] font-medium">Conditions</h3>
            <ul className="type-small space-y-2">
              {listing.map(({ arm, ids }) => (
                <li key={arm}>
                  <span className="machine text-muted-foreground">{arm}</span> lists {ids.length}: <span className="machine">{ids.join(", ")}</span>
                </li>
              ))}
              {silent.length > 0 && (
                <li>
                  {listed(silent)} {silent.length === 1 ? "lists" : "list"} none separately; see the statement.
                </li>
              )}
            </ul>
            {listing.length > 0 && (
              <DisclosureLine className="mt-2" line="The conditions in words">
                <ul className="space-y-1.5">
                  {[...new Set(listing.flatMap((c) => c.ids))].map((id) => (
                    <li key={id}>
                      <span className="machine text-muted-foreground">{id}</span> {labels.get(id) ?? "The bundle has no wording for it."}
                    </li>
                  ))}
                </ul>
              </DisclosureLine>
            )}
          </div>
          {cited && (
            <div>
              <h3 className="mb-2 text-[16px] font-medium">What their reasons cite</h3>
              <dl className="type-small grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2.5">
                {[{ name: "in every verdict", refs: cited.byAll }, ...cited.onlyBy.map(({ arm, refs }) => ({ name: `only in ${arm}`, refs }))].map(({ name, refs }) => (
                  <Fragment key={name}>
                    <dt className="text-muted-foreground">{name}</dt>
                    <dd>
                      <RefList refs={refs} />
                    </dd>
                  </Fragment>
                ))}
              </dl>
            </div>
          )}
        </div>
        <div className="mt-7">
          <DataTable
            label="What each method wrote down"
            rows={lists}
            rowKey={(l) => l.arm}
            columns={[
              { id: "arm", header: "Method", cell: (l) => <span className="machine">{l.arm}</span> },
              { id: "reasons", header: "Reasons", numeric: true, cell: (l) => integer(l.reasons) },
              { id: "reversals", header: "Reversal triggers", numeric: true, cell: (l) => integer(l.reversals) },
              { id: "actions", header: "Next actions", numeric: true, cell: (l) => integer(l.actions) },
              { id: "objections", header: "Objections raised", numeric: true, cell: (l) => integer(l.objections) },
              { id: "relevant", header: "Bearing on the decision", numeric: true, cell: (l) => `${integer(l.relevant)}${l.unjudged ? ` (${integer(l.unjudged)} not judged)` : ""}` },
            ]}
          />
          <p className="type-note mt-2 text-muted-foreground">A longer list is not a better one.</p>
        </div>
      </DisclosureSection>
    </div>
  );
}

function Assessment({ study: { assessment, arms } }: { study: DecisionStudy }) {
  return (
    <section className="mt-16" aria-labelledby="study-scores">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="study-scores" className="type-section">
          How the verdicts were assessed
        </h2>
        <LayerMark origin="decision_recommendation" />
      </div>
      {assessment ? (
        <>
          {assessment.negative_result !== null && (
            <div className="panel mb-3">
              <p className="label mb-1.5 text-muted-foreground">{assessment.negative_result ? "A negative result" : "The study's own rule"}</p>
              <p className="measure text-[17px] leading-relaxed font-medium tracking-[-0.012em] text-strong">{negativeText(assessment.negative_result)}</p>
            </div>
          )}
          {assessment.rubric.length > 0 && <Scores assessment={assessment} arms={arms} />}
        </>
      ) : (
        <p className="text-muted-foreground">Nobody has assessed this study yet.</p>
      )}
    </section>
  );
}

/** Every score of every assessor, side by side. What they wrote about it opens with the row. */
function Scores({ assessment, arms }: { assessment: StudyAssessment; arms: StudyArm[] }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) => setOpen((now) => (now.has(id) ? new Set([...now].filter((x) => x !== id)) : new Set([...now, id])));
  const several = assessment.rubric.some(({ criterion }) => arms.some((arm) => scoresOf(assessment, arm.id, criterion).length > 1));
  const wide = useMedia("(min-width: 640px)");
  const noted = Boolean(useBundle().bundle.analysis?.decision?.note);
  /** The author's words for the assessors. What they claim about blinding, the notes of the study qualify. */
  const by = assessment.by === "human" ? "a person" : `“${assessment.by}”, in the words of the study`;
  const blind = /\bblind/i.test(assessment.by) && /\bblind/i.test(assessment.notes ?? "");
  return (
    <div className="panel overflow-hidden p-0!">
      <p className="type-note border-b border-border px-5 py-3.5 text-muted-foreground">
        Scored by {by}.{blind && " How far the blinding held is in the study's own notes, below."}
        {several && " Where a method has several numbers, each is one assessor's, always in the same order."} This table does not add the scores up.
        {noted && " Whether the author did, to choose which verdict to show, is in the author's note above."}
      </p>
      <div role="region" aria-label="Scores per criterion" tabIndex={0} className="overflow-x-auto outline-offset-[-2px]">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-border">
              {wide && (
                <th scope="col" className="label px-5 py-3 text-left text-faint">
                  Criterion
                </th>
              )}
              {assessment.scores &&
                arms.map((arm) => (
                  <th key={arm.id} scope="col" title={METHOD[arm.method]} className="px-3 py-3 text-left align-bottom font-normal max-sm:w-1/3 max-sm:first:pl-5 last:pr-5 @3xl:w-52">
                    <span className="machine text-foreground">{arm.id}</span> <span className="type-note text-faint max-sm:hidden">{METHOD[arm.method]}</span>
                  </th>
                ))}
            </tr>
          </thead>
          {assessment.rubric.map(({ criterion, definition }) => {
            const cells = assessment.scores ? arms.map((arm) => ({ arm, scores: scoresOf(assessment, arm.id, criterion) })) : [];
            const noted = cells.some(({ scores }) => scores.some((s) => s.note));
            const shown = open.has(criterion);
            const name = (
              <th scope={wide ? "row" : "rowgroup"} colSpan={wide ? undefined : arms.length} className="px-5 pt-3.5 text-left align-top font-normal sm:pb-3.5">
                <span className="block text-[14px] font-medium text-foreground">{criterionName(criterion)}</span>
                <span className="type-note mt-0.5 block max-w-[46ch] text-muted-foreground first-letter:uppercase">{definition}</span>
                {noted && (
                  <button type="button" aria-expanded={shown} onClick={() => toggle(criterion)} className="type-note mt-1.5 text-left text-primary hover:underline pointer-coarse:py-1.5">
                    {shown ? "Close the notes" : "Read the notes"}
                    <span className="sr-only"> on {criterionName(criterion)}</span>
                  </button>
                )}
              </th>
            );
            const numbers = cells.map(({ arm, scores }) => (
              <td key={arm.id} className="px-3 py-3.5 align-top max-sm:pt-2 max-sm:first:pl-5 last:pr-5">
                {scores.length ? (
                  <>
                    <span className="flex gap-1.5">
                      {scores.map((score, i) => (
                        <span key={i} data-score className="machine grid h-7 min-w-7 place-items-center rounded-[6px] border border-border bg-raise px-1.5 text-[14px] text-strong">
                          {score.score}
                        </span>
                      ))}
                    </span>
                    {scoresDiffer(scores) && <span className="type-note mt-1.5 block text-muted-foreground">The assessors differ</span>}
                  </>
                ) : (
                  NONE
                )}
              </td>
            ));
            return (
              <tbody key={criterion} className="border-b border-border last:border-b-0">
                {wide ? (
                  <tr>
                    {name}
                    {numbers}
                  </tr>
                ) : (
                  <>
                    <tr>{name}</tr>
                    <tr>{numbers}</tr>
                  </>
                )}
                {shown && (
                  <tr>
                    <td colSpan={arms.length + 1} className="px-5 pb-5">
                      <div className="grid gap-x-8 gap-y-5 border-t border-border pt-4 @3xl:auto-cols-fr @3xl:grid-flow-col">
                        {cells.map(({ arm, scores }) => (
                          <div key={arm.id}>
                            <p className="machine mb-2 text-muted-foreground">{arm.id}</p>
                            <ul className="type-small space-y-3">
                              {scores.map((score, i) => (
                                <li key={i} className="grid grid-cols-[1.25rem_minmax(0,1fr)]">
                                  <span className="machine text-strong">{score.score}</span>
                                  <span className="text-muted-foreground">{score.note || "no note"}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}
        </table>
      </div>
    </div>
  );
}

function Effort({ study: { arms } }: { study: DecisionStudy }) {
  const reference = studyReference(arms);
  const missing = arms.some((arm) => arm.wall_seconds === null || arm.input_tokens === null || arm.output_tokens === null);
  const measured = arms.some((arm) => arm.wall_seconds !== null || arm.input_tokens !== null || arm.output_tokens !== null);
  return (
    <DisclosureSection title="What each one took" hint={measured ? "calls, time and tokens" : "calls only; time and tokens were not recorded"} origin="decision_recommendation">
      <BarSet label="Model calls of each way of deciding" className="max-w-3xl" nameWidth="19rem" bars={arms.map((arm) => ({ id: arm.id, name: <><span className="machine text-faint">{arm.id}</span> {METHOD[arm.method]}</>, value: arm.calls, text: plural(arm.calls, "call") }))} />
      {measured && (
        <div className="mt-7">
          <DataTable
            label="Effort of each way of deciding"
            rows={arms}
            rowKey={(arm) => arm.id}
            columns={[
              { id: "arm", header: "Method", cell: (arm) => <span className="machine">{arm.id}</span> },
              { id: "time", header: "Time", numeric: true, cell: (arm) => duration(arm.wall_seconds) },
              { id: "in", header: "Tokens read", numeric: true, cell: (arm) => integer(arm.input_tokens) },
              { id: "out", header: "Tokens written", numeric: true, cell: (arm) => integer(arm.output_tokens) },
              ...(reference
                ? [
                    { id: "rtime", header: "Time to S1", numeric: true, cell: (arm: StudyArm) => ratio(arm.wall_seconds, reference.wall_seconds) },
                    { id: "rin", header: "Read to S1", numeric: true, cell: (arm: StudyArm) => ratio(arm.input_tokens, reference.input_tokens) },
                    { id: "rout", header: "Written to S1", numeric: true, cell: (arm: StudyArm) => ratio(arm.output_tokens, reference.output_tokens) },
                  ]
                : []),
              { id: "transcript", header: "Transcript", cell: (arm) => arm.transcript_ref ?? NONE, className: "pl-3" },
            ]}
          />
        </div>
      )}
      <p className="type-note mt-4 text-muted-foreground">More effort is not a better verdict.{missing && " A number that is missing was not recorded; it is not zero."}</p>
    </DisclosureSection>
  );
}
