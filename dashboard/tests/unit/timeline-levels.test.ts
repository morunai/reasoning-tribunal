import { describe, expect, it } from "vitest";
import type { Bundle } from "../../src/lib/bundle-types";
import { decisionActions, parseByWhen, sourceNames } from "../../src/views/timeline/decisions";
import { heldBackText, knownBy } from "../../src/views/timeline/known";
import { firstLevel, groupEntries, kindsOf, namedKind, openGroup, periodFor, unitOf } from "../../src/views/timeline/levels";
import { hypothesisTensions, isoDay, parseSent, placeFindings, placeHypotheses, splitByDate, timesOf } from "../../src/views/timeline/model";
import { createResolver } from "../../src/lib/resolver";
import { demo, full } from "../fixtures/bundles";
import { dated, letter } from "./timeline-fixture";

const day = (text: string) => parseSent(text)!;
const placed = (...sent: string[]) => splitByDate(sent.map((s, i) => letter(`E${i}`, s, ""))).dated;
const days = ({ from, to }: { from: number; to: number }) => [isoDay(from), isoDay(to)];

describe("zoom levels", () => {
  it("know the units of the calendar, leap days and ends of years included", () => {
    expect(days(unitOf(day("2020-02-29T23:59"), "months"))).toEqual(["2020-02-01", "2020-02-29"]);
    expect(days(unitOf(day("2019-12-31T10:00"), "months"))).toEqual(["2019-12-01", "2019-12-31"]);
    expect(days(unitOf(day("2020-06-01"), "years"))).toEqual(["2020-01-01", "2020-12-31"]);
  });
  it("count each passage in one group, and draw no empty group", () => {
    const entries = placed("2019-12-31T23:59", "2020-01-01T00:00", "2020-01-31T10:00", "2020-04-02T10:00");
    expect(groupEntries(entries, "months").map((g) => [g.key, g.entries.length])).toEqual([["2019-12", 1], ["2020-01", 2], ["2020-04", 1]]);
    expect(groupEntries(entries, "years").map((g) => [g.key, g.entries.length])).toEqual([["2019", 1], ["2020", 3]]);
    expect(groupEntries([], "years")).toEqual([]);
  });
  it("start with every passage where that can be read", () => {
    const span = (to: string) => ({ from: day("2018-01-01"), to: day(to) });
    expect(firstLevel(60, span("2024-01-01"))).toBe("events");
    expect(firstLevel(61, span("2018-09-01"))).toBe("months");
    expect(firstLevel(61, span("2024-01-01"))).toBe("years");
  });
  it("set a period that fits, inside the bounds", () => {
    const bounds = { from: day("2020-03-10"), to: day("2020-08-05") };
    const period = { from: day("2020-03-20"), to: day("2020-04-02") };
    expect(periodFor("years", period, bounds)).toEqual(bounds);
    expect(days(periodFor("months", period, bounds))).toEqual(["2020-03-10", "2020-04-30"]);
    expect(periodFor("events", period, bounds)).toEqual(period);
  });
  it("open a group one level further in", () => {
    const entries = placed("2020-03-10T10:00", "2020-04-11T10:00", "2021-02-01T10:00");
    const bounds = { from: day("2020-03-10"), to: day("2021-02-01") };
    const year = openGroup(groupEntries(entries, "years")[0]!, "years", bounds);
    expect([year.level, ...days(year.period)]).toEqual(["months", "2020-03-10", "2020-12-31"]);
    const month = openGroup(groupEntries(entries, "months")[1]!, "months", bounds);
    expect([month.level, ...days(month.period)]).toEqual(["events", "2020-04-01", "2020-04-30"]);
  });
});

describe("kinds", () => {
  it("are only those that a header names as a kind", () => {
    expect(namedKind(["edited", "kind self-report"])).toBe("self-report");
    expect(namedKind(["Kind: event"])).toBe("event");
    expect(namedKind(["edited", "first", "unkind words"])).toBeNull();
  });
  it("give one lane each, and one lane for all when nothing names any", () => {
    expect(kindsOf(splitByDate(dated().case.entries).dated)).toEqual([]);
    const entries = [letter("a", "2020-01-01", "", { flags: ["kind event"] }), letter("b", "2020-01-02", ""), letter("c", "2020-01-03", "", { flags: ["kind self-report"] })];
    expect(kindsOf(splitByDate(entries).dated)).toEqual(["event", "self-report", null]);
  });
});

