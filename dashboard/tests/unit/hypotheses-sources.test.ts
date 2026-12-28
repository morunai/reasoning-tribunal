import { describe, expect, it } from "vitest";
import type { Quote, ReviewedLink, ReviewStatus } from "../../src/lib/bundle-types";
import { createResolver, type Resolver } from "../../src/lib/resolver";
import { briefOf, confirmedBy, firstItem } from "../../src/views/hypotheses/brief";
import { groupLinks, repeatedSources, sameSource, sourcesOf, traceOf, type Trace } from "../../src/views/hypotheses/sources";
import { demo } from "../fixtures/bundles";
import { invented } from "./hypotheses.fixture";

const link = (ref: string, status: ReviewStatus = "confirmed", reviewer: string | null = "m"): ReviewedLink => ({ ref, note: "", review: { status, reviewer_model: reviewer, note: null } });
const table = (rows: Record<string, Partial<Trace>>) => (ref: string): Trace => ({ passages: [], objects: [ref], ...rows[ref] });
const read = (links: ReviewedLink[], trace: ReturnType<typeof table>) => repeatedSources(links, (l) => l, trace).map((g) => [g.sources, g.links.map((l) => l.ref)]);

describe("where an item goes back to", () => {
  const quote = (entry_ids: string[], ambiguous = false) => ({ entry_ids, ambiguous }) as Quote;
  const objects: Record<string, object> = {
    P1: { kind: "entry", id: "P1", arm: null },
    F1: { kind: "finding", id: "D:F1", arm: "D", data: { quotes: [quote(["P1"])], derived_from: ["S1"] } },
    F2: { kind: "finding", id: "D:F2", arm: "D", data: { quotes: [], derived_from: ["S1", "S2"] } },
    S1: { kind: "statement", id: "D:S1", arm: "D", data: { quotes: [quote(["P2"])], basis: [] } },
    S2: { kind: "statement", id: "D:S2", arm: "D", data: { quotes: [quote(["P3", "P4"], true)], basis: ["F2"] } },
    X1: { kind: "challenge", id: "D:X1", arm: "D", data: { quotes: [], target: "S1" } },
  };
  const trace = traceOf(((ref: string) => objects[ref] ?? null) as unknown as Resolver["resolveRef"], "D");

  it("is the item's own quotes, and its basis by name", () => {
    expect(trace("P1")).toEqual({ passages: ["P1"], objects: [] });
    expect(trace("F1")).toEqual({ passages: ["P1"], objects: ["D:F1", "D:S1"] });
  });
  it("follows the basis only of an item without quotes, ends in a circle, and does not guess an ambiguous place", () => {
    expect(trace("F2")).toEqual({ passages: ["P2"], objects: ["D:F2", "D:S1", "D:S2"] });
  });
  it("does not take the target of a challenge for its source, and copes with a broken reference", () => {
    expect(trace("X1")).toEqual({ passages: [], objects: ["D:X1"] });
    expect(trace("F99")).toEqual({ passages: [], objects: [] });
  });
  it("reads the demonstration", () => {
    const bundle = demo();
    const real = traceOf(createResolver(bundle).resolveRef, bundle.bundle.primary_arm);
    expect(real("claude.C8").passages).toEqual(["context:5"]);
    expect(real("F2").passages).toEqual(["question:3", "context:7"]);
  });
});

