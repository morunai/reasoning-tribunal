import { describe, expect, it } from "vitest";
import { createResolver } from "../../src/lib/resolver";
import { axisTicks, pack, scale } from "../../src/views/timeline/layout";
import {
  bucketWeeks,
  challengeTensions,
  clampPeriod,
  findGaps,
  hypothesisTensions,
  inPeriod,
  isoDay,
  parseSent,
  placeFindings,
  placeHypotheses,
  shiftPeriod,
  splitByDate,
  tensionLabel,
  tensionPairs,
  timesOf,
  weekStart,
  zoomPeriod,
} from "../../src/views/timeline/model";
import { demo } from "../fixtures/bundles";
import { dated, letter, quote } from "./timeline-fixture";

const day = (text: string) => parseSent(text)!;
const setup = (bundle = dated()) => {
  const split = splitByDate(bundle.case.entries);
  return { bundle, ...split, times: timesOf(split.dated), resolver: createResolver(bundle), run: bundle.arms.find((a) => a.id === "D")!.tribunal! };
};

describe("dates", () => {
  it("reads local time as written, without a zone", () => {
    expect(parseSent("1970-01-02T12:00")).toBe(1.5);
    expect(parseSent("1970-01-02T12:00:00")).toBe(1.5);
    expect(isoDay(day("2020-02-29T23:59"))).toBe("2020-02-29");
  });
  it("refuses what is not a date", () => {
    for (const text of [null, "", "soon", "2021-02-29T10:00", "2020-13-01T10:00", "2020-01-01T24:10"]) expect(parseSent(text)).toBeNull();
  });
  it("keeps undated entries apart and sorts the others", () => {
    const { dated: placed, undated } = splitByDate([letter("b", "2020-01-01T00:00", ""), letter("x", null, ""), letter("a", "2019-12-31T23:59", "")]);
    expect(placed.map((d) => d.entry.id)).toEqual(["a", "b"]);
    expect(undated.map((e) => e.id)).toEqual(["x"]);
    expect(splitByDate(demo().case.entries).dated).toEqual([]);
  });
});

describe("weeks", () => {
  it("start on Monday, also before 1970", () => {
    expect(isoDay(weekStart(day("2020-03-01T18:05")))).toBe("2020-02-24");
    expect(isoDay(weekStart(day("2020-03-02T00:00")))).toBe("2020-03-02");
    expect(isoDay(weekStart(day("1969-12-28T10:00")))).toBe("1969-12-22");
  });
  it("cross the end of a year without splitting", () => {
    const times = ["2019-12-29T10:00", "2019-12-30T10:00", "2020-01-05T23:59", "2020-01-06T00:00"].map(day);
    const weeks = bucketWeeks(times, times[0]!, times.at(-1)!);
    expect(weeks.map((w) => [isoDay(w.start), w.count])).toEqual([["2019-12-23", 1], ["2019-12-30", 2], ["2020-01-06", 1]]);
    expect(findGaps(weeks)).toEqual([]);
  });
  it("cross the end of a month and a leap day", () => {
    const times = ["2020-02-24T00:00", "2020-03-01T23:59"].map(day);
    expect(bucketWeeks(times, times[0]!, times[1]!)).toEqual([{ start: day("2020-02-24"), count: 2 }]);
  });
  it("keep empty weeks and join them to gaps", () => {
    const { dated: placed } = setup();
    const weeks = bucketWeeks(placed.map((d) => d.at), placed[0]!.at, placed.at(-1)!.at);
    expect(weeks.reduce((sum, w) => sum + w.count, 0)).toBe(5);
    expect(findGaps(weeks).map((g) => [isoDay(g.from), isoDay(g.to), g.weeks])).toEqual([
      ["2020-03-02", "2020-03-08", 1],
      ["2020-03-16", "2020-05-17", 9],
      ["2020-05-25", "2020-05-31", 1],
    ]);
  });
});

describe("placing", () => {
  it("puts findings at the dates of the entries they quote", () => {
    const { run, times } = setup();
    const { placed, unplaced } = placeFindings(run, "D", times);
    const at = (ref: string) => placed.find((p) => p.ref === ref)!;
    expect(at("F1")).toMatchObject({ id: "D:F1", days: 2, first: day("2020-03-01T18:05"), last: day("2020-05-20T21:12") });
    expect(at("F2").days).toBe(1);
    expect(at("F4").marks.map((m) => m.entry)).toEqual(["E0002", "E0004", "E0005"]);
    expect(at("F3").marks.every((m) => m.ambiguous)).toBe(true);
    expect(placed.length + unplaced.length).toBe(run.findings.length);
    expect(unplaced).toContain("F6");
  });
  it("prefers a certain citation of an entry to an ambiguous one", () => {
    const { run, times } = setup();
    run.findings[2]!.quotes.push(quote(["E0004"]));
    expect(placeFindings(run, "D", times).placed.find((p) => p.ref === "F3")!.marks.map((m) => m.ambiguous)).toEqual([false, true]);
  });
  it("places a hypothesis directly or through what it links to, never by a rejected link", () => {
    const { bundle, resolver, run, times } = setup();
    const { placed } = placeHypotheses(bundle.analysis!.hypotheses, resolver, "D", times);
    const marks = placed.find((p) => p.ref === "H1")!.marks;
    expect(marks.map((m) => [m.entry, m.via])).toEqual([["E0001", "F1"], ["E0002", null], ["E0003", null], ["E0004", "claude.S1"]]);
    expect(marks.find((m) => m.entry === "E0002")!.side).toBe("for");
    expect(marks.find((m) => m.entry === "E0003")!.side).toBe("both"); // against by itself, in support through F1
    expect(placeFindings(run, "D", times).placed.flatMap((p) => p.marks).every((m) => m.side === undefined)).toBe(true);
    bundle.analysis!.hypotheses[0]!.supporting.forEach((l) => (l.review = { ...l.review, status: "rejected" }));
    expect(placeHypotheses(bundle.analysis!.hypotheses, resolver, "D", times).placed.find((p) => p.ref === "H1")!.marks.map((m) => m.entry)).toEqual(["E0003"]);
  });
});

