/** The lead of the benchmark lab: what the extra effort changed, and what it took. */
import type { ReactNode } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { DataTable } from "@/components/shared/data-table";
import { DisclosureLine } from "@/components/shared/disclosure";
import { Section } from "@/components/shared/layout";
import { LayerObject, OriginBlock } from "@/components/shared/origin";
import { RefList } from "@/components/shared/ref-link";
import type { Arm, DecisionStudy, TribunalRun } from "@/lib/bundle-types";
import { integer, NONE, plural } from "@/lib/format";
import { METHOD, OUTCOME } from "@/lib/labels";
import { conditionLabels, negativeText, referenceArm, studyOptions } from "@/lib/selectors";
import { cn } from "@/lib/utils";
import { changedBy, choiceText, groupArms, listed, multiple, multipleText, studySummary, tokenMultiple, type Multiple } from "./model";

const link = "text-primary underline underline-offset-2";

/** A count and its name; `part` stands under the count that it belongs to. */
function Count({ name, value, note, part = false }: { name: string; value: number; note?: ReactNode; part?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-1", part ? "pl-4" : "mt-1 border-t border-border pt-2 first:mt-0 first:border-t-0")}>
      <dt className={cn("min-w-0", part ? "type-note" : "font-medium")}>
        {name}
        {note && <span className="type-note block font-normal text-muted-foreground">{note}</span>}
      </dt>
      <dd className="num">{integer(value)}</dd>
    </div>
  );
}

function RunChanged({ arm }: { arm: Arm & { tribunal: TribunalRun } }) {
  const c = changedBy(arm.tribunal);
  return (
    <LayerObject origin="experiment" aria-label={`What run ${arm.id} recorded`}>
      <h3 className="font-semibold">
        Run <span className="machine">{arm.id}</span>
      </h3>
      <p className="type-note mb-3 text-muted-foreground">{arm.label}</p>
      <dl>
        <Count name="Findings recorded" value={c.findings} note={c.contested ? `${integer(c.contested)} marked as disputed between the participants` : "none marked as disputed between the participants"} />
        <Count name="Challenges raised" value={c.challenges} note={
            [arm.tribunal.rounds === 0 ? "this run had no round in which anybody could reply" : "", c.unrepeated ? `${integer(c.unrepeated)} more were lost to a formal correction, and nobody answered them` : ""].filter(Boolean).join("; ") || undefined
          } />
        {c.outcomes.map(({ outcome, count }) => (
          <Count
            key={outcome}
            part
            name={OUTCOME[outcome].label}
            value={count}
            note={outcome === "answered_by_revision" && c.revisedStanding ? `${integer(c.revisedStanding)} of them still stand: nobody checked the new wording` : outcome === "not_put_to_a_participant" && count ? "nobody was asked to reply" : undefined}
          />
        ))}
        <Count name="Statements changed after a challenge" value={c.statements} note={c.answers ? `and ${plural(c.answers, "participant's answer", "participants' answers")}` : undefined} />
        <Count
          name="Auditor objections left standing"
          value={c.objectionsStanding}
          note={`of ${integer(c.objections)} raised${c.remarks ? `; ${integer(c.remarks)} ${c.remarks === 1 ? "is a remark" : "are remarks"} that needed no answer` : ""}`}
        />
      </dl>
    </LayerObject>
  );
}