describe("the same source", () => {
  it("joins links to one passage, without the rejected ones", () => {
    const trace = table({ A: { passages: ["P1"] }, B: { passages: ["P1", "P2"] }, C: { passages: ["P1"] }, D: { passages: ["P3"] } });
    expect(read([link("A"), link("D"), link("B"), link("C", "rejected")], trace)).toEqual([[["P1"], ["A", "B"]]]);
  });
  it("joins links to one finding when they share no passage", () => {
    expect(read([link("A"), link("B")], table({ A: { objects: ["A", "S"] }, B: { objects: ["B", "S"] } }))).toEqual([[["S"], ["A", "B"]]]);
  });
  it("names one item cited twice once, and a passage that covers it only once", () => {
    expect(read([link("A"), link("A")], table({}))).toEqual([[["A"], ["A", "A"]]]);
    const trace = table({ A: { passages: ["P1", "P2"] }, B: { passages: ["P1"] } });
    expect(read([link("A"), link("A"), link("B")], trace)).toEqual([[["P1"], ["A", "A", "B"]]]);
  });
  it("gives several passages in one line when the same links go back to all of them", () => {
    const both = { passages: ["P1", "P2"] };
    expect(read([link("A"), link("B")], table({ A: both, B: both }))).toEqual([[["P1", "P2"], ["A", "B"]]]);
    expect(sameSource(2, 2)).toBe("the same sources, cited 2 times");
    expect(sameSource(1, 3)).toBe("the same source, cited 3 times");
  });
  it("counts both sides of a hypothesis together, and only confirmed links when asked", () => {
    const h = { ...invented()[0]!, supporting: [link("A"), link("B", "disputed")], counter: [link("C")] };
    const one = { passages: ["P1"] };
    const trace = table({ A: one, B: one, C: one });
    expect(sourcesOf(h, trace)[0]!.links.map((c) => c.side)).toEqual(["supporting", "supporting", "counter"]);
    expect(sourcesOf(h, trace, true)[0]!.links).toHaveLength(2);
  });
  it("places every link once, and says how many go back to the source in all", () => {
    const trace = table({ A: { passages: ["P1"] }, B: { passages: ["P1", "P2"] }, C: { passages: ["P2"] }, D: { passages: ["P1"] }, E: { passages: ["P2"] } });
    const links = [link("X"), link("C"), link("A"), link("B"), link("D"), link("E"), link("A", "rejected")];
    const groups = groupLinks(links, trace);
    expect(groups.map((g) => [g.sources, g.cited, g.links.map((l) => l.ref)])).toEqual([
      [[], 1, ["X"]],
      [["P2"], 3, ["C", "B", "E"]],
      [["P1"], 3, ["A", "D"]],
      [[], 1, ["A"]],
    ]);
    expect(groups.flatMap((g) => g.links)).toHaveLength(links.length);
    expect(groupLinks([], trace)).toEqual([]);
  });
});

describe("the parts of the comparison", () => {
  const [h1, h2, , h4] = invented();
  it("takes the first confirmed item in the analysis' order, or says why there is none", () => {
    expect(firstItem(h1!, "supporting").link?.ref).toBe("F3");
    expect(firstItem(h2!, "supporting").link?.ref).toBe("context:9");
    expect(firstItem(h1!, "counter").none).toMatch(/^No link here was confirmed/);
    expect(firstItem(h4!, "supporting").none).toMatch(/^Every link here was rejected/);
    expect(firstItem(h4!, "counter").none).toBe("The analysis lists nothing here.");
  });
  it("says when a confirmation is not shown to come from a second model", () => {
    expect(confirmedBy(link("A"), "author")).toBe("by m");
    expect(confirmedBy(link("A", "confirmed", null), "author")).toBe("reviewer not named");
    expect(confirmedBy(link("A", "confirmed", "author"), "author")).toMatch(/also wrote the analysis/);
  });
  it("keeps the analysis' words, whole sentences and order", () => {
    expect(briefOf(h1!)).toEqual({
      claim: "Bramwell's silence is a postponement.",
      more: true,
      question: "What she asked him in the car.",
      unexplained: { unknowns: ["Whether he has seen the letter."], alternatives: ["H2", "H3"] },
      notStated: null,
    });
  });
  it("says so when the analysis states nothing", () => {
    expect(briefOf({ ...h1!, unknowns: [], alternatives: [] })).toMatchObject({ question: null, notStated: "not stated in the analysis" });
    expect(briefOf(h4!).notStated).toBe("not stated in the analysis, apart from the unresolved question");
  });
});
