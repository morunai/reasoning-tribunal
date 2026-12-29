/** What came to light beyond the answer: from the digest, otherwise what a participant says every reading had missed. */
import { Cite } from "@/components/shared/citation";
import { DisclosureLine } from "@/components/shared/disclosure";
import { LayerMark } from "@/components/shared/layer-mark";
import { splitLead } from "@/components/shared/long-text";
import { Participant } from "@/components/shared/participant";
import type { BlindSpot, TribunalRun } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { ReaderSection, RETOLD } from "../section";
import { Disputed } from "../disputed";

const SHOWN = 4;

const list = "grid gap-x-12 gap-y-9 md:grid-cols-2";
const item = "border-t border-border pt-5";

function Spots({ spots, run }: { spots: readonly BlindSpot[]; run: TribunalRun }) {
  return (
    <ul className={list}>
      {spots.map((spot, i) => {
        const [first, rest] = splitLead(spot.text);
        return (
          <li key={i} className={item}>
            <p className="type-section">{first}</p>
            {rest && <p className="mt-2 text-muted-foreground">{rest}</p>}
            <Participant id={spot.participant} first={spot.participant === run.participants[0]?.id} className="mt-3.5">
              raised this
            </Participant>
          </li>
        );
      })}
    </ul>
  );
}

export function Revealed({ sources }: SectionProps) {
  const { digest, run } = useReader();
  const told = sources[0] === "digest" ? digest!.revealed : null;
  const spots = run?.blind_spots ?? [];
  return (
    <ReaderSection id="revealed" origin={told ? "post_hoc_analysis" : "experiment"} layer={told ? RETOLD : "Recorded by the run, word for word"} check={told ?? undefined} aside={told ? undefined : "What the models say every reading had missed."}>
      {told ? (
        <ul className={list}>
          {told.map((insight, i) => (
            <li key={i} className={item}>
              <h3 lang={digest!.lang} className="type-section">
                {insight.title}
              </h3>
              <p lang={digest!.lang} className="mt-2 text-muted-foreground">
                {insight.text}
                <Cite refs={insight.refs} />
              </p>
              <Disputed review={insight.review} />
            </li>
          ))}
          {spots.length > 0 && (
            <li className="md:col-span-2">
              <DisclosureLine line={`What the models said every reading had missed (${spots.length}, word for word)`} className="border-t border-border pt-5 [&>div]:max-w-none [&>div]:pt-3 [&>div]:pl-0">
                <LayerMark origin="experiment" className="mb-5">
                  Recorded by the run, word for word
                </LayerMark>
                <Spots spots={spots} run={run!} />
              </DisclosureLine>
            </li>
          )}
        </ul>
      ) : (
        <>
          <Spots spots={spots.slice(0, SHOWN)} run={run!} />
          {spots.length > SHOWN && (
            <DisclosureLine line={`${plural(spots.length - SHOWN, "more point")}`} className="mt-8 [&>div]:max-w-none [&>div]:pt-4 [&>div]:pl-0">
              <Spots spots={spots.slice(SHOWN)} run={run!} />
            </DisclosureLine>
          )}
        </>
      )}
    </ReaderSection>
  );
}