function StudyChanged({ study }: { study: DecisionStudy }) {
  const { bundle } = useBundle();
  const summary = studySummary(study);
  const options = studyOptions(study, bundle.analysis?.decision ?? null);
  const labels = conditionLabels(bundle);
  const { cited } = summary;
  const listing = summary.conditions.filter((c) => c.ids.length);
  const silent = summary.conditions.filter((c) => !c.ids.length).map((c) => c.arm);
  return (
    <ArmScope arm={bundle.bundle.primary_arm}>
      <LayerObject origin="decision_recommendation" className="mt-6" aria-label="What the decision study chose">
        <h3 className="font-semibold">Decision study: the options chosen</h3>
        <p className="type-note measure text-muted-foreground">A separate experiment: {study.arms.map((arm) => `${arm.id}, ${METHOD[arm.method]}`).join("; ")}.</p>
        <p className="measure mt-3">{choiceText(summary)}</p>
        <ul className="mt-2 space-y-1">
          {summary.choices.map(({ option, arms }) => (
            <li key={option}>
              <span className="machine">{arms.join(", ")}</span>: <span className="font-semibold">{options.get(option)?.label ?? option}</span> <span className="machine text-muted-foreground">{option}</span>
            </li>
          ))}
        </ul>
        {summary.conditions.length > 1 && (
          <>
            <h4 className="label mt-4 mb-1">Where the methods differed</h4>
            <ul className="measure list-disc space-y-1.5 pl-4">
              <li>
                Conditions:{" "}
                {listing.map(({ arm, ids }) => (
                  <span key={arm}>
                    {arm} lists {ids.length} (<span className="machine">{ids.join(", ")}</span>).{" "}
                  </span>
                ))}
                {silent.length > 0 && `${listed(silent)} ${silent.length === 1 ? "lists" : "list"} none separately; see the statement.`}
                {listing.length > 0 && (
                  <DisclosureLine line="The conditions in words">
                    <ul className="space-y-1.5">
                      {[...new Set(listing.flatMap((c) => c.ids))].map((id) => (
                        <li key={id}>
                          <span className="machine text-muted-foreground">{id}</span> {labels.get(id) ?? "The bundle has no wording for it."}
                        </li>
                      ))}
                    </ul>
                  </DisclosureLine>
                )}
              </li>
              {cited && (
                <li>
                  References in the reasons:
                  <dl className="mt-1 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1.5">
                    {[{ name: "in every verdict", refs: cited.byAll }, ...cited.onlyBy.map(({ arm, refs }) => ({ name: `only in ${arm}`, refs }))].map(({ name, refs }) => (
                      <div key={name} className="contents">
                        <dt className="type-note">{name}</dt>
                        <dd>
                          <RefList refs={refs} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </li>
              )}
            </ul>
            <div className="mt-3">
              <DataTable
                label="What each method wrote down"
                rows={summary.lists}
                rowKey={(l) => l.arm}
                columns={[
                  { id: "arm", header: "Method", cell: (l) => <span className="machine">{l.arm}</span> },
                  { id: "reasons", header: "Reasons", numeric: true, cell: (l) => integer(l.reasons) },
                  { id: "reversals", header: "Reversal triggers", numeric: true, cell: (l) => integer(l.reversals) },
                  { id: "actions", header: "Next actions", numeric: true, cell: (l) => integer(l.actions) },
                  { id: "objections", header: "Objections raised", numeric: true, cell: (l) => integer(l.objections) },
                  { id: "relevant", header: "Marked as bearing on the decision", numeric: true, cell: (l) => `${integer(l.relevant)}${l.unjudged ? ` (${integer(l.unjudged)} not judged)` : ""}` },
                ]}
              />
            </div>
            <p className="type-note mt-2 text-muted-foreground">A longer list is not a better one.</p>
          </>
        )}
        {study.assessment?.negative_result != null && <p className="measure mt-3">{negativeText(study.assessment.negative_result)}</p>}
        <p className="mt-3">
          <a className={link} href={href("benchmark", { tab: "study" })}>
            The verdicts side by side
          </a>
        </p>
      </LayerObject>
    </ArmScope>
  );
}

export function WhatChanged() {
  const { arms, decision_study } = useBundle().bundle;
  const { single, tribunal, empty } = groupArms(arms);
  return (
    <section className="mt-5" aria-labelledby="what-changed">
      <h2 id="what-changed" className="type-section">
        What the extra effort changed
      </h2>
      <p className="measure mt-1">
        {single.length > 0 && (
          <>
            {single.length === 1 ? "The single-model arm" : "The single-model arms"} {listed(single.map((a) => a.id))} {single.length === 1 ? "leaves" : "leave"} an answer and no record of separate findings, challenges or an audit.{" "}
          </>
        )}
        {tribunal.length > 0 ? `${tribunal.length === 1 ? "The tribunal run leaves" : "The tribunal runs leave"} the record below. ` : "No tribunal run has a result, so nothing was recorded that could be counted. "}
        {single.length > 0 && tribunal.length > 0 && "Whether a single model makes the same points in its answer is not recorded, so nothing here says that they are new."}
      </p>
      {empty.length > 0 && (
        <p className="type-note mt-2">
          Without a result: {listed(empty.map((a) => a.id))}. The table of all arms says why.
        </p>
      )}
      {tribunal.length > 0 && (
        <>
          <div className="mt-4 grid gap-6 @3xl:grid-cols-2">
            {tribunal.map((arm) => (
              <RunChanged key={arm.id} arm={arm} />
            ))}
          </div>
          <p className="type-note measure mt-3 text-muted-foreground">
            More findings, challenges or changes are not a better result, and a challenge that stands is not thereby right.{" "}
            <a className={link} href={href("benchmark", { tab: "record" })}>
              What each number counts
            </a>
          </p>
        </>
      )}
      {decision_study && <StudyChanged study={decision_study} />}
    </section>
  );
}

const Times = ({ value, partial }: Multiple) =>
  value === null ? (
    NONE
  ) : (
    <>
      {multipleText(value)}
      {partial && <span className="block font-sans text-[12px] whitespace-normal text-muted-foreground">{partial}</span>}
    </>
  );

/** Plain multiples of arm A, one measure per column. Never one number for all of them. */
export function EffortMultiples() {
  const { arms } = useBundle().bundle;
  const reference = referenceArm(arms);
  return (
    <Section
      title="Effort relative to arm A"
      lead={
        reference
          ? `Arm A is one call to one model (${reference.participants.join(", ")}), and 2× means twice as much as arm A. Token counts include cached input and are not cost. Arms with another model differ in more than the method. More effort is not a better result.`
          : undefined
      }
    >
      {reference ? (
        <OriginBlock origin="experiment">
          <DataTable
            label="Effort relative to arm A"
            className="max-w-3xl"
            rows={arms}
            rowKey={(arm) => arm.id}
            columns={[
              { id: "arm", header: "Arm", cell: (arm) => <span className="machine whitespace-nowrap">{arm.id}</span> },
              { id: "calls", header: "Calls", numeric: true, cell: (arm) => multipleText(multiple(arm.calls, reference.calls)) },
              { id: "in", header: "Input tokens", numeric: true, cell: (arm) => <Times {...tokenMultiple(arm.input_tokens, reference.input_tokens)} /> },
              { id: "out", header: "Output tokens", numeric: true, cell: (arm) => <Times {...tokenMultiple(arm.output_tokens, reference.output_tokens)} /> },
              { id: "time", header: "Time", numeric: true, cell: (arm) => multipleText(multiple(arm.wall_seconds, reference.wall_seconds)) },
            ]}
          />
        </OriginBlock>
      ) : (
        <p className="text-muted-foreground">Arm A has no complete result in this bundle, so there is nothing to compare with.</p>
      )}
    </Section>
  );
}
