/** What participants said outright that they agree on, and what the auditor objected to. Both from the record only. */
import { Cite } from "@/components/shared/citation";
import { LongText, splitLead } from "@/components/shared/long-text";
import { Participant, participantName } from "@/components/shared/participant";
import { Panel } from "@/components/ui/panel";
import type { TribunalRun } from "@/lib/bundle-types";
import { agreements, disagreements } from "@/lib/narrative";
import { OBJECTION_FATE } from "./model";
import { Fate, Opens, QUIET_MORE } from "./parts";

export function StatedAgreements({ run, span }: { run: TribunalRun; span: number }) {
  const { stated } = agreements(run);
  const first = run.participants[0]?.id;
  return (
    <Panel as="section" span={span} spanMd={12}>
      <h3 className="type-section">What they agreed on</h3>
      <p className="type-small mt-1 text-muted-foreground">{stated.length ? "Only what one of them said outright." : "Neither side said outright that it agreed with the other on anything."}</p>
      {stated.length > 0 && (
        <ul className="mt-4">
          {stated.map((item) => (
            <li key={`${item.participant} ${item.target}`} className="border-t border-border py-4 last:pb-0">
              <p className="type-small">{item.current ? <Opens to={item.target}>{splitLead(item.targetText || item.text)[0]}</Opens> : splitLead(item.text)[0]}</p>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <Participant id={item.participant} first={item.participant === first}>
                  {item.with ? `agreed with ${participantName(item.with)}` : "agreed"}
                </Participant>
                {!item.current && <span className="type-note text-muted-foreground">The wording was changed or challenged later.</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Where the target of an objection is, in words. The identifier is in the evidence panel. */
const aboutWhat = (target: string) => (target === "answer" ? "the answer" : target === "synthesis" ? "the account as a whole" : target.startsWith("step:") ? "a suggested step" : "a finding");

export function AuditObjections({ run, span }: { run: TribunalRun; span: number }) {
  const { audit } = disagreements(run);
  if (!audit.length) return null;
  return (
    <Panel as="section" span={span} spanMd={12}>
      <h3 className="type-section">What the auditor objected to</h3>
      <p className="type-small mt-1 text-muted-foreground">A second model compared the result with the record.</p>
      <ul className="mt-4">
        {audit.map((item) => (
          <li key={item.ref} className="border-t border-border py-4 last:pb-0">
            <p className="type-note mb-1.5 text-muted-foreground">
              About {aboutWhat(item.target)}
              <Cite refs={[item.ref]} />
            </p>
            <LongText text={item.text} rest="Read the whole objection" className={`type-small ${QUIET_MORE}`} />
            <Fate value={item.standing ? "unchecked" : "settled"} className="mt-2.5">
              {OBJECTION_FATE[item.outcome]}.{item.outcome === "noted" && item.response === "accept" && " The point was accepted."}
              {item.response === "reject" && " The objection was rejected."}
            </Fate>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
