import { describe, expect, test } from "vitest";
import { createResolver } from "../../../src/lib/resolver";
import { leadActions, leadReasons, openPoints, reversals, SHOWN, SHOWN_REFS, splitRefs } from "../../../src/views/decision/brief";
import { demo } from "../../fixtures/bundles";
import { crossroads, option, verdict } from "./fixture";

const resolver = createResolver(demo());
const resolve = (ref: string) => resolver.resolveRef(ref);

describe("lines of the brief", () => {
  test("a reason is shortened to a whole sentence, in the order given, and says how many references it leaves out", () => {
    const refs = ["F1", "F2", "F3", "F6", "F7", "F8"];
    const { shown, partial } = leadReasons([{ text: "Asking costs little. It binds nobody.", refs }]);
    expect(shown).toEqual([{ text: "Asking costs little.", refs: refs.slice(0, SHOWN_REFS), hiddenRefs: refs.length - SHOWN_REFS }]);
    expect(partial).toBe(true);
  });
  test("the full wording is offered only when something is left out", () => {
    const short = { text: "One sentence.", refs: ["F1"] };
    expect(leadReasons([short, short, short]).partial).toBe(false);
    expect(leadReasons([short, short, short, short])).toMatchObject({ partial: true, shown: { length: SHOWN } });
    expect(leadReasons([])).toEqual({ shown: [], partial: false });
  });
  test("an action keeps its date and whether it can be undone", () => {
    expect(leadActions([{ text: "Write. Then wait.", by_when: null, reversible: false }])).toEqual({ shown: [{ text: "Write.", by_when: null, reversible: false }], partial: true });
  });
});

describe("what is not known", () => {
  test("a closing bracket becomes references only when it holds nothing else", () => {
    expect(splitRefs("Whether it is open (F18, OQ3)", resolve)).toEqual({ text: "Whether it is open", refs: ["F18", "OQ3"] });
    expect(splitRefs("Whether it is open (F18).", resolve)).toEqual({ text: "Whether it is open.", refs: ["F18"] });
    for (const text of ["Whether fear decides (F13 dissent, OQ5)", "Whether it is open (F999)", "Whether (F18) is so"]) expect(splitRefs(text, resolve)).toEqual({ text, refs: [] });
  });
  test("uncertainties of the chosen option first, then open questions that the reasons cite, each once", () => {
    const decision = {
      ...crossroads(),
      options: [option("x", { uncertainties: ["Whether it is open (OQ3)"] }), option("y", { uncertainties: ["Not of the chosen option"] })],
      verdict: verdict("x", [], { because: [{ text: "One.", refs: ["OQ3", "F1", "OQ4"] }, { text: "Two.", refs: ["D:OQ4", "CC1"] }] }),
    };
    const points = openPoints(decision, resolve);
    expect(points.map((p) => p.from)).toEqual(["option", "run"]);
    expect(points[1]!.text).toBe(resolve("OQ4")!.text);
  });
  test("nothing is made up when nothing is listed", () => {
    expect(openPoints({ ...crossroads(), options: [option("x")], verdict: verdict("x", []) }, resolve)).toEqual([]);
  });
});

describe("reversal conditions", () => {
  test("those of the analysis are left out only where the verdict has the same words and references", () => {
    const decision = crossroads();
    expect(reversals(decision)).toEqual({ verdict: decision.verdict.would_reverse_if, others: decision.reversal_conditions });
    const [first, ...rest] = decision.reversal_conditions;
    const again = { ...decision, verdict: verdict("ask", [], { would_reverse_if: [{ ...first! }] }) };
    expect(reversals(again).others).toEqual(rest);
  });
});
