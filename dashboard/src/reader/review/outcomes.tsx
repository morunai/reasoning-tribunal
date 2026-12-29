/** All recorded challenges, closed at first: one strip with a unit each, and under it the groups that open into their items. */
import { UnitStrip } from "@/components/shared/charts";
import { Cite } from "@/components/shared/citation";
import { LongText, splitLead } from "@/components/shared/long-text";
import { Participant } from "@/components/shared/participant";
import { Panel } from "@/components/ui/panel";
import type { TribunalRun } from "@/lib/bundle-types";
import { integer } from "@/lib/format";
import { disagreements } from "@/lib/narrative";
import { cn } from "@/lib/utils";
import { changeHref, showChanges } from "./address";
import { list } from "../rest/model";
import { aimOf, challengeGroups } from "./model";
import { QUIET_MORE } from "./parts";

/** `rewrites`: the change that answered a challenge, by the reference of the challenge. */
export function ChallengeOutcomes({ run, rewrites }: { run: TribunalRun; rewrites: ReadonlyMap<string, string> }) {
  const groups = challengeGroups(run);
  const { betweenParticipants, elsewhere } = disagreements(run);
  const aim = aimOf(run);
  const count = run.challenges.length;
  if (!count) return null;
  const kinds = [
    [betweenParticipants.length, "between the models"],
    [elsewhere.own.length, "against their own wording"],
    [elsewhere.input.length, "about the question or a premise, put to no model"],
  ] as const;
  return (
    <Panel as="section" className="p-0">
      <details className="disclosure">
        <summary className="items-center rounded-panel px-(--space-panel) py-4.5 hover:bg-raise">
          <h3 className="type-section">{count === 1 ? "The one challenge, and what became of it" : `All ${count} challenges, and what became of them`}</h3>
        </summary>
        <div className="px-(--space-panel) pb-5">
          <p className="type-small mb-5 text-muted-foreground">{list(kinds.filter(([n]) => n > 0).map(([n, what]) => `${integer(n)} ${what}`))}.</p>
          {/* The rows below name every group with its count. */}
          <div aria-hidden>
            <UnitStrip legend={false} height={32} groups={groups.map((g) => ({ name: g.id, count: g.challenges.length, fill: g.fill }))} className={cn("[&>ul]:hidden", count > 45 && "[&_.unit]:min-w-px [&>div]:gap-px", count > 45 && "[&_.unit]:rounded-[1px]")} />
          </div>
        </div>
        {groups.map((group) => (
          <details key={group.id} className="disclosure border-t border-border">
            <summary className="px-(--space-panel) py-3.5 hover:bg-raise">
              <span className="grid min-w-0 flex-1 grid-cols-[0.75rem_1.75rem_minmax(0,1fr)] items-baseline gap-x-2.5 gap-y-0.5 @2xl:grid-cols-[0.75rem_1.75rem_17rem_minmax(0,1fr)]">
                <span aria-hidden className="mt-1.5 flex size-3 self-start">
                  <span className="unit" data-fill={group.fill} />
                </span>
                <span className="machine text-right text-strong">{group.challenges.length}</span>
                <span className="text-[14px] font-medium">{group.name}</span>
                <span className="type-note col-start-3 text-muted-foreground @2xl:col-start-4">{group.meaning}</span>
              </span>
            </summary>
            <ul className="px-(--space-panel) pb-3">
              {group.challenges.map((c) => (
                <li key={c.ref} className="grid gap-x-6 gap-y-1.5 border-t border-border py-4 @2xl:grid-cols-[14rem_minmax(0,1fr)]">
                  <Participant id={c.raised_by} first={c.raised_by === run.participants[0]?.id} className="items-start">
                    {aim(c).words}
                  </Participant>
                  <div className="type-small min-w-0">
                    <p>
                      {splitLead(c.text)[0]}
                      <Cite refs={[c.ref]} />
                    </p>
                    {c.reply && <LongText text={c.reply} rest="Read the whole reply" className={`mt-1.5 text-muted-foreground ${QUIET_MORE}`} />}
                    {rewrites.has(c.ref) && (
                      <a className="link type-note mt-2 inline-block" href={changeHref(rewrites.get(c.ref)!)} onClick={showChanges}>
                        {c.reply_action === "retract" ? "See what was taken back" : "See the rewrite"}
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </details>
    </Panel>
  );
}
