import { describe, expect, it } from "vitest";
import { citedBy, filterEntries, NO_FILTERS } from "@/lib/evidence";
import { createResolver, tribunalArms } from "@/lib/resolver";
import { armAnswer, conditionLabels, conditionState, evidenceSize, METRICS, outcomeCounts, referenceArm, revisedStanding, scoresDiffer, scoresOf, statusQuoText, studyOptions } from "@/lib/selectors";
import { findObjects } from "@/lib/find";
import { duration, langOf, ratio } from "@/lib/format";
import { demo, full } from "../fixtures/bundles";

const bundle = demo();
const [d, c] = tribunalArms(bundle);
const metric = (id: string) => METRICS.flatMap((g) => g.metrics).find((m) => m.id === id)!;

describe("counts", () => {
  it("keeps question and context apart from documents", () => {
    expect(evidenceSize(bundle.case)).toMatchObject({ passages: { document: 2, context: 9, question: 2 }, documents: 1, documentBytes: 539, dated: 0, first: null });
    expect(evidenceSize(full().case)).toMatchObject({ dated: 3, first: "2020-03-01T18:05", last: "2020-05-20T21:12" });
  });

  it("counts the outcomes of the demonstration", () => {
    expect(d!.id).toBe("D");
    expect(outcomeCounts(d!.tribunal.challenges)).toMatchObject({ answered_by_revision: 15, not_put_to_a_participant: 20, unanswered: 0 });
    expect(outcomeCounts(c!.tribunal.challenges)).toMatchObject({ answered_by_revision: 0, not_put_to_a_participant: 22, unanswered: 0 });
    expect(metric("standing").value(d!.tribunal)).toBe(26);
  });

  it("splits the challenges completely", () => {
    for (const arm of [d!, c!]) {
      const parts = Object.values(outcomeCounts(arm.tribunal.challenges)).reduce((a, b) => a + b, 0);
      expect(parts).toBe(metric("challenges").value(arm.tribunal));
    }
  });

  it("says for every number what it counts and what it does not show", () => {
    for (const m of METRICS.flatMap((g) => g.metrics)) {
      expect(m.counts.length, m.id).toBeGreaterThan(10);
      expect(m.not.length, m.id).toBeGreaterThan(10);
    }
  });
});

describe("arms", () => {
  it("compares with a complete arm A only", () => {
    expect(referenceArm(bundle.arms)?.id).toBe("A");
    expect(referenceArm(bundle.arms.map((arm) => (arm.id === "A" ? { ...arm, status: "failed" as const } : arm)))).toBeNull();
    expect(ratio(264893, 2609)).toBe("101.5×");
    expect(ratio(null, 5)).toBe("–");
    expect(ratio(5, 0)).toBe("–");
  });

  it("says why there is no answer", () => {
    const run = structuredClone(d!);
    run.tribunal.answer.text = null;
    run.tribunal.answer.inconclusive_reason = "Nothing to go on.";
    expect(armAnswer(run)).toEqual({ text: null, reason: "Nothing to go on." });
    run.tribunal.answer.text = "";
    expect(armAnswer(run).reason).toBe("Nothing to go on.");
    const failed = { ...bundle.arms[0]!, status: "failed" as const, output_markdown: null, error: { kind: "timeout", message: "No reply." } };
    expect(armAnswer(failed)).toEqual({ text: null, reason: "timeout: No reply." });
    expect(armAnswer({ ...failed, status: "not_run", error: null }).reason).toMatch(/never ran/);
  });
});

describe("decision study", () => {
  it("falls back to the options and conditions of the analysis", () => {
    const rich = full();
    const options = studyOptions(rich.decision_study!, rich.analysis!.decision);
    expect(options.get("stay")).toEqual({ label: "Stay in Harrowmere", statusQuo: true, findOut: false });
    expect(conditionLabels(rich).get("wants-work")).toBe("She wants the work itself");
    const own = { ...rich.decision_study!, options: [{ id: "x", label: "Own option" }] };
    expect(studyOptions(own, rich.analysis!.decision).get("x")).toEqual({ label: "Own option", statusQuo: null, findOut: null });
  });
});

