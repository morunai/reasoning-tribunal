/** The "Decision Study" tab: ways of deciding, side by side. A separate experiment, never a ranking. */
import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { useMedia } from "@/app/use-media";
import { DataTable } from "@/components/shared/data-table";
import { LongText } from "@/components/shared/long-text";
import { Facts, Section } from "@/components/shared/layout";
import { OriginBlock } from "@/components/shared/origin";
import { RefList } from "@/components/shared/ref-link";
import { Empty } from "@/components/ui/knowns/empty";
import type { DecisionStudy, ReasonedText, StudyArm, Verdict } from "@/lib/bundle-types";
import { duration, integer, NONE, plural, ratio } from "@/lib/format";
import { METHOD, NO_LISTED_CONDITIONS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { conditionLabels, negativeText, scoresDiffer, scoresOf, statusQuoText, studyOptions, studyReference } from "@/lib/selectors";

/** Stays in sight while the rows scroll. A table with joined borders does not keep a border on a cell that sticks. */
// The view has a padding of 1.5rem, which a sticky cell would keep above itself.
const head = "sticky top-0 @5xl:-top-6 z-10 bg-background py-2 text-left align-top shadow-[inset_0_-1px_var(--border-strong)]";
const none = <span className="text-muted-foreground">none stated</span>;

function Reasons({ items }: { items: ReasonedText[] }) {
  if (!items.length) return none;
  return (
    <ul className="space-y-2.5">
      {items.map((item, i) => (
        <li key={i}>
          {item.text} {item.refs.length > 0 && <RefList refs={item.refs} />}
        </li>
      ))}
    </ul>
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
      <Empty
        bordered
        className="mt-5"
        title="This bundle has no decision study"
        description="A decision study gives the same frozen findings to several ways of deciding and compares their verdicts. It is a separate experiment, added to a bundle with the option --decision-study of scripts/export_bundle.py."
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
  const options = studyOptions(study, bundle.analysis?.decision ?? null);
  const conditions = conditionLabels(bundle);
  const reference = studyReference(study.arms);
  const wide = useMedia("(min-width: 760px)");
  const given = (render: (verdict: Verdict) => ReactNode) =>
    function Cell(arm: StudyArm) {
      return arm.verdict ? render(arm.verdict) : <span className="text-muted-foreground">no verdict</span>;
    };

  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (name: string) => setOpen((now) => (now.has(name) ? new Set([...now].filter((x) => x !== name)) : new Set([...now, name])));
  const howMany = (count: (verdict: Verdict) => number) => (arm: StudyArm) => (arm.verdict ? integer(count(arm.verdict)) : NONE);

  const rows: Row[] = [
    { name: "Way of deciding", cell: (arm) => arm.label },
    {
      name: "Verdict",
      cell: given((v) => (
        <>
          <p className="font-semibold">
            <span className="font-mono text-[12px] text-muted-foreground">{v.chosen_option}</span> {options.get(v.chosen_option)?.label}
          </p>
          <LongText className="mt-1" text={v.statement} rest="The rest of the statement" />
        </>
      )),
    },
    { name: "Status quo", cell: given((v) => statusQuoText(options.get(v.chosen_option))) },
    { name: "Calls", cell: (arm) => integer(arm.calls) },
    { name: "Time", cell: (arm) => duration(arm.wall_seconds) },
    { name: "Tokens in and out", cell: (arm) => (arm.input_tokens === null && arm.output_tokens === null ? NONE : `${integer(arm.input_tokens)} in, ${integer(arm.output_tokens)} out`) },
    {
      name: "Holds only if",
      cell: given((v) =>
        v.conditional_on.length ? (
          <ul className="space-y-1">
            {v.conditional_on.map((id) => (
              <li key={id}>
                <span className="font-mono text-[12px] text-muted-foreground">{id}</span> {conditions.get(id)}
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-muted-foreground">{NO_LISTED_CONDITIONS}</span>
        ),
      ),
    },
    { name: "Because", cell: given((v) => <Reasons items={v.because} />), brief: howMany((v) => v.because.length) },
    { name: "Would reverse if", cell: given((v) => <Reasons items={v.would_reverse_if} />), brief: howMany((v) => v.would_reverse_if.length) },
    {
      name: "Next actions",
      brief: howMany((v) => v.next_actions.length),
      cell: given((v) =>
        v.next_actions.length ? (
          <ol className="list-decimal space-y-1.5 pl-4">
            {v.next_actions.map((action, i) => (
              <li key={i}>
                {action.text}
                <span className="block text-[12px] text-muted-foreground">
                  When: {action.by_when ?? "no date given"}. {action.reversible ? "Can be undone." : "Cannot be undone."}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          none
        ),
      ),
    },
    { name: "Its own note on confidence", cell: given((v) => (v.confidence_note ? <LongText text={v.confidence_note} rest="The rest of the note" /> : none)) },
    {
      name: "Objections raised",
      brief: (arm) => `${integer(arm.objections_raised.length)}, of which ${integer(arm.objections_raised.filter((o) => o.decision_relevant).length)} bear on the decision`,
      cell: (arm) =>
        arm.objections_raised.length ? (
          <ul className="space-y-2.5">
            {arm.objections_raised.map((o, i) => (
              <li key={i}>
                <span className="block text-[12px] font-medium">
                  {o.decision_relevant === null ? "Relevance not judged" : o.decision_relevant ? "Bears on the decision" : "Does not bear on the decision"}
                </span>
                {o.text} {o.refs.length > 0 && <RefList refs={o.refs} />}
              </li>
            ))}
          </ul>
        ) : (
          none
        ),
    },
  ];

  const { assessment } = study;
  return (
    <>
      <div className="mt-5 grid gap-x-12 gap-y-6 @5xl:grid-cols-[minmax(0,1fr)_24rem]">
        <OriginBlock origin="decision_recommendation">
          <p className="measure type-lead">{study.question}</p>
          <p className="measure type-note mt-2 text-muted-foreground">
            Each way of deciding got the same frozen input. A verdict is a conditional recommendation from a model, not a finding of the run. The columns keep a fixed order and are not ranked.
          </p>
        </OriginBlock>
        <Facts
          className="sm:grid-cols-[4.5rem_1fr]"
          items={[
            ["Input", study.input.description],
            ["SHA-256", <span className="font-mono text-[11.5px] break-all">{study.input.sha256}</span>],
          ]}
        />
      </div>

      <Section title="Preferences the person stated">
        {study.preferences_stated.length ? (
          <ul className="measure space-y-1.5">
            {study.preferences_stated.map((p, i) => (
              <li key={i}>
                {p.text} {p.refs.length > 0 && <RefList refs={p.refs} />}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">None were given to the study.</p>
        )}
      </Section>

      <Section title="Verdicts side by side" lead="Closed rows show how many items there are. A longer list is not a better one.">
        <OriginBlock origin="decision_recommendation">
          {wide ? (
          <div role="region" aria-label="Verdicts side by side" tabIndex={0} className="max-h-[80dvh] overflow-auto @5xl:max-h-none @5xl:overflow-visible">
            <table className="w-full table-fixed border-collapse text-[13px]" style={{ minWidth: `${8 + study.arms.length * 17}rem` }}>
              <thead>
                <tr>
                  <th scope="col" className={cn(head, "w-36")}>
                    <span className="sr-only">Part</span>
                  </th>
                  {study.arms.map((arm) => (
                    <th key={arm.id} scope="col" className={cn(head, "pr-6 font-semibold")}>
                      <span className="font-mono">{arm.id}</span> {METHOD[arm.method]}
                      {arm.models.length > 0 && <span className="block text-[12px] font-normal text-muted-foreground">{arm.models.join(", ")}</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ name, cell, brief }) => {
                  const closed = brief && !open.has(name);
                  return (
                    <tr key={name} className="border-b border-border">
                      <th scope="row" className="py-2.5 pr-4 text-left align-top font-medium text-muted-foreground">
                        {brief ? (
                          <button type="button" aria-expanded={!closed} onClick={() => toggle(name)} className="flex items-start gap-1 text-left text-primary">
                            <ChevronDown aria-hidden className={cn("mt-1 size-3 flex-none", closed && "-rotate-90")} />
                            {name}
                          </button>
                        ) : (
                          name
                        )}
                      </th>
                      {study.arms.map((arm) => (
                        <td key={arm.id} className="py-2.5 pr-6 align-top leading-relaxed">
                          {closed ? <span className="text-muted-foreground tabular-nums">{brief(arm)}</span> : cell(arm)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          ) : (
            study.arms.map((arm) => (
              <article key={arm.id} className="border-t border-border-strong py-3 first-of-type:border-t-0">
                <h3 className="font-semibold">
                  {arm.id}: {METHOD[arm.method]}
                </h3>
                {rows.map(({ name, cell, brief }) =>
                  brief ? (
                    <details key={name} className="disclosure mt-3">
                      <summary className="text-[13px]">
                        <h4 className="flex-none text-primary">{name}</h4> <span className="text-muted-foreground">{brief(arm)}</span>
                      </summary>
                      <div className="mt-1">{cell(arm)}</div>
                    </details>
                  ) : (
                    <div key={name} className="mt-3">
                      <h4 className="text-[12px] text-muted-foreground">{name}</h4>
                      <div>{cell(arm)}</div>
                    </div>
                  ),
                )}
              </article>
            ))
          )}
        </OriginBlock>
      </Section>

      <Section title="Effort" lead={reference ? "Ratios are relative to S1. More effort is not a better verdict." : "There is no S1 in this study, so no ratios are shown."}>
        <OriginBlock origin="decision_recommendation">
          <DataTable
            label="Effort of each way of deciding"
            rows={study.arms}
            rowKey={(arm) => arm.id}
            columns={[
              { id: "arm", header: "Arm", className: "min-w-32", cell: (arm) => <><span className="machine">{arm.id}</span> {METHOD[arm.method]}</> },
              { id: "calls", header: "Calls", numeric: true, cell: (arm) => integer(arm.calls) },
              { id: "time", header: "Time", numeric: true, cell: (arm) => duration(arm.wall_seconds) },
              { id: "in", header: "Input tokens", numeric: true, cell: (arm) => integer(arm.input_tokens) },
              { id: "out", header: "Output tokens", numeric: true, cell: (arm) => integer(arm.output_tokens) },
              { id: "rtime", header: "Time to S1", numeric: true, cell: (arm) => ratio(arm.wall_seconds, reference?.wall_seconds) },
              { id: "rin", header: "Input to S1", numeric: true, cell: (arm) => ratio(arm.input_tokens, reference?.input_tokens) },
              { id: "rout", header: "Output to S1", numeric: true, cell: (arm) => ratio(arm.output_tokens, reference?.output_tokens) },
              { id: "transcript", header: "Transcript", cell: (arm) => arm.transcript_ref ?? NONE, className: "pl-3" },
            ]}
          />
          {study.arms.some((arm) => arm.wall_seconds === null || arm.input_tokens === null || arm.output_tokens === null) && (
            <p className="type-note mt-2 text-muted-foreground">A dash means that the study did not record the number, not that it is zero.</p>
          )}
        </OriginBlock>
      </Section>

      <Section title="Assessment">
        {assessment ? (
          <OriginBlock origin="decision_recommendation">
            <p className="text-[13px] text-muted-foreground">By {assessment.by === "human" ? "a person" : assessment.by}</p>
            {assessment.negative_result !== null && (
              <p className="measure mt-2 font-medium">{negativeText(assessment.negative_result)}</p>
            )}
            {assessment.notes && <p className="measure mt-2 whitespace-pre-line">{assessment.notes}</p>}
            {assessment.rubric.length > 0 && (
              <div className="mt-4">
                <DataTable
                  label="Judgment per criterion"
                  rows={assessment.rubric}
                  rowKey={(r) => r.criterion}
                  columns={[
                    { id: "criterion", header: "Criterion", cell: (r) => r.criterion },
                    { id: "definition", header: "What it means", cell: (r) => r.definition, className: "min-w-56" },
                    ...(assessment.scores
                      ? study.arms.map((arm) => ({
                          id: arm.id,
                          header: arm.id,
                          className: "min-w-36",
                          cell: (r: { criterion: string }) => {
                            const scores = scoresOf(assessment, arm.id, r.criterion);
                            if (!scores.length) return NONE;
                            return (
                              <>
                                {scoresDiffer(scores) && <p className="mb-1 text-[12px] font-medium">The assessors differ</p>}
                                <ul className="space-y-2">
                                  {scores.map((score, i) => (
                                    <li key={i} data-score>
                                      <span className="font-semibold tabular-nums">{score.score}</span>
                                      {score.note && <span className="block text-[12px] text-muted-foreground">{score.note}</span>}
                                    </li>
                                  ))}
                                </ul>
                              </>
                            );
                          },
                        }))
                      : []),
                  ]}
                />
                <p className="mt-2 text-[12px] text-muted-foreground">Each score is one assessor's judgment for one criterion{assessment.scores ? ` (${plural(assessment.scores.length, "score")} in all)` : ""}. This page does not add them up.</p>
              </div>
            )}
          </OriginBlock>
        ) : (
          <p className="text-muted-foreground">Nobody has assessed this study yet.</p>
        )}
      </Section>
    </>
  );
}