describe("tensions", () => {
  it("come from challenges filed as contradictory evidence, with the target on the other side", () => {
    const { run, resolver, times } = setup();
    const { tensions, unpaired } = challengeTensions(run, "D", resolver, times);
    expect(tensions.map((t) => [t.id, tensionPairs(t)])).toEqual([[`D:${run.challenges[0]!.ref}`, [["E0004", "E0005"]]]]);
    expect(unpaired).toEqual(expect.arrayContaining([run.challenges[1]!.ref]));
  });
  it("are not read out of other kinds of challenge", () => {
    const { run, resolver, times } = setup();
    run.challenges[0]!.issue = "alternative_explanation";
    expect(challengeTensions(run, "D", resolver, times).tensions).toEqual([]);
  });
  it("leave out ambiguous quotes", () => {
    const { run, resolver, times } = setup();
    run.challenges[0]!.quotes = [quote(["E0005", "E0001"])];
    expect(challengeTensions(run, "D", resolver, times).tensions).toEqual([]);
  });
  it("follow the basis of a target that quotes nothing dated", () => {
    const { run, resolver, times } = setup();
    const statement = run.statements[0]!;
    const premise = run.ledger[0]!;
    statement.quotes = [];
    statement.basis = [premise.ref];
    premise.quotes = [quote(["E0002"])];
    const [found] = challengeTensions(run, "D", resolver, times).tensions;
    expect(tensionPairs(found!)).toEqual([["E0002", "E0004"], ["E0002", "E0005"]]);
    expect(found!.sides[0].marks[0]!.via).toBe(premise.ref);
  });
  it("come from entries linked for and against one hypothesis, unless a link is rejected", () => {
    const { bundle, times } = setup();
    const hypotheses = bundle.analysis!.hypotheses;
    expect(hypothesisTensions(hypotheses, times).map((t) => [t.ref, tensionPairs(t)])).toEqual([["H1", [["E0002", "E0003"]]]]);
    // Nobody read the two as conflicting with each other.
    expect(tensionLabel(hypothesisTensions(hypotheses, times)[0]!)).toMatch(/^cited for and against H1/);
    hypotheses[0]!.supporting.find((l) => l.ref === "E0002")!.review.status = "disputed";
    expect(tensionLabel(hypothesisTensions(hypotheses, times)[0]!)).toBe("cited for and against H1 (disputed link)");
    hypotheses[0]!.counter.at(-1)!.review = { status: "rejected", reviewer_model: "invented-reviewer", note: null };
    expect(hypothesisTensions(hypotheses, times)).toEqual([]);
  });
});

describe("period", () => {
  const bounds = { from: 0, to: 99 };
  it("holds both of its days in full", () => {
    expect([0, 9.99, 10].map((at) => inPeriod(at, { from: 0, to: 9 }))).toEqual([true, true, false]);
  });
  it("zooms and moves inside the bounds", () => {
    expect(zoomPeriod(bounds, 0.5, bounds)).toEqual({ from: 25, to: 74 });
    expect(zoomPeriod({ from: 0, to: 49 }, 2, bounds)).toEqual(bounds);
    expect(zoomPeriod({ from: 5, to: 5 }, 0.5, bounds)).toEqual({ from: 5, to: 5 });
    expect(shiftPeriod({ from: 60, to: 89 }, 1, bounds)).toEqual({ from: 70, to: 99 });
    expect(shiftPeriod({ from: 0, to: 9 }, -1, bounds)).toEqual({ from: 0, to: 9 });
    expect(clampPeriod({ from: -5, to: 200 }, bounds)).toEqual(bounds);
  });
});

describe("drawing", () => {
  it("maps the period onto the plot", () => {
    const x = scale({ from: 10, to: 19 }, 120, 10, 10);
    expect([x(10), x(15), x(20)]).toEqual([10, 60, 110]);
  });
  it("stacks what would overlap", () => {
    expect(pack([{ x0: 0, x1: 10 }, { x0: 5, x1: 15 }, { x0: 12, x1: 20 }], 2)).toEqual({ rows: [0, 1, 0], count: 2 });
    expect(pack([], 2)).toEqual({ rows: [], count: 0 });
  });
  it("chooses ticks of the calendar", () => {
    const ticks = (from: string, to: string, most: number) => axisTicks({ from: day(from), to: day(to) }, most).map((t) => t.label);
    expect(ticks("2019-12-31", "2020-01-02", 5)).toEqual(["2019-12-31", "2020-01-01", "2020-01-02"]);
    expect(ticks("2019-12-28", "2020-01-14", 5)).toEqual(["2019-12-30", "2020-01-06", "2020-01-13"]);
    expect(ticks("2019-11-15", "2020-02-20", 4)).toEqual(["2019-12", "2020-01", "2020-02"]);
    expect(ticks("2018-06-01", "2021-06-01", 4)).toEqual(["2019", "2020", "2021"]);
  });
});
