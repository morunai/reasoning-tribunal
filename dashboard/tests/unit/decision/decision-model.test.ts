import { describe, expect, test } from "vitest";
import { validateBundle } from "../../../src/lib/load";
import { compareVerdicts, compareWithVerdict, conditionsOf, defaultToggles, evaluate, evaluateRule, verdictColumns } from "../../../src/views/decision/model";
import { demo, full } from "../../fixtures/bundles";
import { chosen, crossroads, option, rule, verdict } from "./fixture";

const conditions = new Set(["a", "b", "c"]);
const options = new Set(["x", "y"]);
const state = (all: string[], none: string[], on: string[]) =>
  evaluateRule(rule("r", all, none, ["x"]), Object.fromEntries(on.map((id) => [id, true])), conditions, options).state;

/** A decision with bare options x, y, z and conditions a, b, c that are off by default. */
const bare = (rules: ReturnType<typeof rule>[], given = verdict("x", ["a"]), on: string[] = ["a"]) => ({
  ...crossroads(),
  options: ["x", "y", "z"].map((id) => option(id)),
  assumptions: ["a", "b", "c"].map((id) => ({ id, label: id, default: on.includes(id), refs: [] })),
  preferences: [],
  rules,
  verdict: given,
  verdicts_by_source: [],
});
const favoured = (e: ReturnType<typeof evaluate>) => e.favoured.map((f) => f.option.id);

describe("one rule", () => {
  test("needs everything in `all`", () => {
    expect(state(["a", "b"], [], ["a", "b"])).toBe("applies");
    expect(state(["a", "b"], [], ["a"])).toBe("does_not_apply");
    expect(state(["a", "b"], [], [])).toBe("does_not_apply");
  });
  test("needs nothing in `none`", () => {
    expect(state([], ["a", "b"], [])).toBe("applies");
    expect(state([], ["a", "b"], ["c"])).toBe("applies");
    expect(state([], ["a", "b"], ["b"])).toBe("does_not_apply");
  });
  test("needs both when it has both", () => {
    expect(state(["a"], ["b"], ["a"])).toBe("applies");
    expect(state(["a"], ["b"], ["a", "b"])).toBe("does_not_apply");
    expect(state(["a"], ["b"], [])).toBe("does_not_apply");
  });
  test("cannot apply when one condition is in both lists", () => {
    expect(state(["a"], ["a"], ["a"])).toBe("does_not_apply");
    expect(state(["a"], ["a"], [])).toBe("does_not_apply");
  });
  test("says what keeps it from applying", () => {
    const result = evaluateRule(rule("r", ["a", "b"], ["c"], ["x"]), { a: true, c: true }, conditions, options);
    expect(result).toMatchObject({ missing: ["b"], blocking: ["c"] });
  });
  test("is unusable without conditions, or with one that does not exist, also in `none`", () => {
    expect(state([], [], ["a"])).toBe("unusable");
    expect(state(["a", "ghost"], [], ["a", "ghost"])).toBe("unusable");
    expect(state(["a"], ["ghost"], ["a"])).toBe("unusable");
    expect(evaluateRule(rule("r", ["ghost"], ["ghost"], ["x"]), {}, conditions, options).unknownConditions).toEqual(["ghost"]);
  });
  test("does not take an inherited property for a condition that is on", () => {
    expect(evaluateRule(rule("r", ["constructor"], [], ["x"]), {}, new Set(["constructor"]), options).state).toBe("does_not_apply");
  });
  test("keeps options that do not exist apart and drops repeats", () => {
    const result = evaluateRule(rule("r", ["a"], [], ["x", "ghost", "x"]), { a: true }, conditions, options);
    expect(result).toMatchObject({ favours: ["x"], unknownOptions: ["ghost"] });
  });
});

