/** The readable chronology. One line per passage; the passage, its source and what the models made of it open below. */
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { ArmScope } from "@/app/arm-context";
import { LayerMark } from "@/components/shared/layer-mark";
import { splitLead } from "@/components/shared/long-text";
import { lineText, Passage } from "@/components/shared/quote";
import { RefLink } from "@/components/shared/ref-link";
import { Button } from "@/components/ui/button";
import type { Origin } from "@/lib/bundle-types";
import { plural } from "@/lib/format";
import { CONFLICT_NOTE } from "@/lib/labels";
import { UndoMark } from "../decision/marks";
import { dayText, howCited, isQuoted, monthsOf, monthText, timeText, type Month, type Reading, type Readings } from "./chronology";
import { sourceNames, type DatedAction } from "./decisions";
import { isoDay, type DatedEntry, type Tension } from "./model";

const PAGE = 60;

function Objects({ title, items, origin }: { title: string; items: Reading[]; origin: Origin }) {
  if (!items.length) return null;
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
        <h4 className="label text-muted-foreground">{title}</h4>
        <LayerMark origin={origin} />
      </div>
      <ul className="space-y-2.5">
        {items.map((reading) => (
          <li key={reading.item.id} className="type-small">
            <RefLink to={reading.item.id} /> {splitLead(reading.item.text)[0]}
            {howCited(reading) && <span className="type-note block text-muted-foreground">Cites it {howCited(reading)}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Item({ item: { entry, at }, readings, primary, onCompare }: { item: Month["items"][number]; readings: Readings | undefined; primary: string | null; onCompare: (tension: Tension) => void }) {
  const [lead, rest] = splitLead(entry.text);
  const time = timeText(entry.sent);
  const { findings = [], hypotheses = [], tensions = [] } = readings ?? {};
  const conflicts = tensions.filter((t) => t.says === "read as conflicting by");
  const certain = findings.filter(({ mark }) => !mark.ambiguous).length;
  const perhaps = findings.length - certain;
  const said = [certain ? `quoted by ${plural(certain, "finding")}` : "", perhaps ? `perhaps quoted by ${plural(perhaps, certain ? "other" : "finding")}` : "", conflicts.length ? "read as conflicting with another passage" : ""].filter(Boolean);
  return (
    <li className="chronicle-item">
      <p className="chronicle-date">
        <span className="text-foreground">{dayText(at)}</span>
        {time && <span className="machine text-faint">{time}</span>}
      </p>
      <span aria-hidden className="chronicle-dot" data-quoted={isQuoted(readings) || undefined} />
      <details className="group disclosure min-w-0" data-passage={entry.id}>
        <summary>
          <span className="min-w-0">
            <span className="measure block text-foreground group-open:text-muted-foreground">
              {lead}
              {rest !== null && (
                <span className="text-faint group-open:hidden">
                  {" "}
                  <span aria-hidden>…</span>
                  <span className="sr-only">The passage goes on.</span>
                </span>
              )}
            </span>
            <span className="type-note mt-0.5 flex flex-wrap gap-x-3 text-faint">
              {entry.thread && <span>{entry.thread}</span>}
              {entry.flags.map((flag) => (
                <span key={flag}>{flag}</span>
              ))}
              {said.length > 0 && <span className="text-muted-foreground">{said.join(", ")}</span>}
            </span>
          </span>
        </summary>
        <div className="mt-3 mb-3 grid max-w-3xl gap-5 pl-4">
          <figure className="overflow-hidden rounded-[10px] border border-border bg-raise">
            <Passage source={entry.document} lines={lineText(entry.first_line, entry.last_line)} text={entry.text} refs={[entry.id]} />
          </figure>
          <Objects title="Findings that quote it" items={findings} origin="experiment" />
          {conflicts.length > 0 && (
            <section className="type-small">
              <h4 className="label mb-2 text-muted-foreground">Read as conflicting</h4>
              <ul className="space-y-2">
                {conflicts.map((t) => (
                  <li key={t.id}>
                    <RefLink to={t.id} /> {splitLead(t.text)[0]}{" "}
                    <Button variant="quiet" size="xs" className="h-auto!" onClick={() => onCompare(t)}>
                      Compare the passages
                    </Button>
                  </li>
                ))}
              </ul>
              <p className="type-note mt-2 text-muted-foreground">{CONFLICT_NOTE}</p>
            </section>
          )}
          <ArmScope arm={primary}>
            <Objects title="Explanations that link to it, for or against" items={hypotheses} origin="post_hoc_analysis" />
          </ArmScope>
        </div>
      </details>
    </li>
  );
}

const MonthBlock = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="chronicle-month">
    <h2 className="chronicle-title">{title}</h2>
    <ol role="list">{children}</ol>
  </section>
);

export function Chronicle({ entries, readings, actions, primary, onCompare, onAction }: { entries: DatedEntry[]; readings: ReadonlyMap<string, Readings>; /** Null: held back, or none has a date. */ actions: DatedAction[] | null; primary: string | null; onCompare: (tension: Tension) => void; onAction: string }) {
  const [shown, setShown] = useState(PAGE);
  const months = useMemo(() => monthsOf(entries.slice(0, shown)), [entries, shown]);
  return (
    <div className="chronicle">
      {!entries.length && <p className="text-muted-foreground">No passage matches these filters.</p>}
      {months.map((month) => (
        <MonthBlock key={month.key} title={monthText(month.key)}>
          {month.items.map((item) => (
            <Fragment key={item.entry.id}>
              {item.quietWeeks > 1 && (
                <li className="chronicle-quiet">
                  <span>{plural(item.quietWeeks, "week")} without a listed passage</span>
                </li>
              )}
              <Item item={item} readings={readings.get(item.entry.id)} primary={primary} onCompare={onCompare} />
            </Fragment>
          ))}
        </MonthBlock>
      ))}
      {entries.length > shown && (
        <Button className="mt-8" variant="secondary" onClick={() => setShown(shown + PAGE)}>
          Show {Math.min(PAGE, entries.length - shown)} more of {entries.length - shown}
        </Button>
      )}
      {actions && actions.length > 0 && entries.length <= shown && (
        <section aria-labelledby="chronicle-next" data-origin="decision_recommendation" className="object mt-14">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 id="chronicle-next" className="type-section">
              Recommended next, by date
            </h2>
            <LayerMark origin="decision_recommendation" />
          </div>
          <ul className="divide-y divide-border">
            {actions.map((a) => (
              <li key={a.id} className="grid gap-x-6 gap-y-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[7rem_minmax(0,1fr)]">
                <span className="machine pt-0.5 text-muted-foreground">{isoDay(a.at)}</span>
                <span>
                  {a.action.text}
                  <span className="type-note mt-1 flex flex-wrap gap-x-4 text-muted-foreground">
                    <UndoMark reversible={a.action.reversible} />
                    <span>From {sourceNames(a.sources)}</span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="type-note mt-4 text-muted-foreground">
            Recommended by models, not things that were done.{" "}
            <a className="link" href={onAction}>
              Open the recommendation
            </a>
          </p>
        </section>
      )}
    </div>
  );
}