describe("evidence filters", () => {
  const { case: input } = full();
  const ids = (filters: Partial<typeof NO_FILTERS>, cited: Set<string> | null = null) =>
    filterEntries(input.entries, { ...NO_FILTERS, ...filters }, cited).map((e) => e.id);

  it("filters by text, kind, thread, flag and day", () => {
    expect(ids({})).toHaveLength(16);
    expect(ids({ text: "BEANS" })).toEqual(["E0001"]);
    expect(ids({ kinds: { document: true, context: false, question: false } })).toHaveLength(5);
    expect(ids({ thread: "garden" })).toEqual(["E0001", "E0003"]);
    expect(ids({ flag: "edited" })).toEqual(["E0003"]);
    expect(ids({ from: "2020-03-09", to: "2020-05-20" })).toEqual(["E0002", "E0003"]);
  });

  it("finds what an object or a participant quotes", () => {
    const resolver = createResolver(full());
    expect([...citedBy(resolver, "F6", "C")]).toEqual(["offer-letter:3"]);
    expect([...citedBy(resolver, "D:F1", "C")]).toEqual(["context:7"]);
    expect(citedBy(resolver, "by:claude", "D").size).toBeGreaterThan(5);
    expect(citedBy(resolver, "F99", "D").size).toBe(0);
  });
});

describe("what must not be lost or overstated", () => {
  const { decision_study: study, arms } = demo();
  const assessment = study!.assessment!;

  it("shows every score of every assessor", () => {
    const shown = assessment.rubric.flatMap((r) => study!.arms.flatMap((arm) => scoresOf(assessment, arm.id, r.criterion)));
    expect(shown).toHaveLength(assessment.scores!.length);
    const differing = assessment.rubric.flatMap((r) => study!.arms.filter((arm) => scoresDiffer(scoresOf(assessment, arm.id, r.criterion))));
    expect(differing).toHaveLength(6);
  });

  it("does not read finding out first as a change", () => {
    const at = (statusQuo: boolean | null, findOut: boolean | null) => statusQuoText({ label: "x", statusQuo, findOut });
    expect(at(false, true)).toMatch(/neither the status quo nor a change/);
    expect(at(true, false)).toBe("chooses the option marked as status quo");
    expect(at(false, false)).toBe("chooses an option not marked as status quo");
    expect(at(null, null)).toMatch(/does not mark/);
  });

  it("counts revised challenges that still stand", () => {
    expect(revisedStanding(arms.find((arm) => arm.id === "D")!.tribunal!)).toBe(6);
  });
});

describe("search", () => {
  const objects = createResolver(demo()).all();
  it("drops no kind silently and gives the true total", () => {
    const every = findObjects(objects, "the", Infinity);
    const cut = findObjects(objects, "the", 60);
    expect(cut.total).toBe(every.total);
    expect(cut.shown.length).toBeLessThanOrEqual(60);
    expect(new Set(cut.shown.map((o) => o.kind))).toEqual(new Set(every.shown.map((o) => o.kind)));
    expect(findObjects(objects, "claude.r1.X2").shown[0]!.ref).toBe("claude.r1.X2");
  });
});

it("a condition is open when it leads to an open question, else assumed, and never established", () => {
  const { resolveRef } = createResolver(bundle);
  const states = Object.fromEntries(bundle.analysis!.decision!.assumptions.map((a) => [a.id, conditionState(a, resolveRef)]));
  expect(states).toMatchObject({ A1: "not_established", A4: "assumed", A5: "assumed", A6: "assumed" });
  expect(conditionState({ refs: ["F1"] }, resolveRef)).toBe("assumed");
});

it("writes a duration in one way, and knows Vietnamese by its letters", () => {
  expect([27.1, 59.7, 60, 307, 375.8, 4.25].map(duration)).toEqual(["27 s", "1 min 00 s", "1 min 00 s", "5 min 07 s", "6 min 16 s", "4.3 s"]);
  expect(langOf("Cô ấy chưa biết.")).toBe("vi");
  expect(langOf("Cô ấy chưa biết.".normalize("NFD"))).toBe("vi");
  expect(langOf("A café in Málaga")).toBeUndefined();
});