describe("all rules together", () => {
  test("no rule applies: nothing is favoured, and that is not a conflict", () => {
    expect(evaluate(bare([rule("r", ["b"], [], ["y"])]), { a: true })).toMatchObject({ applying: [], favoured: [], conflict: false });
    expect(evaluate(bare([]), {})).toMatchObject({ favoured: [], conflict: false });
  });
  test("options keep the order of the analysis, not that of the rules", () => {
    expect(favoured(evaluate(bare([rule("r1", ["a"], [], ["z"]), rule("r2", ["a"], [], ["x"])]), { a: true }))).toEqual(["x", "z"]);
  });
  test("rules without a common option are in conflict", () => {
    const e = evaluate(bare([rule("r1", ["a"], [], ["x"]), rule("r2", ["b"], [], ["y", "z"])]), { a: true, b: true });
    expect(e.conflict).toBe(true);
    expect(e.favoured.map((f) => [f.option.id, f.rules])).toEqual([["x", ["r1"]], ["y", ["r2"]], ["z", ["r2"]]]);
  });
  test("rules with a common option are not, and one rule never is", () => {
    expect(evaluate(bare([rule("r1", ["a"], [], ["x"]), rule("r2", ["a"], [], ["x", "y"])]), { a: true }).conflict).toBe(false);
    expect(evaluate(bare([rule("r1", ["a"], [], ["x", "y"])]), { a: true }).conflict).toBe(false);
  });
  test("a rule whose options do not exist favours nothing and conflicts with nothing", () => {
    const e = evaluate(bare([rule("r1", ["a"], [], ["ghost"]), rule("r2", ["a"], [], ["y"])]), { a: true });
    expect(favoured(e)).toEqual(["y"]);
    expect(e.conflict).toBe(false);
  });
  test("settings for conditions that do not exist change nothing", () => {
    const d = crossroads();
    expect(evaluate(d, { ...defaultToggles(d), ghost: true })).toEqual(evaluate(d, defaultToggles(d)));
  });
});

describe("the verdict against the settings of the reader", () => {
  const x = rule("r1", ["a"], [], ["x"]);
  const y = rule("r2", ["b"], [], ["y"]);

  test("the analysis as written: the recorded verdict", () => {
    for (const decision of [crossroads(), full().analysis!.decision!]) {
      expect(compareWithVerdict(decision, defaultToggles(decision))).toEqual({ changed: [], unmet: [], unused: [], unknown: [], rules: "only_chosen", banner: "recorded" });
    }
  });
  test("a condition of the verdict is off and another option is favoured", () => {
    const decision = full().analysis!.decision!;
    const toggles = { ...defaultToggles(decision), "deadline-open": false };
    expect(favoured(evaluate(decision, toggles))).toEqual(["accept"]);
    expect(compareWithVerdict(decision, toggles)).toMatchObject({ changed: ["deadline-open"], unmet: ["deadline-open"], rules: "others", banner: "reader" });
  });
  test("a condition is off and nothing is favoured", () => {
    expect(compareWithVerdict(bare([x, y]), {})).toMatchObject({ unmet: ["a"], rules: "none", banner: "reader" });
  });
  test("a condition is off, though a rule still favours the same option", () => {
    expect(compareWithVerdict(bare([rule("r", ["b"], [], ["x"])]), { b: true })).toMatchObject({ unmet: ["a"], rules: "only_chosen", banner: "reader" });
  });
  test("every condition holds, but the rules now favour something else", () => {
    const decision = bare([rule("r1", ["a"], ["b"], ["x"]), y]);
    expect(compareWithVerdict(decision, { a: true, b: true })).toMatchObject({ unmet: [], rules: "others", banner: "reader" });
  });
  test("a change that adds a second option leaves the verdict standing", () => {
    expect(compareWithVerdict(bare([x, y]), { a: true, b: true })).toMatchObject({ changed: ["b"], rules: "chosen_and_others", banner: "recorded" });
  });
  test("a change that touches no rule leaves the verdict standing", () => {
    expect(compareWithVerdict(bare([x, y]), { a: true, c: true })).toMatchObject({ changed: ["c"], rules: "only_chosen", banner: "recorded" });
  });
  test("an analysis that contradicts itself is reported, not blamed on the reader", () => {
    expect(compareWithVerdict(bare([x], undefined, []), {})).toMatchObject({ changed: [], unmet: ["a"], rules: "none", banner: "recorded" });
    expect(compareWithVerdict(bare([rule("r", ["a"], [], ["y"])]), { a: true })).toMatchObject({ changed: [], rules: "others", banner: "recorded" });
  });
  test("a condition that does not exist is named and does not count as off", () => {
    expect(compareWithVerdict(bare([x], verdict("x", ["a", "ghost"])), { a: true })).toMatchObject({ unmet: [], unknown: ["ghost"], banner: "recorded" });
  });
  test("a chosen option that does not exist is never favoured", () => {
    expect(compareWithVerdict(bare([x], verdict("ghost", ["a"])), { a: true }).rules).toBe("others");
  });
  test("defaults cover assumptions and preferences", () => {
    const decision = crossroads();
    expect(Object.keys(defaultToggles(decision))).toEqual(conditionsOf(decision).map((c) => c.id));
  });
});

