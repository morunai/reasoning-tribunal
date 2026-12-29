/**
 * The lanes on one time axis. Every object is a button, positioned over a drawn axis; each lane is one stop of the Tab
 * key, and the arrow keys move inside it.
 */
import { useEffect, useMemo, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { useMedia } from "@/app/use-media";
import { useBundle } from "@/app/bundle-context";
import { KindGlyph } from "@/components/shared/ref-link";
import { LayerMark } from "@/components/shared/layer-mark";
import { useEvidence } from "@/evidence/evidence-context";
import type { Origin } from "@/lib/bundle-types";
import { plural, sentTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { sourceNames, type DatedAction } from "./decisions";
import { axisTicks, LEFT, pack, RIGHT, scale } from "./layout";
import { groupEntries, namedKind, visibleIn, type Group, type Level } from "./levels";
import { inPeriod, isoDay, tensionLabel, type DatedEntry, type Gap, type Mark, type Period, type Placed, type Tension } from "./model";
import { hatch } from "./strip";
import { useWidth } from "./use-width";

/** The line of each layer in the lanes, where there is no room for its square: solid, dashed, double. */
const RULE: Record<Origin, string> = { experiment: "border-l-2 border-faint", post_hoc_analysis: "border-l-2 border-dashed border-faint", decision_recommendation: "border-l-4 border-double border-faint" };

const HEAD = 42;
const AXIS = 22;
const SPAN_ROW = 28;
const RAIL_ROW = 40;
/** What a reference in front of a span takes besides its letters: glyph, padding and a short lead. */
const CHIP = 32;
/** Rows of labelled passages before the labels are left out. */
const LABELLED_ROWS = 6;
/** The same for years and months, which can do with the number alone. */
const GROUP_ROWS = 3;
const AUTHOR = "What the author wrote";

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
        <h3 className="w-fit max-w-full truncate bg-panel pr-1.5 type-note leading-tight font-semibold">{title}</h3>
        <div className="flex w-fit bg-panel pr-1.5">
          <LayerMark origin={origin} />
        </div>
      </div>
      {note && <span className="mt-0.5 bg-panel pl-1.5 text-right type-note text-muted-foreground max-sm:hidden">{note}</span>}
    </div>
  );
}

const Quiet = ({ children }: { children: ReactNode }) => <p className="type-note px-3 text-muted-foreground">{children}</p>;

