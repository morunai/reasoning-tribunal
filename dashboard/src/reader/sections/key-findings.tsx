/** The findings as short statements. What the run recorded word for word, and what still speaks against it, opens under each. */
import { href } from "@/app/router";
import { Cite } from "@/components/shared/citation";
import { DisclosureLine } from "@/components/shared/disclosure";
import { ClassWord, LayerMark } from "@/components/shared/layer-mark";
import { splitLead } from "@/components/shared/long-text";
import { Participant } from "@/components/shared/participant";
import { StatusWord } from "@/components/shared/status";
import type { EpistemicClass, TribunalRun } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { keyFindings, type KeyFinding } from "@/lib/narrative";
import type { SectionProps } from "../parts";
import { useReader } from "../reader-context";
import { More, ReaderSection, RETOLD } from "../section";
import { Disputed } from "../disputed";
import { CLASS_OF, recordedFindings } from "../summary/model";

/** Of the run's own findings, which are longer than retold ones. */
const SHOWN = 6;
const CHALLENGES = 3;

/** Challenges and objections that stand against one finding, the first few in full. */
function Standing({ item, run }: { item: KeyFinding; run: TribunalRun }) {
  const against = [
    ...run.objections.filter((o) => item.standingObjectionRefs.includes(o.id)).map((o) => ({ ref: o.id, by: "auditor", text: o.text })),
    ...run.challenges.filter((c) => item.standingChallengeRefs.includes(c.ref)).map((c) => ({ ref: c.ref, by: c.raised_by, text: c.text })),
  ];
  if (!against.length) return null;
  return (
    <div>
      <h4 className="label text-foreground">{plural(against.length, "point")} still standing against it</h4>
      <p className="text-muted-foreground">Standing means not settled in the run, not that the point is right.</p>
      <ul className="mt-2.5 space-y-3">
        {against.slice(0, CHALLENGES).map(({ ref, by, text }) => (
          <li key={ref}>
            <Participant id={by} first={by === run.participants[0]?.id} />
            <p className="mt-1 text-muted-foreground">
              {text}
              <Cite refs={[ref]} />
            </p>
          </li>
        ))}
      </ul>
      {against.length > CHALLENGES && (
        <a className="link mt-3 inline-block" href={href("research/argument", { focus: item.ref })}>
          All {against.length} in Research
        </a>
      )}
    </div>
  );
}

const against = (items: readonly KeyFinding[]) => new Set(items.flatMap((i) => [...i.standingChallengeRefs, ...i.standingObjectionRefs])).size;

function Recorded({ items, run, wording }: { items: readonly KeyFinding[]; run: TribunalRun; wording: boolean }) {
  const dissents = items.filter((i) => i.dissent).length;
  const points = against(items);
  if (!wording && !dissents && !points) return null;
  const inside = [wording && "The recorded wording", dissents > 0 && plural(dissents, "dissent"), points > 0 && `${plural(points, "point")} still standing`].filter(Boolean).join(", ");
  return (
    <DisclosureLine line={inside} className="mt-3">
      <div className="space-y-6 pt-1">
        {items.map((item) => (
          <div key={item.ref} className="layer-block space-y-4" data-origin="experiment">
            {wording && (
              <div>
                <LayerMark origin="experiment">Recorded by the run, word for word</LayerMark>
                <p className="type-small mt-1.5">{item.text}</p>
              </div>
            )}
            {item.dissent && (
              <div>
                <h4 className="label text-foreground">Dissent</h4>
                <p className="type-small mt-1 text-muted-foreground">{item.dissent}</p>
              </div>
            )}
            <Standing item={item} run={run} />
          </div>
        ))}
      </div>
    </DisclosureLine>
  );
}

const Words = ({ value, contested }: { value: EpistemicClass; contested: boolean }) => (
  <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
    <ClassWord value={value} plain />
    {contested && <StatusWord status="contested" />}
  </div>
);

const row = "grid gap-x-10 gap-y-3 border-t border-border py-7 first:border-t-0 first:pt-0 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]";

export function KeyFindings({ sources }: SectionProps) {
  const { digest, run } = useReader();
  const own = run ? keyFindings(run) : [];
  const told = sources[0] === "digest" ? digest!.key_findings : null;
  return (
    <ReaderSection id="findings" origin={told ? "post_hoc_analysis" : "experiment"} layer={told ? RETOLD : "Recorded by the run, word for word"} aside={own.length ? `${plural(own.length, "finding")} on record.` : undefined}>
      <div>
        {told
          ? told.map((item, i) => {
              const items = recordedFindings(item.finding_refs, own);
              return (
                <article key={i} className={row}>
                  <div>
                    <h3 lang={digest!.lang} className="type-section">
                      {item.title}
                    </h3>
                    <Words value={CLASS_OF[item.status_word]} contested={items.some((f) => f.contested)} />
                  </div>
                  <div className="min-w-0">
                    <p lang={digest!.lang}>
                      {item.text}
                      <Cite refs={item.finding_refs} />
                    </p>
                    <Disputed review={item.review} />
                    {run && items.length > 0 && <Recorded items={items} run={run} wording />}
                  </div>
                </article>
              );
            })
          : own.slice(0, SHOWN).map((item) => {
              const [title, rest] = splitLead(item.text);
              // A finding of one sentence with nothing against it has the whole width.
              const alone = !rest && !item.dissent && !against([item]);
              return (
                <article key={item.ref} className={row}>
                  <div className={alone ? "measure md:col-span-2" : undefined}>
                    <h3 className="type-section">
                      {title}
                      {!rest && <Cite refs={[item.ref]} />}
                    </h3>
                    <Words value={item.epistemicClass} contested={item.contested} />
                  </div>
                  {!alone && (
                    <div className="min-w-0">
                      {rest && (
                        <p className="text-muted-foreground">
                          {rest}
                          <Cite refs={[item.ref]} />
                        </p>
                      )}
                      <Recorded items={[item]} run={run!} wording={false} />
                    </div>
                  )}
                </article>
              );
            })}
      </div>
      {own.length > (told ? 0 : SHOWN) && <More href={href("research/argument")}>{told ? `All ${own.length} as the run recorded them` : `See all ${own.length} in Research`}</More>}
    </ReaderSection>
  );
}
