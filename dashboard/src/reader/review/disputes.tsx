/** The disputes themselves: a topic with the position of each side, whether it was settled, and the objection in its own words. */
import type { ReactNode } from "react";
import { Cite } from "@/components/shared/citation";
import { LongText } from "@/components/shared/long-text";
import { Participant, participantName } from "@/components/shared/participant";
import { Panel } from "@/components/ui/panel";
import type { Challenge, Digest, DigestDisagreement, TribunalRun } from "@/lib/bundle-types";
import { disagreements, type FindingDispute, type ParticipantDispute } from "@/lib/narrative";
import { Disputed } from "../disputed";
import { GROUPS } from "./model";
import { QUIET_MORE, StandingGlyph } from "./parts";

const RESOLVED = { yes: "Settled.", partly: "Settled in part.", no: "Still open." } as const;
const UNDECIDED = "The record does not say which side has the stronger support.";

function Foot({ settled, children }: { settled: boolean; children: ReactNode }) {
  return (
    <div className="type-small mt-auto pt-5">
      <div className="flex gap-2.5 border-t border-border pt-4 text-muted-foreground">
        <span className="flex h-[1.55em] flex-none items-center text-foreground">
          <StandingGlyph value={settled ? "settled" : "unchecked"} />
        </span>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}

const Sides = ({ children }: { children: ReactNode }) => <div className="mt-4 divide-y divide-border border-t border-border">{children}</div>;
const card = "@container flex flex-col";

/** The challenges that a digest item points to: they say why, in the words of the run. */
function challengesOf(item: DigestDisagreement, run: TribunalRun | null, arm: string | null): Challenge[] {
  const refs = new Set([...item.refs, ...item.sides.flatMap((s) => s.refs)].map((ref) => (arm && ref.startsWith(`${arm}:`) ? ref.slice(arm.length + 1) : ref)));
  return run?.challenges.filter((c) => refs.has(c.ref)) ?? [];
}

export function ToldDispute({ item, digest, run, arm, span }: { item: DigestDisagreement; digest: Digest; run: TribunalRun | null; arm: string | null; span: number }) {
  const ids = run?.participants.map((p) => p.id) ?? [];
  const why = challengesOf(item, run, arm);
  return (
    <Panel as="article" origin="post_hoc_analysis" span={span} className={card}>
      <h3 lang={digest.lang} className="type-section">
        {item.topic}
      </h3>
      <Sides>
        {item.sides.map((side, i) => {
          const id = ids.find((p) => p.toLowerCase() === side.who.trim().toLowerCase());
          return (
            <div key={i} className="grid gap-x-5 gap-y-1.5 py-3.5 @md:grid-cols-[7.5rem_minmax(0,1fr)]">
              {id ? <Participant id={id} first={id === ids[0]} /> : <p lang={digest.lang} className="text-[13.5px] font-medium">{side.who}</p>}
              <p className="text-[15px] text-muted-foreground">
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
              <p key={c.ref} className="type-small">
                {c.text}
                <Cite refs={[c.ref]} />
              </p>
            ))}
          </div>
        </details>
      )}
      <Foot settled={item.resolved === "yes"}>
        <span className="font-medium text-foreground">{RESOLVED[item.resolved]}</span> <span lang={digest.lang}>{item.how}</span>
        <Cite refs={item.refs} />
        {item.resolved !== "yes" && <span className="mt-1 block">{UNDECIDED}</span>}
        <Disputed review={item.review} />
      </Foot>
    </Panel>
  );
}

/** Without a digest: a finding that did not go unopposed, with what speaks against it. Both texts are the run's. */
function FindingCard({ item, span }: { item: FindingDispute; span: number }) {
  return (
    <Panel as="article" span={span} className={card}>
      <h3 className="text-[13.5px] font-medium">
        The finding
        <Cite refs={[item.ref]} />
      </h3>
      <LongText text={item.text} rest="Read the whole finding" className={`mt-2 text-[15px] ${QUIET_MORE}`} />
      <h4 className="mt-5 text-[13.5px] font-medium">What speaks against it</h4>
      {item.dissent ? <LongText text={item.dissent} rest="Read all of it" className={`mt-2 text-[15px] text-muted-foreground ${QUIET_MORE}`} /> : <p className="mt-2 text-[15px] text-muted-foreground">It is marked as contested, but the run does not say how.</p>}
      <Foot settled={!item.contested}>
        <span className="font-medium text-foreground">{item.contested ? "Contested." : "A dissent is on record."}</span> {UNDECIDED}
      </Foot>
    </Panel>
  );
}

function ChallengeCard({ item, first, span }: { item: ParticipantDispute; first?: string; span: number }) {
  const group = GROUPS.find((g) => g.outcome === item.outcome && (g.standing === undefined || g.standing === item.standing))!;
  return (
    <Panel as="article" span={span} className={card}>
      <Participant id={item.raisedBy} first={item.raisedBy === first}>
        objected to {participantName(item.against)}
        <Cite refs={[item.ref]} />
      </Participant>
      <LongText text={item.text} rest="Read the whole objection" className={`mt-2 text-[15px] ${QUIET_MORE}`} />
      {item.reply && (
        <div className="mt-5">
          <Participant id={item.against} first={item.against === first}>
            replied
          </Participant>
          <LongText text={item.reply} rest="Read the whole reply" className={`mt-2 text-[15px] text-muted-foreground ${QUIET_MORE}`} />
        </div>
      )}
      <Foot settled={!item.standing}>
        <span className="font-medium text-foreground">{group.name}.</span> {item.standing && UNDECIDED}
      </Foot>
    </Panel>
  );
}

const MOST = 4;
/** Two in a row; one that is left over takes the whole row. */
const spanOf = (i: number, count: number) => (count % 2 && i === count - 1 ? 12 : 6);

/** From the digest, else the findings with a dissent, else the first challenges between participants. */
export function DisputeCards({ digest, run, arm }: { digest: Digest | null; run: TribunalRun | null; arm: string | null }) {
  if (digest?.disagreements.length) return digest.disagreements.map((item, i, all) => <ToldDispute key={i} item={item} digest={digest} run={run} arm={arm} span={spanOf(i, all.length)} />);
  if (!run) return null;
  const { findings, betweenParticipants } = disagreements(run);
  if (findings.length) return findings.slice(0, MOST).map((item, i, all) => <FindingCard key={item.ref} item={item} span={spanOf(i, all.length)} />);
  return betweenParticipants.slice(0, MOST).map((item, i, all) => <ChallengeCard key={item.ref} item={item} first={run.participants[0]?.id} span={spanOf(i, all.length)} />);
}
