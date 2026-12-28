import { describe, expect, it } from "vitest";
import { createResolver } from "../../src/lib/resolver";
import { dayText, howCited, isQuoted, monthsOf, monthText, readingsOf, timeText } from "../../src/views/timeline/chronology";
import { challengeTensions, hypothesisTensions, placeFindings, placeHypotheses, splitByDate, timesOf } from "../../src/views/timeline/model";
import { dated as bundleWithDates } from "./timeline-fixture";

const bundle = bundleWithDates();
const { dated } = splitByDate(bundle.case.entries);
const run = bundle.arms.find((arm) => arm.id === "D")!.tribunal!;
const times = timesOf(dated);
const resolver = createResolver(bundle);
const readings = readingsOf({
  findings: placeFindings(run, "D", times).placed,
  hypotheses: placeHypotheses(bundle.analysis!.hypotheses, resolver, "D", times).placed,
  tensions: [...challengeTensions(run, "D", resolver, times).tensions, ...hypothesisTensions(bundle.analysis!.hypotheses, times)],
});

describe("the readable chronology", () => {
  it("groups by month and names the quiet weeks between passages", () => {
    const months = monthsOf(dated);
    expect(months.map((m) => [m.key, m.items.map((i) => i.entry.id)])).toEqual([
      ["2020-03", ["E0001", "E0002"]],
      ["2020-05", ["E0003"]],
      ["2020-06", ["E0004", "E0005"]],
    ]);
    // Sunday 1 March, Monday 9 March: one whole week lies between them. Then nine up to 20 May.
    expect(months.flatMap((m) => m.items.map((i) => i.quietWeeks))).toEqual([0, 1, 9, 1, 0]);
  });
  it("writes dates in words and never invents a time", () => {
    expect(monthText("2020-03")).toBe("March 2020");
    expect(dayText(dated[0]!.at)).toMatch(/^Sun,? 1 Mar$/);
    expect(timeText("2020-03-01T18:05")).toBe("18:05");
    expect(timeText("2020-03-01")).toBeNull();
  });
  it("tells a certain quotation from one that may mean another place", () => {
    const refs = (id: string, ambiguous: boolean) => readings.get(id)!.findings.filter((f) => f.mark.ambiguous === ambiguous).map((f) => f.item.ref);
    expect(refs("E0004", false)).toEqual(["F4"]);
    expect(refs("E0004", true)).toEqual(["F3"]);
    expect(isQuoted(readings.get("E0004"))).toBe(true);
    const doubtful = { ...readings.get("E0004")!, findings: readings.get("E0004")!.findings.filter((f) => f.mark.ambiguous) };
    expect(isQuoted(doubtful)).toBe(false);
    expect(howCited(doubtful.findings[0]!)).toBe("one of several places where the quoted words occur");
    expect(isQuoted(undefined)).toBe(false);
  });
  it("keeps the side of a hypothesis, and what reads two passages as conflicting", () => {
    const h1 = (id: string) => howCited(readings.get(id)!.hypotheses.find((h) => h.item.ref === "H1")!);
    expect(h1("E0002")).toBe("in support");
    expect(readings.get("E0005")!.tensions.map((t) => t.says)).toEqual(["read as conflicting by"]);
  });
});
