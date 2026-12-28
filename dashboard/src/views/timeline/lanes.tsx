/**
 * The lanes on one time axis. Every object is a button, positioned over a drawn axis; each lane is one stop of the Tab
 * key, and the arrow keys move inside it.
 */
import { useEffect, useMemo, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { useMedia } from "@/app/use-media";
import { useBundle } from "@/app/bundle-context";
import { KindGlyph } from "@/components/shared/ref-link";
import { OriginTag } from "@/components/shared/origin";
import { useInspector } from "@/inspector/inspector-context";
import type { Origin } from "@/lib/bundle-types";
import { plural, sentTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { axisTicks, LEFT, pack, RIGHT, scale } from "./layout";
import { inPeriod, isoDay, tensionLabel, type DatedEntry, type Gap, type Mark, type Period, type Placed, type Tension } from "./model";
import { hatch } from "./strip";
import { useWidth } from "./use-width";

const HEAD = 42;
const AXIS = 22;
const SPAN_ROW = 28;
const RAIL_ROW = 40;
/** What a reference in front of a span takes besides its letters: glyph, padding and a short lead. */
const CHIP = 32;
/** Rows of labelled passages before the labels are left out. */
const LABELLED_ROWS = 6;

const SIDES = { for: "in support", against: "against", both: "in support and against" } as const;

const mono = (text: string) => text.length * 7.3;

export interface Hint {
  ref: string;
  when: string;
  text: string;
}

/** One stop for the Tab key; arrows, Home and End move between the buttons in the order of time. */
function Lane({ label, top, height, children }: { label: string; top: number; height: number; children: ReactNode }) {
  const [at, setAt] = useState<string | null>(null);
  const buttons = (lane: Element) => [...lane.querySelectorAll<HTMLButtonElement>("button[data-item]")];
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = buttons(event.currentTarget);
    const now = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowRight: now + 1, ArrowDown: now + 1, ArrowLeft: now - 1, ArrowUp: now - 1, Home: 0, End: items.length - 1 }[event.key];
    if (next === undefined || now < 0) return;
    event.preventDefault();
    items[Math.min(items.length - 1, Math.max(0, next))]?.focus();
  };
  const onFocus = (event: FocusEvent<HTMLDivElement>) => setAt((event.target as HTMLElement).dataset.item ?? null);
  return (
    <div
      role="group"
      aria-label={`${label}. Arrow keys move along the time axis.`}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      ref={(lane) => {
        // Exactly one button is in the tab order: the last one used, or the first when that one is not drawn any more.
        if (!lane) return;
        const items = buttons(lane);
        const stop = items.find((item) => item.dataset.item === at) ?? items[0];
        for (const item of items) item.tabIndex = item === stop ? 0 : -1;
      }}
      className="absolute inset-x-0"
      style={{ top, height }}
    >
      {children}
    </div>
  );
}

function LaneHead({ title, origin, top, note }: { title: string; origin: Origin; top: number; note?: string }) {
  return (
    <div className="absolute inset-x-0 flex items-start justify-between gap-3 px-3 pt-1.5" style={{ top, height: HEAD }}>
      <div className="min-w-0">
        {/* The ground keeps the lines of the axis out of the letters. */}
        <h3 className="w-fit max-w-full truncate bg-panel pr-1.5 text-[13px] leading-tight font-semibold">{title}</h3>
        <div className="flex w-fit bg-panel pr-1.5">
          <OriginTag origin={origin} />
        </div>
      </div>
      {note && <span className="mt-0.5 bg-panel pl-1.5 text-right text-[12px] text-muted-foreground max-sm:hidden">{note}</span>}
    </div>
  );
}

const Quiet = ({ children }: { children: ReactNode }) => <p className="px-3 text-[12.5px] text-muted-foreground">{children}</p>;

