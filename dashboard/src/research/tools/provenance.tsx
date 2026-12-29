/** Where everything in the bundle comes from, and what happened to it on the way: files, folders, calls, objections, rejected replies. */
import type { ReactNode } from "react";
import { useArms } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { BarSet } from "@/components/shared/charts";
import { DataTable } from "@/components/shared/data-table";
import { DisclosureLine, DisclosureSection } from "@/components/shared/disclosure";
import { Facts, Section, ViewHeader } from "@/components/shared/layout";
import { LayerMark } from "@/components/shared/layer-mark";
import { splitLead } from "@/components/shared/long-text";
import { participantName } from "@/components/shared/participant";
import { RefLink, RefList } from "@/components/shared/ref-link";
import type { Objection, ObjectionOutcome, Source, TribunalRun } from "@/lib/bundle-types";
import { bytes, duration, integer, NONE, plural, utc } from "@/lib/format";
import { AUDIT_ISSUE, OBJECTION_OUTCOME, SEVERITY, SOURCE_KIND, SYNTHESIS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { alsoWrote, callText, frozenFiles, rejections, writtenAfter, type Rejections } from "../provenance";

const Hash = ({ value }: { value: string | null }) => <span className="machine break-all text-muted-foreground">{value ?? NONE}</span>;

/** The way of the material through the bundle, in four steps. */
function Chain({ files, written }: { files: number; written: number }) {
  const { bundle } = useBundle();
  const { arms, bundle: info } = bundle;
  const steps = [
    { name: "Frozen input", value: plural(files, "file"), note: "the same bytes for every run" },
    { name: "Run folders", value: plural(info.sources.length, "folder"), note: "each with the fingerprint of its plan" },
    { name: "Runs", value: plural(arms.reduce((sum, arm) => sum + arm.calls, 0), "model call"), note: `in ${plural(arms.length, "way")} of asking` },
    { name: "Written after", value: plural(written, "text"), note: "none of it existed during the run" },
  ];
  return (
    <ol className="panel grid p-0! @2xl:grid-cols-2 @5xl:grid-cols-4">
      {steps.map(({ name, value, note }, i) => (
        <li key={name} className={cn("border-border p-5 @5xl:px-6", i > 0 && "border-t @5xl:border-t-0 @5xl:border-l", i === 1 && "@2xl:border-t-0 @2xl:border-l", i === 3 && "@2xl:border-l")}>
          <p className="label text-muted-foreground">
            <span className="machine mr-2 text-faint">{i + 1}</span>
            {name}
          </p>
          <p className="mt-1.5 text-[20px] leading-tight font-semibold tracking-[-0.03em] text-strong">{value}</p>
          <p className="type-note mt-1 text-muted-foreground">{note}</p>
        </li>
      ))}
    </ol>
  );
}

const hashes = (values: Record<string, string>) => Object.entries(values).map(([name, value]): [string, ReactNode] => [name, <Hash value={value} />]);

function Folder({ source }: { source: Source }) {
  return (
    <article className="panel" aria-label={`Run folder ${source.folder_name}`}>
      <h3 className="machine text-[14px]! text-strong">{source.folder_name}</h3>
      <Facts
        className="mt-4"
        items={[
          ["Runs", <span className="machine">{source.arms.join(", ") || NONE}</span>],
          ["Plan fingerprint", <Hash value={source.plan_fingerprint} />],
          ["Status", source.status ?? "not recorded"],
          ["Engine", source.engine_version ?? NONE],
          ["Started", utc(source.started_utc)],
          ["Finished", utc(source.finished_utc)],
        ]}
      />
      <DisclosureLine className="mt-4" line="Fingerprints of its input, prompts and rubric">
        <Facts items={[...hashes(source.frozen_sha256), ...hashes(Object.fromEntries(Object.entries(source.prompt_sha256).map(([name, value]) => [`prompt: ${name}`, value]))), ["rubric", <Hash value={source.rubric_sha256} />]]} />
      </DisclosureLine>
    </article>
  );
}

function Calls({ run, id }: { run: TribunalRun; id: string }) {
  return (
    <Section title={`Calls of run ${id}`} origin="experiment">
      <div className="panel p-0!">
        <div className="px-5 py-6 @4xl:px-6">
          <BarSet label={`Time of every call of run ${id}`} nameWidth="17rem" bars={run.calls.map((c) => ({ id: c.name, name: callText(c, run.rounds), value: c.seconds, text: duration(c.seconds) }))} />
        </div>
        <p className="type-note border-t border-border px-5 py-3.5 text-muted-foreground @4xl:px-6">
          In the order of the record. Calls of one stage ran at the same time, so the bars can add up to more than the run took. {run.degraded ? "At least one call was lost for good." : "No call was lost."}
        </p>
      </div>
      <div className="mt-3 border-b border-border">
        <DisclosureSection level={3} title="Models, sizes and attempts" hint={plural(run.calls.length, "call")}>
          <DataTable
            label="Calls"
            rows={run.calls}
            rowKey={(_, i) => String(i)}
            columns={[
              { id: "name", header: "Call", cell: (c) => <span className="machine">{c.name}</span> },
              { id: "requested", header: "Model requested", cell: (c) => <span className="machine">{c.requested_model ?? NONE}</span> },
              { id: "reported", header: "Model reported back", cell: (c) => (c.reported_model ? <span className="machine">{c.reported_model}</span> : "not reported") },
              { id: "size", header: "Largest request", numeric: true, cell: (c) => bytes(c.request_bytes) },
              { id: "time", header: "Time", numeric: true, cell: (c) => duration(c.seconds) },
              { id: "attempts", header: "Attempts", numeric: true, cell: (c) => integer(c.attempts) },
              { id: "outcome", header: "Outcome", cell: (c) => c.outcome },
            ]}
          />
          <p className="type-note mt-3 text-muted-foreground">The size is that of the stored request file, which includes the reply schema.</p>
        </DisclosureSection>
      </div>
    </Section>
  );
}

const Step = ({ who, what, children }: { who: string; what: string; children: ReactNode }) => (
  <li className="border-l border-border-strong pl-4">
    <p className="type-note text-muted-foreground">
      <span className="font-medium text-foreground">{who}</span> {what}
    </p>
    <p className="type-small measure mt-1 whitespace-pre-line">{children}</p>
  </li>
);

/** The recorded outcome in two or three words. The full wording stands inside. */
const ENDED: Record<ObjectionOutcome, string> = {
  resolved: "Resolved",
  stands: "Stands",
  noted: "A remark, stays on record",
  "verdict changed": "First upheld, then resolved",
  "not re-examined": "Corrected, not checked again",
  "not repeated": "Only in a rejected reply",
};

/** One objection as an exchange: what the auditor said, what the author did, what the auditor made of that. */
function Exchange({ objection: o }: { objection: Objection }) {
  const issue = AUDIT_ISSUE[o.issue];
  return (
    <li>
      <details className="disclosure px-5 py-4 @4xl:px-6">
        <summary>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
              <span className="font-medium">{issue.charAt(0).toUpperCase() + issue.slice(1)}</span>
              <span className={cn("label", o.standing ? "text-foreground" : "text-muted-foreground")}>{ENDED[o.outcome]}</span>
            </span>
            <span className="type-small measure mt-1 block text-muted-foreground">{splitLead(o.text)[0]}</span>
          </span>
        </summary>
        <ol className="mt-5 mb-2 space-y-5 pl-4">
          <Step who="The auditor" what={`objected (${SEVERITY[o.severity]})`}>
            {o.text}
          </Step>
          {o.target_text && (
            <Step who="The words objected to" what={o.version === "first" ? "in the first version" : "in the corrected version"}>
              {o.target_text}
            </Step>
          )}
          {o.response && (
            <Step who="The synthesizer" what={o.response.action === "accept" ? "accepted it" : "rejected it"}>
              {o.response.text}
            </Step>
          )}
          {o.verdict && (
            <Step who="The auditor" what={o.verdict.verdict === "resolved" ? "looked again: resolved" : "looked again: it stands"}>
              {o.verdict.text}
            </Step>
          )}
        </ol>
        <p className="type-note mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-4 text-muted-foreground">
          <RefLink to={o.id} /> <span>Recorded as {OBJECTION_OUTCOME[o.outcome]}</span>
          {o.evidence.length > 0 && (
            <span>
              It points to <RefList refs={o.evidence} />
            </span>
          )}
        </p>
      </details>
    </li>
  );
}

function Audit({ run }: { run: TribunalRun }) {
  const { audit, objections } = run;
  const facts = [SYNTHESIS[run.synthesis_status], audit.repaired ? "the text was corrected once" : "the text was not corrected", audit.independent ? "checked by another model than the one that wrote it" : "checked by the same model that wrote it"];
  return (
    <Section title="Audit history" origin="experiment" lead={`${facts.join("; ").replace(/^./, (c) => c.toUpperCase())}.`}>
      {objections.length ? (
        <ul className="panel divide-y divide-border p-0!">
          {objections.map((o) => (
            <Exchange key={o.id} objection={o} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">No objection is on record. That does not show that the text is faithful.</p>
      )}
      <p className="type-note measure mt-3 text-muted-foreground">An objection that remains is not thereby right, and the auditor can miss errors. Remarks needed no answer and always remain.</p>
      {audit.faithful_reason && (
        <DisclosureLine className="mt-2" line="What the auditor said about the final text">
          {audit.faithful_reason}
        </DisclosureLine>
      )}
    </Section>
  );
}

function Rejected({ found: { arms, calls, none }, run }: { found: Rejections; run: TribunalRun | null }) {
  return (
    <Section title="Rejected replies" origin="experiment" lead="A reply that breaks a rule is sent back, and the model is asked again.">
      {none ? (
        <p className="panel text-muted-foreground">
          <span className="text-foreground">None on record.</span> No reply was sent back and no call failed.
        </p>
      ) : (
        <div className="space-y-6">
          {arms.length > 0 && (
            <DataTable
              label="Rejected replies per run"
              rows={arms}
              rowKey={({ arm }) => arm.id}
              columns={[
                { id: "arm", header: "Run", cell: ({ arm }) => <span className="machine">{arm.id}</span> },
                { id: "attempts", header: "Attempts", numeric: true, cell: ({ arm }) => integer(arm.attempts) },
                { id: "rejected", header: "Rejected", numeric: true, cell: (r) => integer(r.rejected) },
                { id: "failed", header: "Failed for good", numeric: true, cell: (r) => integer(r.failed) },
                { id: "error", header: "Error", cell: ({ arm }) => (arm.error ? `${arm.error.kind}: ${arm.error.message}` : "none"), className: "min-w-40" },
              ]}
            />
          )}
          {calls.length > 0 && (
            <ul className="type-small space-y-1.5">
              {calls.map((c) => (
                <li key={c.name}>
                  <span className="machine">{c.name}</span>: {plural(c.attempts, "attempt")}, {c.outcome}
                </li>
              ))}
            </ul>
          )}
          {run?.failures.map((f, i) => (
            <p key={i} className="type-small measure">
              <span className="font-medium">
                {[f.stage, f.participant && participantName(f.participant)].filter(Boolean).join(", ") || "Failure"}
                {f.kind && ` (${f.kind})`}
              </span>
              : {f.message}
              {f.effect && <span className="block text-muted-foreground">{f.effect}</span>}
            </p>
          ))}
          {!!run?.unrepeated_challenges.length && (
            <div>
              <h3 className="mb-2 text-[16px] font-medium">{plural(run.unrepeated_challenges.length, "challenge")} lost to a formal correction</h3>
              <p className="type-note mb-3 text-muted-foreground">They stood in a rejected reply and were not repeated in the accepted one. Nobody answered them.</p>
              <ul className="type-small measure space-y-3">
                {run.unrepeated_challenges.map((c, i) => (
                  <li key={i}>
                    <span className="font-medium">{participantName(c.raised_by)}</span> on <span className="machine">{c.target}</span>: {c.text}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

export function ProvenanceTool() {
  const { bundle } = useBundle();
  const { selected } = useArms();
  const run = selected?.tribunal ?? null;
  const { id, created_utc, generator, synthetic, sources } = bundle.bundle;
  const written = writtenAfter(bundle);
  const files = frozenFiles(bundle);
  return (
    <>
      <ViewHeader title="Provenance" lead="Where everything here comes from, and what was objected to on the way.">
        <DisclosureLine className="mt-2" line="How to read this">
          A fingerprint shows that a file is the same as before, not that what it says is true. The calls, the audit and the limits below are those of the chosen run.
        </DisclosureLine>
      </ViewHeader>
      <Chain files={files.length} written={written.length} />

      <Section title="The frozen input" origin="experiment" lead="Every way of asking was given these bytes.">
        <ul className="panel divide-y divide-border p-0!">
          {files.map((d) => (
            <li key={d.name} className="grid gap-x-6 gap-y-1 px-5 py-4 @3xl:grid-cols-[minmax(0,1fr)_11rem_minmax(0,1.6fr)] @4xl:px-6">
              <span className="font-medium break-words">{d.name}</span>
              <span className="type-small text-muted-foreground">
                {SOURCE_KIND[d.kind]}
                {d.bytes !== null && <span className="whitespace-nowrap">, {bytes(d.bytes)}</span>}
              </span>
              <span className="type-note">
                <span className="sr-only">SHA-256 </span>
                <Hash value={d.sha256} />
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Run folders" origin="experiment">
        <div className="grid gap-3">
          {sources.map((s) => (
            <Folder key={s.index} source={s} />
          ))}
        </div>
      </Section>

      {run && selected ? (
        <>
          <Calls run={run} id={selected.id} />
          <Audit run={run} />
        </>
      ) : (
        <Section title="Calls and audit" origin="experiment">
          <p className="text-muted-foreground">No tribunal run has a result, so no audit is on record.</p>
        </Section>
      )}
      <Rejected found={rejections(bundle.arms, run)} run={run} />

      <Section title="Written after the run" lead={written.length ? ["None of this existed during the run.", ...alsoWrote(bundle)].join(" ") : undefined}>
        {written.length ? (
          <ul data-origin="post_hoc_analysis" className="panel divide-y divide-border p-0!">
            {written.map((w, i) => (
              <li key={i} className="grid gap-x-6 gap-y-1 px-5 py-4 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] @4xl:px-6">
                <span>
                  <span className="font-medium">{w.what}</span>
                  <LayerMark origin={w.origin} className="mt-1 flex" />
                </span>
                <span className="type-small text-muted-foreground">
                  <span className="text-foreground">{w.by ?? "The author is not recorded"}</span>
                  {w.at && `, ${utc(w.at)}`}
                  {w.checked && <span className="mt-0.5 block">{w.checked}</span>}
                  {w.from.length > 0 && <span className="type-note mt-0.5 block">From: {w.from.join(", ")}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">This bundle holds {plural(bundle.arms.length, "run")} and nothing written about them.</p>
        )}
      </Section>

      <div className="mt-12 border-b border-border">
        {run && run.limitations.length > 0 && (
          <DisclosureSection title="What the program cannot check" hint={`${plural(run.limitations.length, "limit")}, in the words of the run`} origin="experiment">
            <ul className="type-small measure list-disc space-y-2 pl-4 marker:text-faint">
              {run.limitations.map((text, i) => (
                <li key={i}>{text}</li>
              ))}
            </ul>
          </DisclosureSection>
        )}
        <DisclosureSection title="This file" hint="identity, format and exporter">
          <Facts
            items={[
              ["Bundle", <Hash value={id} />],
              ["Format", bundle.schema_version],
              ["Written by", `${generator.name} ${generator.version}`],
              ["Last run ended", utc(created_utc)],
              ["Data", synthetic ? "marked as invented" : "private"],
            ]}
          />
        </DisclosureSection>
      </div>
    </>
  );
}
