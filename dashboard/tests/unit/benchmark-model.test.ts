import { describe, expect, it } from "vitest";
import type { TribunalRun } from "../../src/lib/bundle-types";
import { aheadOf, changedBy, choiceText, criterionName, groupArms, listed, multiple, multipleText, studySummary, tokenMultiple, triedText } from "../../src/views/benchmark/model";
import { demo, full, stopped } from "../fixtures/bundles";

const run = (id: string, bundle = demo()): TribunalRun => bundle.arms.find((a) => a.id === id)!.tribunal!;
const total = (sum: number | null, reported = 1, of = 1) => ({ sum, reported, of, from: "" });

describe("what a tribunal run changed", () => {
  it("counts what the demonstration records", () => {
    expect(changedBy(run("D"))).toMatchObject({ findings: 21, challenges: 35, standing: 26, revisedStanding: 6, statements: 9, answers: 2, objections: 3, objectionsStanding: 2, remarks: 2 });
    expect(changedBy(run("C"))).toMatchObject({ findings: 17, challenges: 22, statements: 0, answers: 0, objectionsStanding: 2 });
  });
  it("accounts for every challenge, and shows the ways that readers look for even at 0", () => {
    for (const id of ["C", "D"]) {
      const { challenges, outcomes } = changedBy(run(id));
      expect(outcomes.reduce((sum, o) => sum + o.count, 0)).toBe(challenges);
      expect(outcomes.map((o) => o.outcome)).toEqual(expect.arrayContaining(["answered_by_revision", "answered_by_withdrawal", "not_put_to_a_participant", "unanswered"]));
    }
    const d = run("D");
    d.challenges[0]!.outcome = "defended";
    expect(changedBy(d).outcomes).toContainEqual({ outcome: "defended", count: 1 });
  });
  it("counts a statement once, and a challenge taken back not at all", () => {
    const d = run("D");
    d.changes.push({ ...d.changes[0]!, round: 2 }, { ...d.changes[0]!, ref: d.challenges[0]!.ref, concession: "challenge" });
    expect(changedBy(d)).toMatchObject({ statements: 9, answers: 2 });
  });
  it("keeps arms without a record apart from runs without a result", () => {
    const { arms } = demo();
    arms.find((a) => a.id === "C")!.tribunal = null;
    const groups = groupArms(arms);
    expect(groups.single.map((a) => a.id)).toEqual(["A", "B", "E-claude", "E-codex"]);
    expect(groups.tribunal.map((a) => a.id)).toEqual(["D"]);
    expect(groups.empty.map((a) => a.id)).toEqual(["C"]);
  });
});

describe("multiples of arm A", () => {
  it("are plain", () => {
    expect([1, 6, 17.44, 101.53, 0.37, 0.01, 0, null].map(multipleText)).toEqual(["1×", "6×", "17.4×", "102×", "0.4×", "under 0.1×", "0×", "–"]);
    expect([multiple(null, 2), multiple(2, null), multiple(2, 0), multiple(6, 2)]).toEqual([null, null, null, 3]);
  });
  it("say when a sum covers only some attempts", () => {
    expect(tokenMultiple(total(20, 5, 7), total(10))).toEqual({ value: 2, partial: "reported for 5 of 7 attempts" });
    expect(tokenMultiple(total(20), total(10, 1, 2)).partial).toBe("arm A reported for 1 of 2 attempts");
    expect(tokenMultiple(total(20), total(10))).toEqual({ value: 2, partial: null });
    expect(tokenMultiple(total(null, 0, 7), total(10))).toEqual({ value: null, partial: null });
  });
});

describe("the decision study", () => {
  it("says that the methods agree without calling that right", () => {
    const summary = studySummary(demo().decision_study!);
    expect(summary.choices).toEqual([{ option: "O4", arms: ["S1", "S2", "S3"] }]);
    expect(choiceText(summary)).toBe("All three methods came to the same kind of option. That does not show that it is right.");
    expect(summary.conditions).toEqual([{ arm: "S1", ids: [] }, { arm: "S2", ids: [] }, { arm: "S3", ids: ["A1", "A4", "A5", "A6"] }]);
  });
  it("keeps different options and missing verdicts apart, in the order of the study", () => {
    const study = full().decision_study!;
    const summary = studySummary(study);
    expect(summary.choices).toEqual([{ option: "accept", arms: ["S1"] }, { option: "stay", arms: ["S2"] }]);
    expect(choiceText(summary)).toBe("The methods chose different options. One gave no verdict.");
    expect(summary.lists.at(-1)).toEqual({ arm: "S3", reasons: null, reversals: null, actions: null, objections: 2, relevant: 1, unjudged: 1 });
    expect(choiceText(studySummary({ arms: study.arms.slice(1) }))).toBe("Only one of two methods gave a verdict.");
    expect(choiceText(studySummary({ arms: study.arms.slice(2) }))).toBe("No method gave a verdict.");
  });
  it("compares what the reasons cite", () => {
    const study = full().decision_study!;
    study.arms[0]!.verdict!.because.push({ text: "Invented.", refs: ["F2", "F2"] });
    expect(studySummary(study).cited).toEqual({ byAll: ["F6", "offer-letter:3", "OQ1"], onlyBy: [{ arm: "S1", refs: ["F2"] }, { arm: "S2", refs: [] }] });
    expect(studySummary({ arms: study.arms.slice(1) }).cited).toBeNull();
  });
  it("lists names", () => {
    expect([[], ["A"], ["A", "B"], ["A", "B", "C"]].map(listed)).toEqual(["", "A", "A and B", "A, B and C"]);
  });
});

describe("how many ways were tried", () => {
  it("says how many came to an end, and once each only where that is so", () => {
    const { arms } = demo();
    expect(triedText(arms)).toBe("6 ways of asking, tried on the same case, once each. All finished.");
    expect(triedText(stopped().arms)).toBe("6 ways of asking, tried on the same case, once each. 4 finished.");
    expect(triedText([...arms, arms[0]!])).toBe("7 ways of asking, tried on the same case. All finished.");
    expect(triedText([{ status: "failed", base_id: "A" }])).toBe("1 way of asking, tried on the same case, once. None finished.");
  });
});

describe("names", () => {
  it("makes a criterion readable", () => {
    expect(criterionName("evidence_fidelity")).toBe("Evidence fidelity");
  });
});

describe("rewrites and withdrawals", () => {
  it("counts what each statement and answer ended as", () => {
    expect(changedBy(run("D"))).toMatchObject({ rewritten: 11, withdrawn: 0 });
    const d = run("D");
    d.changes.push({ ...d.changes[0]!, round: 2, action: "retracted", concession: "retracted" });
    expect(changedBy(d)).toMatchObject({ rewritten: 10, withdrawn: 1, statements: 9, answers: 2 });
  });
});

describe("where the chamber scored above the others", () => {
  it("counts per assessor and agrees with the notes of the demonstration", () => {
    const ahead = aheadOf(demo().decision_study!)!;
    expect(ahead).toMatchObject({ arm: "S3", others: ["S1", "S2"], counts: [2, 2] });
    expect(ahead.rows.filter((r) => r.above[0]).map((r) => r.criterion)).toEqual(["preference_fidelity", "status_quo_handling"]);
    expect(ahead.rows.filter((r) => r.above[1]).map((r) => r.criterion)).toEqual(["evidence_fidelity", "preference_fidelity"]);
  });
  it("says nothing when a score is missing", () => {
    expect(aheadOf(full().decision_study!)).toBeNull();
    const study = demo().decision_study!;
    study.assessment!.scores!.pop();
    expect(aheadOf(study)).toBeNull();
  });
});