export function Lanes({
  entries,
  shown,
  gaps,
  findings,
  hypotheses,
  tensions,
  period,
  chosen,
  onChoose,
  arm,
}: {
  /** Dated entries that pass the filters. */
  entries: DatedEntry[];
  /** Their ids. A mark of another entry is drawn faint. */
  shown: ReadonlySet<string>;
  gaps: Gap[];
  findings: Placed[];
  hypotheses: Placed[] | null;
  tensions: Tension[];
  period: Period;
  chosen: Tension | null;
  onChoose: (tension: Tension) => void;
  arm: string | null;
}) {
  const [box, width] = useWidth();
  const { resolver } = useBundle();
  const { open, current } = useInspector();
  const coarse = useMedia("(pointer: coarse)");
  const [hint, setHint] = useState<Hint | null>(null);
  // What was pointed at may not be drawn any more.
  useEffect(() => setHint(null), [entries, period]);
  const x = scale(period, width);
  const right = width - RIGHT;

  const visible = useMemo(() => entries.filter((e) => inPeriod(e.at, period)), [entries, period]);
  const drawn = useMemo(() => {
    const at = scale(period, width);
    const labelled = visible.map(({ entry, at: time }) => {
      const size = mono(entry.id) + 14;
      const x0 = Math.max(0, Math.min(at(time) - 5, width - size - 4));
      return { x0, x1: x0 + size };
    });
    const rows = pack(labelled, 4);
    if (rows.count <= LABELLED_ROWS) return { labels: true, boxes: labelled, ...rows };
    const half = coarse ? 12 : 6;
    const small = visible.map(({ at: time }) => ({ x0: at(time) - half, x1: at(time) + half }));
    return { labels: false, boxes: small, ...pack(small, 1) };
  }, [visible, period, width, coarse]);

  /** Marks inside the period and the ends of the line, which run to the edge when cited dates lie outside. */
  const line = (marks: Mark[], first: number, last: number) => ({
    inside: marks.filter((m) => inPeriod(m.at, period)),
    x0: first < period.from ? LEFT : x(first),
    x1: last >= period.to + 1 ? right : x(last),
    before: first < period.from,
    after: last >= period.to + 1,
  });
  const spans = (items: Placed[]) => {
    const lines = items.map((item) => ({ item, ...line(item.marks, item.first, item.last) })).filter((l) => l.inside.length);
    const { rows, count } = pack(lines.map((l) => ({ x0: l.x0 - mono(l.item.ref) - CHIP - 2, x1: l.x1 + 6 })), 6);
    return { lines: lines.map((l, i) => ({ ...l, row: rows[i]! })), count };
  };
  const railsOf = (origin: "run" | "later") => {
    const lines = tensions
      .filter((item) => (item.origin === "experiment") === (origin === "run"))
      .map((item) => {
        const l = line(item.sides.flatMap((s) => s.marks), item.first, item.last);
        const size = mono(tensionLabel(item)) + 24;
        const start = Math.max(4, Math.min(l.x0 - 6, width - size - 4));
        return { item, ...l, start, end: Math.max(l.x1 + 6, start + size) };
      })
      .filter((l) => l.inside.length);
    const { rows, count } = pack(lines.map((l) => ({ x0: l.start, x1: l.end })), 8);
    return { lines: lines.map((l, i) => ({ ...l, row: rows[i]! })), count };
  };
  const rails = railsOf("run");
  // What a hypothesis cites on two sides belongs to the layer of the hypotheses, not to the record.
  const laterRails = railsOf("later");
  const read = spans(findings);
  const guessed = hypotheses && spans(hypotheses);

  const entryRow = drawn.labels ? 28 : coarse ? 26 : 16;
  const shelf = Math.max(entryRow * Math.max(1, drawn.count), 40) + 8;
  const base = AXIS + HEAD + shelf;
  const railTop = base + 10;
  const readTop = railTop + rails.count * RAIL_ROW + 6;
  const readBody = readTop + HEAD + 4;
  const guessTop = readBody + Math.max(1, read.count) * SPAN_ROW + 10;
  const laterTop = guessTop + HEAD + 4;
  const guessBody = laterTop + laterRails.count * RAIL_ROW;
  const height = guessed ? guessBody + Math.max(1, guessed.count) * SPAN_ROW + 8 : guessTop;

  // Lines from the selected object to its exhibits.
  const selected = [...read.lines.map((l) => ({ ...l, y: readBody + l.row * SPAN_ROW + 14 })), ...(guessed?.lines ?? []).map((l) => ({ ...l, y: guessBody + l.row * SPAN_ROW + 14 }))].find(
    (l) => l.item.id === current?.id,
  );
  const rail = rails.lines.find((l) => l.item.id === chosen?.id);
  const laterRail = laterRails.lines.find((l) => l.item.id === chosen?.id);
  const lit = new Set([...(selected?.item.marks ?? []), ...(chosen?.sides.flatMap((s) => s.marks) ?? [])].map((m) => m.entry));

  const hints = (next: Hint) => ({ onPointerEnter: () => setHint(next), onFocus: () => setHint(next) });
  const dates = (marks: Mark[]) => marks.map((m) => `${isoDay(m.at)} ${m.entry}${m.side ? `, cited ${SIDES[m.side]}` : ""}${m.ambiguous ? " (one of several places)" : ""}${m.via ? ` (through ${m.via})` : ""}`).join("; ");

  const spanButtons = (set: typeof read, dashed: boolean) =>
    set.lines.map(({ item, inside, x0, x1, before, after, row }) => {
      const target = resolver.resolveRef(item.id);
      const start = x0 - mono(item.ref) - CHIP;
      const on = current?.id === item.id;
      const colour = `var(--origin-${item.origin})`;
      const when = `${plural(item.days, "date")}: ${dates(item.marks)}`;
      return (
        <button
          key={item.id}
          type="button"
          data-item={item.id}
          aria-pressed={on}
          aria-label={`${dashed ? "Hypothesis" : "Finding"} ${item.ref}, cites passages sent on ${when}. ${item.text}`}
          onClick={() => open(item.id)}
          {...hints({ ref: item.ref, when: `cites passages of ${when}`, text: item.text })}
          className="group absolute h-[26px] outline-offset-0"
          style={{ left: start, width: x1 - start + 7, top: row * SPAN_ROW + 1 }}
        >
          <span
            className={cn("absolute top-[3px] left-0 inline-flex h-5 items-center gap-1 border bg-background px-1 font-mono text-[12px] text-primary group-hover:border-primary", on ? "border-primary bg-accent" : "border-border", dashed && "border-dashed")}
            style={dashed ? { color: colour, borderColor: colour } : undefined}
          >
            {target && <KindGlyph target={target} />}
            {item.ref}
          </span>
          <span aria-hidden className={cn("absolute top-[13px] border-t", (dashed || on) && "border-t-[1.5px]", dashed && "border-dashed")} style={{ left: x0 - start - 5, width: x1 - x0 + 5, borderColor: colour }} />
          {before && <span aria-hidden className="absolute top-[7px] font-mono text-[11px] leading-[13px]" style={{ left: x0 - start - 4, color: colour, background: "var(--panel)" }}>‹</span>}
          {after && <span aria-hidden className="absolute top-[7px] font-mono text-[11px] leading-[13px]" style={{ left: x1 - start - 2, color: colour, background: "var(--panel)" }}>›</span>}
          {inside.map((m) => {
            const filled = !(m.ambiguous || m.via || !shown.has(m.entry));
            const opacity = shown.has(m.entry) ? 1 : 0.45;
            // Against: two thin bars, as in the other views of the hypotheses. Both: a block between them.
            return m.side === "against" || m.side === "both" ? (
              <span key={m.entry} aria-hidden className="absolute top-[7px] h-[13px] w-[8px] border-x-[1.5px]" style={{ left: x(m.at) - start - 4, borderColor: colour, background: "var(--panel)", opacity }}>
                {m.side === "both" && <span className="absolute inset-y-[3px] inset-x-px border" style={{ borderColor: colour, background: filled ? colour : undefined }} />}
                {m.side === "against" && !filled && <span className="absolute inset-x-0 top-[6px] border-t border-dotted" style={{ borderColor: colour }} />}
              </span>
            ) : (
              <span key={m.entry} aria-hidden className={cn("absolute border", dashed ? "top-[10px] h-[7px] w-[7px]" : "top-[8px] h-[11px] w-[3px]")} style={{ left: x(m.at) - start - (dashed ? 3.5 : 1.5), borderColor: colour, background: filled ? colour : "var(--panel)", opacity }} />
            );
          })}
        </button>
      );
    });

  const railLane = (set: typeof rails, top: number, label: string) => (
    <Lane label={label} top={top} height={set.count * RAIL_ROW}>
      {set.lines.map(({ item, x0, x1, before, after, start, end, row }) => {
        const on = chosen?.id === item.id;
        const [a, b] = item.sides;
        const names = `${a.marks.map((m) => m.entry).join(", ")} and ${b.marks.map((m) => m.entry).join(", ")}`;
        return (
          <button
            key={item.id}
            type="button"
            data-item={item.id}
            aria-pressed={on}
            aria-label={`${names}, ${tensionLabel(item)}. Compare them.`}
            onClick={() => onChoose(item)}
            {...hints({ ref: item.ref, when: `${names}, ${tensionLabel(item)}`, text: item.text })}
            className="group absolute h-9 text-left outline-offset-0"
            style={{ left: start, width: end - start, top: row * RAIL_ROW }}
          >
            <span className={cn("absolute top-0 left-1 inline-flex items-center gap-1.5 bg-panel px-1 font-mono text-[11.5px] leading-[18px] whitespace-nowrap group-hover:text-foreground", on ? "text-foreground" : "text-muted-foreground")}>
              <span aria-hidden className={cn("h-2 w-2.5 border-x border-b border-current", item.origin !== "experiment" && "border-dashed")} />
              {tensionLabel(item)}
            </span>
            <span aria-hidden className={cn("absolute top-[27px] h-[3px] border-y", on ? "border-foreground" : "border-border-strong group-hover:border-foreground")} style={{ left: x0 - start, width: Math.max(1, x1 - x0) }} />
            {before && <span aria-hidden className="absolute top-[21px] bg-panel font-mono text-[11px] leading-[14px] text-muted-foreground" style={{ left: x0 - start - 2 }}>‹</span>}
            {after && <span aria-hidden className="absolute top-[21px] bg-panel font-mono text-[11px] leading-[14px] text-muted-foreground" style={{ left: x1 - start - 5 }}>›</span>}
            {item.sides.flatMap((side, s) =>
              side.marks
                .filter((m) => inPeriod(m.at, period))
                .map((m) => (
                  <span
                    key={m.entry}
                    aria-hidden
                    className={cn("absolute top-6 size-[9px] border-[1.5px]", on ? "border-foreground" : "border-muted-foreground", s === 0 ? "bg-panel" : on ? "bg-foreground" : "bg-muted-foreground")}
                    style={{ left: x(m.at) - start - 4, opacity: shown.has(m.entry) ? 1 : 0.45 }}
                  />
                )),
            )}
          </button>
        );
      })}
    </Lane>
  );

  const wire = (key: string, at: number, from: number, style: CSSProperties) => (
    <div key={key} className="pointer-events-none absolute w-px" style={{ left: x(at), top: base, height: from - base, transformOrigin: "bottom", animation: "wire-down var(--dur-reveal) var(--ease-reveal) backwards", ...style }} />
  );

  return (
    <>
      <div ref={box} className="dot-grid relative overflow-hidden border border-border bg-panel" style={{ height: width ? height : 320 }} onPointerLeave={() => setHint(null)}>
        {width > 0 && (
          <>
            <div aria-hidden>
              {gaps.map((gap) => {
                const [from, to] = [Math.max(gap.from, period.from), Math.min(gap.to + 1, period.to + 1)];
                if (from >= to) return null;
                const size = x(to) - x(from);
                return (
                  <div key={gap.from} className="absolute overflow-hidden border-x border-border" style={{ left: x(from), width: size, top: AXIS + HEAD, height: shelf, background: hatch }}>
                    {size > 150 && <span className="absolute top-1 left-1/2 -translate-x-1/2 bg-panel px-1.5 text-[11.5px] whitespace-nowrap text-muted-foreground">none shown, {plural(gap.weeks, "week")}</span>}
                  </div>
                );
              })}
              {axisTicks(period, (width - LEFT) / 84).map(({ at, label }) => (
                <div key={at}>
                  <div className="absolute border-l border-border" style={{ left: x(at), top: AXIS, height: height - AXIS }} />
                  <span className="absolute top-[3px] font-mono text-[11px] whitespace-nowrap text-muted-foreground" style={{ left: Math.min(x(at) - 2, width - mono(label)) }}>
                    {label}
                  </span>
                </div>
              ))}
              <div className="absolute inset-x-0 border-t border-border-strong" style={{ top: AXIS }} />
              <div className="absolute inset-x-0 border-t border-border-strong" style={{ top: base }} />
              <div className="absolute inset-x-0 border-t border-border" style={{ top: readTop }} />
              {guessed && <div className="absolute inset-x-0 border-t border-border" style={{ top: guessTop }} />}
              {/* The rule of each layer. */}
              <div data-origin="experiment" className="origin absolute left-0" style={{ top: AXIS, height: (guessed ? guessTop : height) - AXIS }} />
              {guessed && <div data-origin="post_hoc_analysis" className="origin absolute left-0" style={{ top: guessTop, height: height - guessTop }} />}

              {/* Connectors between passages are neutral: one style for every source, no direction. */}
              {rails.lines.flatMap((l) =>
                l.inside.map((m, i) => (
                  <div
                    key={`${l.item.id}-${i}`}
                    className={cn("absolute border-l", l === rail ? "border-foreground" : "border-border-strong")}
                    style={{ left: x(m.at), top: base, height: railTop + l.row * RAIL_ROW + 28 - base }}
                  />
                )),
              )}
              {/* Those of the hypotheses reach down only while they are compared, because they would cross the findings. */}
              {laterRail?.inside.map((m, i) => (
                <div key={i} className="absolute border-l border-dashed border-foreground" style={{ left: x(m.at), top: base, height: laterTop + laterRail.row * RAIL_ROW + 28 - base }} />
              ))}
              {selected && selected.inside.map((m) => wire(`${selected.item.id}-${m.entry}`, m.at, selected.y, { background: `var(--origin-${selected.item.origin})` }))}
              {visible.map(({ entry, at }, i) => (
                <div
                  key={entry.id}
                  className="absolute w-px"
                  style={{ left: x(at), top: base - (drawn.rows[i]! + 1) * entryRow + 10, height: (drawn.rows[i]! + 1) * entryRow - 10, background: lit.has(entry.id) ? "var(--primary)" : "var(--border-strong)" }}
                />
              ))}
            </div>

            <LaneHead title="What the author wrote" origin="experiment" top={AXIS} note="as it stands in the input; the bundle does not record who wrote a passage" />
            <Lane label="What the author wrote" top={AXIS + HEAD} height={shelf}>
              {visible.length ? (
                visible.map(({ entry, at }, i) => {
                  const place = drawn.boxes[i]!;
                  const on = current?.id === entry.id;
                  const bright = on || lit.has(entry.id);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      data-item={entry.id}
                      aria-pressed={on}
                      aria-label={`Passage ${entry.id}, sent ${sentTime(entry.sent)}${entry.thread ? `, thread ${entry.thread}` : ""}. ${entry.text}`}
                      onClick={() => open(entry.id)}
                      {...hints({ ref: entry.id, when: [sentTime(entry.sent), entry.thread, ...entry.flags].filter(Boolean).join(", "), text: entry.text })}
                      className={cn("absolute", on && drawn.labels && "brackets", drawn.labels ? "border bg-background font-mono text-[12px] text-primary hover:border-primary" : "flex items-center justify-center", drawn.labels && (bright ? "border-primary bg-accent" : "border-border-strong"))}
                      style={{ left: place.x0, width: place.x1 - place.x0, height: entryRow - (drawn.labels ? 6 : 2), top: shelf - (drawn.rows[i]! + 1) * entryRow - 2 }}
                    >
                      {drawn.labels ? entry.id : <span className={cn("size-[9px] border border-primary", bright ? "bg-primary" : "bg-background", on && "outline-2 outline-offset-2 outline-primary")} />}
                      {drawn.labels && <span aria-hidden className="absolute -bottom-[3px] size-[5px] bg-primary" style={{ left: x(at) - place.x0 - 3 }} />}
                    </button>
                  );
                })
              ) : (
                <Quiet>No passage in this period matches the filters.</Quiet>
              )}
            </Lane>

            {rails.lines.length > 0 && railLane(rails, railTop, "Passages read as conflicting")}

            <LaneHead title="What the models made of it" origin="experiment" top={readTop} note={arm ? `findings of run ${arm}, at the dates of what they quote` : undefined} />
            <Lane label="What the models made of it" top={readBody} height={Math.max(1, read.count) * SPAN_ROW}>
              {read.lines.length ? spanButtons(read, false) : <Quiet>{arm ? "No finding quotes a passage shown in this period." : "This bundle has no tribunal run with a result."}</Quiet>}
            </Lane>

            {guessed && (
              <>
                <LaneHead title="Candidate explanations" origin="post_hoc_analysis" top={guessTop} note="hypotheses, at the dates of what they link to; square: in support, two bars: against" />
                {laterRails.lines.length > 0 && railLane(laterRails, laterTop, "Passages cited for and against one explanation")}
                <Lane label="Candidate explanations" top={guessBody} height={Math.max(1, guessed.count) * SPAN_ROW}>
                  {guessed.lines.length ? spanButtons(guessed, true) : <Quiet>No hypothesis links to a passage shown in this period.</Quiet>}
                </Lane>
              </>
            )}
          </>
        )}
      </div>
      {/* The buttons carry the same text as their names, so this line is for the eye only. */}
      <div aria-hidden className="no-print flex h-[4.6rem] flex-col border border-t-0 border-border bg-background px-3 py-2 text-[13px]">
        {hint ? (
          <>
            <p className="truncate">
              <span className="font-mono text-[12px] text-primary">{hint.ref}</span> <span className="text-[12px] text-muted-foreground">{hint.when}</span>
            </p>
            <p className="mt-0.5 line-clamp-2">{hint.text}</p>
          </>
        ) : (
          <p className="text-muted-foreground">Point at a mark or move to it with the keyboard to read it here. Select it to open it.</p>
        )}
      </div>
    </>
  );
}
