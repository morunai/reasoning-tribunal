/** The "Decision Study" tab: ways of deciding, side by side. A separate experiment, never a ranking. */
import type { ReactNode } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { useMedia } from "@/app/use-media";
import { DataTable } from "@/components/shared/data-table";
import { Facts, Section } from "@/components/shared/layout";
import { OriginBlock } from "@/components/shared/origin";
import { RefList } from "@/components/shared/ref-link";
import { Empty } from "@/components/ui/knowns/empty";
import type { DecisionStudy, ReasonedText, StudyArm, Verdict } from "@/lib/bundle-types";
import { duration, integer, NONE, ratio } from "@/lib/format";
import { conditionLabels, studyOptions, studyReference } from "@/lib/selectors";

const METHOD: Record<StudyArm["method"], string> = {
  standalone: "one model, one pass",
  self_critique: "one model, own critique and revision",
  chamber: "several models that object to each other",
};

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

  const rows: [name: string, cell: (arm: StudyArm) => ReactNode][] = [
    [
      "Verdict",
      given((v) => (
        <>
          <p className="font-semibold">{options.get(v.chosen_option)?.label ?? v.chosen_option}</p>
          <p className="mt-1">{v.statement}</p>
        </>
      )),
    ],
    [
      "Status quo",
      given((v) => {
        const statusQuo = options.get(v.chosen_option)?.statusQuo;
        return statusQuo == null ? "the study does not mark which option is the status quo" : statusQuo ? "chooses the status quo" : "chooses a change from the status quo";
      }),
    ],
    [
      "Holds only if",
      given((v) =>
        v.conditional_on.length ? (
          <ul className="space-y-1">
            {v.conditional_on.map((id) => (
              <li key={id}>{conditions.get(id) ?? id}</li>
            ))}
          </ul>
        ) : (
          none
        ),
      ),
    ],
    ["Because", given((v) => <Reasons items={v.because} />)],
    ["Would reverse if", given((v) => <Reasons items={v.would_reverse_if} />)],
    [
      "Next actions",
      given((v) =>
        v.next_actions.length ? (
          <ol className="list-decimal space-y-1.5 pl-4">
            {v.next_actions.map((action, i) => (
              <li key={i}>
                {action.text}
                <span className="block text-[12px] text-muted-foreground">
                  {action.by_when ? `by ${action.by_when}, ` : ""}
                  {action.reversible ? "can be undone" : "cannot be undone"}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          none
        ),
      ),
    ],
    ["Its own note on confidence", given((v) => v.confidence_note || none)],
    [
      "Objections raised",
      (arm) =>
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
    ],
  ];

  const { assessment } = study;
  return (
    <>
      <div className="mt-5 grid gap-x-12 gap-y-6 @5xl:grid-cols-[minmax(0,1fr)_24rem]">
        <OriginBlock origin="decision_recommendation">
          <p className="measure text-[15px]">{study.question}</p>
          <p className="measure mt-2 text-[13px] text-muted-foreground">
            Each way of deciding got the same frozen input. A verdict is a conditional recommendation from a model, not a finding of the run. The columns keep a fixed order and are not ranked.
          </p>
        </OriginBlock>
        <Facts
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

      <Section title="Verdicts side by side">
        <OriginBlock origin="decision_recommendation">
          {wide ? (
          <div role="region" aria-label="Verdicts side by side" tabIndex={0} className="overflow-x-auto">
            <table className="w-full table-fixed border-collapse text-[13px]" style={{ minWidth: `${8 + study.arms.length * 17}rem` }}>
              <thead>
                <tr className="border-b border-border-strong">
                  <th scope="col" className="w-32 py-1.5 text-left">
                    <span className="sr-only">Part</span>
                  </th>
                  {study.arms.map((arm) => (
                    <th key={arm.id} scope="col" className="py-1.5 pr-6 text-left align-top font-semibold">
                      <span className="font-mono text-[12px]">{arm.id}</span> {arm.label}
                      <span className="block font-normal text-muted-foreground">
                        {METHOD[arm.method]}
                        {arm.models.length > 0 && `: ${arm.models.join(", ")}`}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([name, cell]) => (
                  <tr key={name} className="border-b border-border">
                    <th scope="row" className="py-2.5 pr-4 text-left align-top font-medium text-muted-foreground">
                      {name}
                    </th>
                    {study.arms.map((arm) => (
                      <td key={arm.id} className="py-2.5 pr-6 align-top leading-relaxed">
                        {cell(arm)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          ) : (
            study.arms.map((arm) => (
              <article key={arm.id} className="border-t border-border-strong py-3 first-of-type:border-t-0">
                <h3 className="font-semibold">
                  {arm.id}: {arm.label}
                </h3>
                <p className="text-[13px] text-muted-foreground">{METHOD[arm.method]}</p>
                {rows.map(([name, cell]) => (
                  <div key={name} className="mt-3">
                    <h4 className="text-[12px] text-muted-foreground">{name}</h4>
                    <div>{cell(arm)}</div>
                  </div>
                ))}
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
              { id: "arm", header: "Arm", cell: (arm) => `${arm.id} ${arm.label}` },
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
        </OriginBlock>
      </Section>

      <Section title="Assessment">
        {assessment ? (
          <OriginBlock origin="decision_recommendation">
            <p className="text-[13px] text-muted-foreground">By {assessment.by === "human" ? "a person" : assessment.by}</p>
            {assessment.negative_result !== null && (
              <p className="measure mt-2 font-medium">
                {assessment.negative_result
                  ? "Negative result: the extra effort of more agents added nothing material."
                  : "The assessor found that the extra effort added something material."}
              </p>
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
                            const score = assessment.scores?.find((s) => s.arm === arm.id && s.criterion === r.criterion);
                            return score ? (
                              <>
                                <span className="tabular-nums">{score.score}</span>
                                {score.note && <span className="block text-[12px] text-muted-foreground">{score.note}</span>}
                              </>
                            ) : (
                              NONE
                            );
                          },
                        }))
                      : []),
                  ]}
                />
                <p className="mt-2 text-[12px] text-muted-foreground">Judgments stand per criterion. They are not added up, because the criteria do not share a scale.</p>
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
