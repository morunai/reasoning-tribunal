/** The disputes themselves: a topic with the position of each side, whether it was settled, and the objection in its own words. */
import type { ReactNode } from "react";
import { Cite } from "@/components/shared/citation";
import { LongText } from "@/components/shared/long-text";
import { Participant, participantName } from "@/components/shared/participant";
import { Panel } from "@/components/ui/panel";
import type { Digest, DigestDisagreement, TribunalRun } from "@/lib/bundle-types";
import { langOf } from "@/lib/format";
import { disagreements, type FindingDispute, type ParticipantDispute } from "@/lib/narrative";
import { Disputed } from "../disputed";
import { aimOf, challengesOf, deedOf, DISPUTE_KIND, GROUPS, kindOf, RESOLVED, speakerOf } from "./model";
import { QUIET_MORE, StandingGlyph } from "./parts";


function Foot({ value, children }: { value: "settled" | "unchecked" | "open"; children: ReactNode }) {
  return (
    <div className="type-small pt-5">
      <div className="flex gap-2.5 border-t border-border pt-4 text-muted-foreground">
        <span className="flex h-[1.55em] flex-none items-center text-foreground">
          <StandingGlyph value={value} />
        </span>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}

const Sides = ({ children }: { children: ReactNode }) => <div className="mt-4 divide-y divide-border border-t border-border">{children}</div>;
const card = "@container";

export function ToldDispute({ item, digest, run, arm }: { item: DigestDisagreement; digest: Digest; run: TribunalRun | null; arm: string | null }) {
  const ids = run?.participants.map((p) => p.id) ?? [];
  const why = challengesOf(item, run, arm);
  const aim = run && aimOf(run);
  return (
    <Panel as="article" origin="post_hoc_analysis" className={card}>
      <h4 lang={digest.lang} className="type-section">
        {item.topic}
      </h4>
      <Sides>
        {item.sides.map((side, i) => {
          const named = ids.find((p) => p.toLowerCase() === side.who.trim().toLowerCase());
          const speaker = named ?? (run && speakerOf(side.refs, run, arm));
          return (
            <div key={i} className="grid gap-x-5 gap-y-1.5 py-3.5 @md:grid-cols-[9rem_minmax(0,1fr)]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 self-start @md:flex-col @md:items-start">
                {!named && (
                  <p lang={digest.lang} className="text-[14px] font-medium">
                    {side.who}
                  </p>
                )}
                {speaker && (
                  <Participant id={speaker} first={speaker === ids[0]} className="items-start">
                    {deedOf(side.refs, run!, arm)}
                  </Participant>
                )}
              </div>
              <p className="text-[14px] text-muted-foreground">
                <span lang={digest.lang}>{side.position}</span>
                <Cite refs={side.refs} />
              </p>
            </div>
          );
        })}
      </Sides>
      {why.length > 0 && (
        <details className="disclosure mt-1.5">
          <summary className="type-note w-fit text-muted-foreground hover:text-foreground">Why, in the words of the run</summary>
          <div className="mt-2 space-y-3 pl-4">
            {why.map((c) => (
              <div key={c.ref}>
                <Participant id={c.raised_by} first={c.raised_by === ids[0]}>
                  {aim!(c).words}
                </Participant>
                <p lang={langOf(c.text)} className="type-small mt-1">
                  {c.text}
                  <Cite refs={[c.ref]} />
                </p>
              </div>
            ))}
          </div>
        </details>
      )}
      <Foot value={{ yes: "settled", partly: "unchecked", no: "open" }[item.resolved] as "settled" | "unchecked" | "open"}>
        <span className="font-medium text-foreground">{RESOLVED[item.resolved]}.</span> <span lang={digest.lang}>{item.how}</span>
        <Cite refs={item.refs} />
        <Disputed review={item.review} />
      </Foot>
    </Panel>
  );
}

/** Without a digest: a finding that did not go unopposed, with what speaks against it. Both texts are the run's. */
function FindingCard({ item }: { item: FindingDispute }) {
  return (
    <Panel as="article" className={card}>
      <h3 className="text-[14px] font-medium">
        The finding
        <Cite refs={[item.ref]} />
      </h3>
      <LongText text={item.text} rest="Read the whole finding" className={`mt-2 text-[14px] ${QUIET_MORE}`} />
      <h4 className="mt-5 text-[14px] font-medium">What speaks against it</h4>
      {item.dissent ? <LongText text={item.dissent} rest="Read all of it" className={`mt-2 text-[14px] text-muted-foreground ${QUIET_MORE}`} /> : <p className="mt-2 text-[14px] text-muted-foreground">It is marked as contested, but the run does not say how.</p>}
      <Foot value={item.contested ? "unchecked" : "settled"}>
        <span className="font-medium text-foreground">{item.contested ? "Contested." : "A dissent is on record."}</span>
      </Foot>
    </Panel>
  );
}

function ChallengeCard({ item, first }: { item: ParticipantDispute; first?: string }) {
  const group = GROUPS.find((g) => g.outcome === item.outcome && (g.standing === undefined || g.standing === item.standing))!;
  return (
    <Panel as="article" className={card}>
      <Participant id={item.raisedBy} first={item.raisedBy === first}>
        objected to {participantName(item.against)}
        <Cite refs={[item.ref]} />
      </Participant>
      <LongText text={item.text} rest="Read the whole objection" className={`mt-2 text-[14px] ${QUIET_MORE}`} />
      {item.reply && (
        <div className="mt-5">
          <Participant id={item.against} first={item.against === first}>
            replied
          </Participant>
          <LongText text={item.reply} rest="Read the whole reply" className={`mt-2 text-[14px] text-muted-foreground ${QUIET_MORE}`} />
        </div>
      )}
      <Foot value={item.standing ? "unchecked" : "settled"}>
        <span className="font-medium text-foreground">{group.name}.</span>
      </Foot>
    </Panel>
  );
}

const MOST = 4;
/** From the digest, by who disagreed with whom; else the findings with a dissent, else the first challenges between participants. */
export function DisputeCards({ digest, run, arm }: { digest: Digest | null; run: TribunalRun | null; arm: string | null }) {
  if (digest?.disagreements.length) {
    const groups = (["between", "within", "apart"] as const).map((kind) => ({ kind, items: digest.disagreements.filter((item) => kindOf(item, run, arm) === kind) }));
    return groups
      .filter(({ items }) => items.length)
      .map(({ kind, items }) => (
        <section key={kind} aria-label={DISPUTE_KIND[kind]} className="not-first:mt-9">
          <h3 className="label mb-3 text-foreground">{DISPUTE_KIND[kind]}</h3>
          <div className="dispute-cards">
            {items.map((item, i) => (
              <ToldDispute key={i} item={item} digest={digest} run={run} arm={arm} />
            ))}
          </div>
        </section>
      ));
  }
  if (!run) return null;
  const { findings, betweenParticipants } = disagreements(run);
  return (
    <div className="dispute-cards">
      {findings.length
        ? findings.slice(0, MOST).map((item) => <FindingCard key={item.ref} item={item} />)
        : betweenParticipants.slice(0, MOST).map((item) => <ChallengeCard key={item.ref} item={item} first={run.participants[0]?.id} />)}
    </div>
  );
}