describe("as known on a day", () => {
  const setup = () => {
    const bundle = dated();
    const { dated: entries } = splitByDate(bundle.case.entries);
    const times = timesOf(entries);
    const run = bundle.arms.find((a) => a.id === "D")!.tribunal!;
    const { hypotheses } = bundle.analysis!;
    return {
      entries,
      findings: placeFindings(run, "D", times).placed,
      hypotheses: placeHypotheses(hypotheses, createResolver(bundle), "D", times).placed,
      tensions: hypothesisTensions(hypotheses, times),
    };
  };
  it("changes nothing without a day", () => {
    const all = setup();
    expect(knownBy(all, null)).toEqual({ ...all, hidden: { entries: 0, findings: 0, hypotheses: 0 } });
  });
  it("keeps the whole of that day and hides what is later", () => {
    const known = knownBy(setup(), day("2020-05-20"));
    expect(known.entries.map((e) => e.entry.id)).toEqual(["E0001", "E0002", "E0003"]);
    expect(knownBy(setup(), day("2020-05-19")).entries).toHaveLength(2);
  });
  it("hides what quotes a later passage, also when it quotes earlier ones too", () => {
    const all = setup();
    const known = knownBy(all, day("2020-05-20"));
    // F4 quotes E0002, which is early, and E0004 and E0005, which are not.
    expect(known.findings.map((f) => f.ref)).toEqual(expect.arrayContaining(["F1", "F2"]));
    expect(known.findings.map((f) => f.ref)).not.toContain("F4");
    expect(known.findings.length + known.hidden.findings).toBe(all.findings.length);
    // H1 leads to E0004 through a statement.
    expect(known.hypotheses!.map((h) => h.ref)).not.toContain("H1");
    const cutoff = day("2020-05-20") + 1;
    // Its connector joins two early passages, but goes with it.
    expect(all.tensions.some((t) => t.ref === "H1" && t.last < cutoff)).toBe(true);
    expect(known.tensions.map((t) => t.ref)).not.toContain("H1");
    for (const item of [...known.findings, ...known.hypotheses!, ...known.tensions]) expect(item.last).toBeLessThan(cutoff);
  });
  it("says what is hidden, and that the rest was not written on that day", () => {
    const text = heldBackText(knownBy(setup(), day("2020-05-20")), { actions: 2, undated: 14 }).join(" ");
    expect(text).toContain("Everything sent after this day is hidden: 2 passages.");
    expect(text).toContain("The recommended next actions are hidden too");
    expect(text).toContain("14 passages without a send time");
    expect(text).toContain("were written later, with every passage in view");
    expect(heldBackText(knownBy(setup(), day("2020-06-03")), { actions: 0, undated: 0 })[0]).toBe("No dated passage was sent after this day.");
  });
});

describe("decisions", () => {
  const withDates = (): Bundle => {
    const bundle = full();
    const { decision } = bundle.analysis!;
    decision!.verdict.next_actions[0]!.by_when = "by 2020-06-10";
    decision!.verdicts_by_source[0]!.verdict.next_actions[1]!.by_when = "2020-06-01";
    bundle.decision_study!.arms[0]!.verdict!.next_actions[1]!.by_when = "2020-06-01";
    return bundle;
  };
  it("take a date only when the text is nothing else", () => {
    expect(isoDay(parseByWhen("2020-06-10")!)).toBe("2020-06-10");
    expect(isoDay(parseByWhen(" No later than 2020-06-10. ")!)).toBe("2020-06-10");
    for (const text of [null, "", "Today", "the end of the week", "a week after 2020-06-10", "not before 2020-06-10", "2020-06-10 or 2020-06-11", "2020-02-30"]) expect(parseByWhen(text)).toBeNull();
  });
  it("name every verdict that recommends the same action", () => {
    const { dated: found, undated } = decisionActions(withDates());
    expect(found.map((a) => [isoDay(a.at), sourceNames(a.sources)])).toEqual([["2020-06-01", "S1"], ["2020-06-10", "the verdict of the analysis"]]);
    expect(undated).toBe(2);
  });
  it("are absent where the bundle names no calendar date", () => {
    expect(decisionActions(demo()).dated).toEqual([]);
    expect(decisionActions(demo()).undated).toBeGreaterThan(0);
    expect(decisionActions({ analysis: null, decision_study: null })).toEqual({ dated: [], undated: 0 });
  });
});