export function Lanes({
  entries,
  shown,
  kinds,
  level,
  gaps,
  findings,
  hypotheses,
  heldBack,
  actions,
  tensions,
  period,
  chosen,
  onChoose,
  onGroup,
  onAction,
  arm,
}: {
  /** Dated entries that pass the filters. */
  entries: DatedEntry[];
  /** Their ids. A mark of another entry is drawn faint. */
  shown: ReadonlySet<string>;
  /** The kinds that the input names, one lane each. Empty: one lane for all. */
  kinds: (string | null)[];
  level: Level;
  gaps: Gap[];
  findings: Placed[];
  hypotheses: Placed[] | null;
  /** How many hypotheses "As known on" hides. */
  heldBack: number;
  /** Null: no lane, because the bundle dates no next action or it is held back. */
  actions: DatedAction[] | null;
  tensions: Tension[];
  period: Period;
  chosen: Tension | null;
  onChoose: (tension: Tension) => void;
  onGroup: (group: Group) => void;
  onAction: () => void;
  arm: string | null;
}) {
  const [box, width] = useWidth();
  const { resolver } = useBundle();
  const { open, current } = useEvidence();
  const coarse = useMedia("(pointer: coarse)");
  const [hint, setHint] = useState<Hint | null>(null);
  // What was pointed at may not be drawn any more.
  useEffect(() => setHint(null), [entries, period]);
  const x = scale(period, width);
  const right = width - RIGHT;

  const shelves = useMemo(() => {
    const at = scale(period, width);
    const fit = (time: number, size: number) => {
      const x0 = Math.max(0, Math.min(at(time) - 5, width - size - 4));
      return { x0, x1: x0 + size };
    };
    const arrange = (items: DatedEntry[]) => {
      if (level !== "events") {
        const groups = groupEntries(items, level);
        const full = groups.map((g) => fit(g.first, mono(`${g.key} ${g.entries.length}`) + 20));
        const rows = pack(full, 4);
        if (rows.count <= GROUP_ROWS) return { items, groups, labels: true, boxes: full, ...rows };
        const small = groups.map((g) => fit(g.first, mono(String(g.entries.length)) + 12));
        return { items, groups, labels: false, boxes: small, ...pack(small, 3) };
      }
      const labelled = items.map(({ entry, at: time }) => fit(time, mono(entry.id) + 14));
      const rows = pack(labelled, 4);
      if (rows.count <= LABELLED_ROWS) return { items, groups: null, labels: true, boxes: labelled, ...rows };
      const half = coarse ? 12 : 6;
      const small = items.map(({ at: time }) => ({ x0: at(time) - half, x1: at(time) + half }));
      return { items, groups: null, labels: false, boxes: small, ...pack(small, 1) };
    };
    const visible = visibleIn(entries, period);
    let top = AXIS;
    return (kinds.length ? kinds : [undefined]).map((kind) => {
      const drawn = arrange(kind === undefined ? visible : visible.filter(({ entry }) => namedKind(entry.flags) === kind));
      const row = drawn.labels || drawn.groups ? 28 : coarse ? 26 : 16;
      const height = Math.max(row * Math.max(1, drawn.count), 40) + 8;
      const shelf = { ...drawn, title: kind === undefined ? AUTHOR : `${AUTHOR}: ${kind ?? "no kind named"}`, row, height, top, base: top + HEAD + height };
      top = shelf.base;
      return shelf;
    });
  }, [entries, kinds, level, period, width, coarse]);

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

  const base = shelves.at(-1)!.base;
  const shelfBase = new Map(shelves.flatMap((shelf) => shelf.items.map(({ entry }) => [entry.id, shelf.base] as const)));
  /** Where a line to a passage begins: at the foot of its lane. */
  const footOf = (entry: string) => shelfBase.get(entry) ?? base;
  const railTop = base + 10;
  const readTop = railTop + rails.count * RAIL_ROW + 6;
  const readBody = readTop + HEAD + 4;
  const guessTop = readBody + Math.max(1, read.count) * SPAN_ROW + 10;
  const laterTop = guessTop + HEAD + 4;
  const guessBody = laterTop + laterRails.count * RAIL_ROW;
  const doneTop = guessed ? guessBody + Math.max(1, guessed.count) * SPAN_ROW + 8 : guessTop;
  const doneBody = doneTop + HEAD + 4;
  const due = (actions ?? [])
    .filter((item) => inPeriod(item.at, period))
    .map((item) => {
      const label = isoDay(item.at);
      const size = mono(label) + 16;
      const x0 = Math.max(4, Math.min(x(item.at) - 5, width - size - 4));
      return { item, label, x0, x1: x0 + size };
    });
  const dueRows = pack(due, 4);
  const height = actions ? doneBody + Math.max(1, dueRows.count) * SPAN_ROW + 6 : doneTop;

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
      const colour = on ? "var(--primary-fill)" : "var(--muted-foreground)";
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
            className={cn("absolute top-[3px] left-0 inline-flex h-5 items-center gap-1 rounded-[5px] border bg-raise px-1 font-mono text-[11px] text-foreground group-hover:border-control", on ? "border-primary-fill bg-primary-soft" : "border-border-strong", dashed && "border-dashed")}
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
            <span className={cn("absolute top-0 left-1 inline-flex items-center gap-1.5 bg-panel px-1 text-[11px] leading-[18px] whitespace-nowrap group-hover:text-foreground", on ? "text-foreground" : "text-muted-foreground")}>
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

  const wire = (key: string, at: number, top: number, end: number, style: CSSProperties) => (
    <div key={key} className="pointer-events-none absolute w-px" style={{ left: x(at), top, height: end - top, transformOrigin: "bottom", animation: "wire-down var(--dur-reveal) var(--ease-reveal) backwards", ...style }} />
  );

  return (
    <>
      <div ref={box} className="relative overflow-hidden rounded-t-panel border border-border bg-panel" style={{ height: width ? height : 320 }} onPointerLeave={() => setHint(null)}>
        {width > 0 && (
          <>
            <div aria-hidden>
              {gaps.map((gap) => {
                const [from, to] = [Math.max(gap.from, period.from), Math.min(gap.to + 1, period.to + 1)];
                if (from >= to) return null;
                const size = x(to) - x(from);
                // Narrower than the pattern it would be a grey bar, which says nothing. The strip below has all of them.
                if (size < 12) return null;
                return (
                  <div key={gap.from} className="absolute overflow-hidden border-x border-border" style={{ left: x(from), width: size, top: AXIS + HEAD, height: base - AXIS - HEAD, background: hatch }}>
                    {size > 150 && <span className="absolute top-1 left-1/2 -translate-x-1/2 bg-panel px-1.5 text-[11px] whitespace-nowrap text-muted-foreground">none shown, {plural(gap.weeks, "week")}</span>}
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
              {shelves.map((shelf) => (
                <div key={shelf.title} className="absolute inset-x-0 border-t border-border-strong" style={{ top: shelf.base }} />
              ))}
              <div className="absolute inset-x-0 border-t border-border" style={{ top: readTop }} />
              {guessed && <div className="absolute inset-x-0 border-t border-border" style={{ top: guessTop }} />}
              {actions && <div className="absolute inset-x-0 border-t border-border" style={{ top: doneTop }} />}
              {/* The rule of each layer. */}
              <div className={cn("absolute left-0", RULE.experiment)} style={{ top: AXIS, height: guessTop - AXIS }} />
              {guessed && <div className={cn("absolute left-0", RULE.post_hoc_analysis)} style={{ top: guessTop, height: doneTop - guessTop }} />}
              {actions && <div className={cn("absolute left-0", RULE.decision_recommendation)} style={{ top: doneTop, height: height - doneTop }} />}

              {/* Connectors between passages are neutral: one style for every source, no direction. */}
              {rails.lines.flatMap((l) =>
                l.inside.map((m, i) => (
                  <div
                    key={`${l.item.id}-${i}`}
                    className={cn("absolute border-l", l === rail ? "border-foreground" : "border-border-strong")}
                    style={{ left: x(m.at), top: footOf(m.entry), height: railTop + l.row * RAIL_ROW + 28 - footOf(m.entry) }}
                  />
                )),
              )}
              {/* Those of the hypotheses reach down only while they are compared, because they would cross the findings. */}
              {laterRail?.inside.map((m, i) => (
                <div key={i} className="absolute border-l border-dashed border-foreground" style={{ left: x(m.at), top: footOf(m.entry), height: laterTop + laterRail.row * RAIL_ROW + 28 - footOf(m.entry) }} />
              ))}
              {selected && selected.inside.map((m) => wire(`${selected.item.id}-${m.entry}`, m.at, footOf(m.entry), selected.y, { background: "var(--primary-fill)" }))}
              {shelves.flatMap((shelf) =>
                shelf.groups
                  ? // From the first to the last passage of the group, on the ground of the lane.
                    shelf.groups.map((group) => (
                      <div
                        key={`${shelf.title}-${group.key}`}
                        className="absolute h-[3px]"
                        style={{ left: x(group.first) - 1, width: Math.max(3, x(group.last) - x(group.first) + 2), top: shelf.base - 3, background: group.entries.some((e) => lit.has(e.entry.id)) ? "var(--primary-fill)" : "var(--border-strong)" }}
                      />
                    ))
                  : shelf.items.map(({ entry, at }, i) => {
                      const high = (shelf.rows[i]! + 1) * shelf.row - 10;
                      return <div key={entry.id} className="absolute w-px" style={{ left: x(at), top: shelf.base - high, height: high, background: lit.has(entry.id) ? "var(--primary-fill)" : "var(--border-strong)" }} />;
                    }),
              )}
            </div>

            {shelves.map((shelf, n) => (
              <div key={shelf.title} className="contents">
                <LaneHead title={shelf.title} origin="experiment" top={shelf.top} note={n ? undefined : "as it stands in the input; the bundle does not record who wrote a passage"} />
                <Lane label={shelf.title} top={shelf.top + HEAD} height={shelf.height}>
                  {!shelf.items.length ? (
                    <Quiet>No passage in this period matches the filters.</Quiet>
                  ) : shelf.groups ? (
                    shelf.groups.map((group, i) => {
                      const place = shelf.boxes[i]!;
                      const size = plural(group.entries.length, "passage");
                      const bright = group.entries.some((e) => lit.has(e.entry.id) || e.entry.id === current?.id);
                      return (
                        <button
                          key={group.key}
                          type="button"
                          data-item={`group:${group.key}`}
                          aria-label={`${size} sent in ${group.key}. Show this ${level === "years" ? "year by month" : "month by passage"}.`}
                          onClick={() => onGroup(group)}
                          {...hints({ ref: group.key, when: size, text: `Select it to show this ${level === "years" ? "year by month" : "month by passage"}.` })}
                          className={cn("absolute inline-flex items-center justify-center gap-2 rounded-[5px] border bg-raise font-mono text-[11px] whitespace-nowrap text-muted-foreground hover:border-control", bright ? "border-primary-fill bg-accent" : "border-border-strong")}
                          style={{ left: place.x0, width: place.x1 - place.x0, height: shelf.row - 6, top: shelf.height - (shelf.rows[i]! + 1) * shelf.row - 2 }}
                        >
                          {shelf.labels && <span>{group.key}</span>}
                          <span className="font-semibold text-foreground">{group.entries.length}</span>
                        </button>
                      );
                    })
                  ) : (
                    shelf.items.map(({ entry, at }, i) => {
                      const place = shelf.boxes[i]!;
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
                          className={cn("absolute", shelf.labels ? "rounded-[5px] border bg-raise font-mono text-[11px] text-foreground hover:border-control" : "flex items-center justify-center", shelf.labels && (bright ? "border-primary-fill bg-accent" : "border-border-strong"))}
                          style={{ left: place.x0, width: place.x1 - place.x0, height: shelf.row - (shelf.labels ? 6 : 2), top: shelf.height - (shelf.rows[i]! + 1) * shelf.row - 2 }}
                        >
                          {shelf.labels ? entry.id : <span className={cn("size-[9px] rounded-full border", bright ? "border-primary-fill bg-primary-fill" : "border-muted-foreground bg-background", on && "outline-2 outline-offset-2 outline-primary")} />}
                          {shelf.labels && <span aria-hidden className="absolute -bottom-[3px] size-[5px] rounded-full bg-foreground" style={{ left: x(at) - place.x0 - 3 }} />}
                        </button>
                      );
                    })
                  )}
                </Lane>
              </div>
            ))}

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
                  {guessed.lines.length ? spanButtons(guessed, true) : <Quiet>{heldBack ? "Hypotheses that link to a later passage are hidden." : "No hypothesis links to a passage shown in this period."}</Quiet>}
                </Lane>
              </>
            )}

            {actions && (
              <>
                <LaneHead title="Decisions" origin="decision_recommendation" top={doneTop} note="recommended next actions that name a calendar date, at that date" />
                <Lane label="Decisions" top={doneBody} height={Math.max(1, dueRows.count) * SPAN_ROW}>
                  {due.length ? (
                    due.map(({ item, label, x0, x1 }, i) => (
                      <button
                        key={item.id}
                        type="button"
                        data-item={item.id}
                        aria-label={`Recommended next action, when: ${item.action.by_when}. ${item.action.text} From ${sourceNames(item.sources)}. Open the recommendation.`}
                        onClick={onAction}
                        {...hints({ ref: label, when: `written as "${item.action.by_when}"; recommended by ${sourceNames(item.sources)}; ${item.action.reversible ? "can be undone" : "cannot be undone"}`, text: item.action.text })}
                        className="absolute h-[22px] rounded-[5px] border-[3px] border-double border-control bg-background font-mono text-[11px] whitespace-nowrap hover:bg-accent"
                        style={{ left: x0, width: x1 - x0, top: dueRows.rows[i]! * SPAN_ROW + 3 }}
                      >
                        {label}
                      </button>
                    ))
                  ) : (
                    <Quiet>No recommended next action has its date in this period.</Quiet>
                  )}
                </Lane>
              </>
            )}
          </>
        )}
      </div>
      {/* The buttons carry the same text as their names, so this line is for the eye only. */}
      <div aria-hidden className="no-print flex h-[4.6rem] flex-col rounded-b-panel border border-t-0 border-border bg-raise px-4 py-2.5 type-note">
        {hint ? (
          <>
            <p className="truncate">
              <span className="machine text-strong">{hint.ref}</span> <span className="text-muted-foreground">{hint.when}</span>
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