describe("verdicts of several methods", () => {
  test("the recorded verdict is a column of its own unless a method gave it", () => {
    const { verdict: own, verdicts_by_source: sourced } = crossroads();
    expect(verdictColumns(own, sourced).map((c) => [c.source, c.adopted])).toEqual([["S1", false], ["S2", false], ["S3", true]]);
    expect(verdictColumns(own, sourced.slice(0, 2)).map((c) => c.source)).toEqual([null, "S1", "S2"]);
    expect(verdictColumns(own, [])).toHaveLength(1);
  });
  test("what all share and what only some have", () => {
    const { verdicts_by_source: sourced } = crossroads();
    const result = compareVerdicts(sourced.map((s) => s.verdict), (ref) => ref.replace(/^D:/, ""));
    expect(result.choices).toEqual([{ option: "accept", columns: [0] }, { option: "ask", columns: [1, 2] }]);
    expect(result.conditions).toEqual({
      all: [],
      some: [{ id: "work-first", columns: [0] }, { id: "deadline-open", columns: [1, 2] }, { id: "facts-first", columns: [2] }],
    });
    expect(result.refs.all).toEqual(["F8"]);
  });
  test("the same verdict twice", () => {
    const result = compareVerdicts([chosen(), chosen()]);
    expect(result.choices).toEqual([{ option: "ask", columns: [0, 1] }]);
    expect(result.conditions).toEqual({ all: ["deadline-open", "facts-first"], some: [] });
  });
});

test("the invented decision fits the bundle format", async () => {
  const bundle = full();
  bundle.analysis!.decision = crossroads();
  const result = await validateBundle(bundle);
  expect(result.ok ? [] : result.problems).toEqual([]);
});

describe("what the logic of the analysis cannot say", () => {
  const known = full().analysis!.decision!;

  test("a switch that no rule and no condition uses is named, not passed over", () => {
    const toggles = { ...defaultToggles(known), "no-return": true };
    expect(compareWithVerdict(known, toggles)).toMatchObject({ changed: ["no-return"], unused: ["no-return"], banner: "recorded" });
    expect(compareWithVerdict(known, { ...defaultToggles(known), "deadline-open": false }).unused).toEqual([]);
  });

  test("the reversal conditions and preferences of the demonstration are such switches", () => {
    const decision = demo().analysis!.decision!;
    for (const id of ["A8", "A9", "A10"]) expect(compareWithVerdict(decision, { ...defaultToggles(decision), [id]: true }).unused).toEqual([id]);
    expect(compareWithVerdict(decision, { ...defaultToggles(decision), P1: false }).unused).toEqual(["P1"]);
  });

  test("a verdict without listed conditions is not compared as if it had none", () => {
    const decision = demo().analysis!.decision!;
    const result = compareVerdicts(decision.verdicts_by_source.map((v) => v.verdict));
    expect(result.unlisted).toEqual([0, 1]);
    expect(result.conditions).toEqual({ all: [], some: [] });
  });
});
