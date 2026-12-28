import { describe, expect, it } from "vitest";
import { createResolver } from "../../src/lib/resolver";
import { layoutMap } from "../../src/views/hypotheses/map-layout";
import { alternativePairs, buildMatrix, countedLinks, reviewSummary, sharedWith, shownLinks } from "../../src/views/hypotheses/model";
import { notesOf } from "../../src/views/hypotheses/comparison";
import { tallyLinks, tallyText } from "../../src/lib/selectors";
import { full } from "../fixtures/bundles";
import { invented, withHypotheses } from "./hypotheses.fixture";

const bundle = withHypotheses();
const resolver = createResolver(bundle);
const identify = (ref: string) => resolver.resolveRef(ref)?.id ?? null;
const [h1, , , h4] = invented();
const matrix = buildMatrix(invented(), identify);
const keys = (rows: { key: string }[]) => rows.map((row) => row.key);

it("the invented analysis refers to things that exist", () => {
  const refs = invented().flatMap((h) => [...h.supporting, ...h.counter].map((l) => l.ref).concat(h.alternatives, h.model_disagreement.flatMap((d) => d.refs)));
  expect(refs.filter((ref) => !identify(ref))).toEqual([]);
});

describe("review filter and counts", () => {
  it("shows rejected links but never counts them", () => {
    expect(shownLinks(h1!.supporting, false)).toHaveLength(4);
    expect(countedLinks(h1!.supporting, false)).toHaveLength(3);
    expect(countedLinks(h4!.supporting, false)).toHaveLength(0);
  });
  it("never gives a bare number: the review stands beside it", () => {
    expect(tallyText(tallyLinks(h1!.supporting))).toBe("3: 2 confirmed, 1 disputed");
    expect(tallyText(tallyLinks([]))).toBe("0");
  });
  it("keeps confirmed links only when asked", () => {
    expect(shownLinks(h1!.supporting, true).map((l) => l.ref)).toEqual(["F3", "F4"]);
    expect(countedLinks(h1!.counter, true)).toEqual([]);
  });
  it("sums up the reviews, and notices a reviewer who is not independent", () => {
    expect(reviewSummary(invented(), "invented-model")).toEqual({ total: 13, byStatus: { unreviewed: 4, confirmed: 4, disputed: 2, rejected: 3 }, doubtfulReviewer: 0 });
    expect(reviewSummary(invented(), "invented-reviewer").doubtfulReviewer).toBe(4);
  });
});

describe("matrix", () => {
  it("puts two spellings of a reference into one row, and two runs into two", () => {
    expect(keys(matrix.shared)).toEqual(["D:F1", "D:F5"]);
    expect(keys(matrix.single)).toContain("C:F5");
  });
  it("shows evidence claimed by competing explanations", () => {
    const [f1, f5] = matrix.shared;
    expect(f1!.use).toMatchObject({ competing: ["H1", "H2"], split: false });
    expect(f5!.use).toMatchObject({ competing: [], split: true });
    expect(f5!.linked).toEqual(["H1", "H2", "H3"]);
    expect(f5!.cells.has("H4")).toBe(false);
  });
  it("says when a note rests on a disputed link", () => {
    const link = (ref: string, status: "confirmed" | "disputed") => ({ ref, note: "", review: { status, reviewer_model: "m", note: null } });
    const [a, b] = invented().map((h) => ({ ...h, supporting: [], counter: [], alternatives: [] as string[] }));
    a!.alternatives = [b!.id];
    a!.supporting = [link("F1", "confirmed")] as never;
    b!.supporting = [link("F1", "disputed")] as never;
    const [row] = buildMatrix([a!, b!], identify).shared;
    expect(row!.use).toEqual({ competing: [a!.id, b!.id], split: false, disputed: { competing: true, split: false } });
    expect(notesOf(row!)[0]).toMatch(/, including disputed links$/);
  });
  it("does not let a rejected link make an item shared", () => {
    expect(matrix.single.find((row) => row.key === "D:F6")).toMatchObject({ linked: ["H3"], use: { competing: [], split: false } });
    expect(matrix.single.find((row) => row.key === "D:F6")!.cells.get("H2")).toHaveLength(1);
    expect(keys(matrix.rejected)).toEqual(["offer-letter:3", "D:F12"]);
  });
  it("applies the filter before anything is compared", () => {
    const confirmed = buildMatrix(invented(), identify, true);
    expect(keys(confirmed.shared)).toEqual([]);
    expect(keys(confirmed.single)).toEqual(["D:F3", "D:F4", "context:9", "D:F5"]);
    expect(confirmed.rejected).toEqual([]);
  });
  it("keeps support and doubt by the same hypothesis apart from a split between two", () => {
    const [h] = invented();
    h!.counter = [h!.supporting[0]!];
    const row = buildMatrix([h!], identify).single.find((r) => r.key === "D:F3")!;
    expect(row.cells.get("H1")!.map((c) => c.side)).toEqual(["supporting", "counter"]);
    expect(row.use.split).toBe(false);
  });
  it("keeps a reference that leads nowhere", () => {
    expect(keys(buildMatrix(invented(), () => null).shared)).toEqual(["F5"]);
  });
  it("lists what the other explanations make of an item", () => {
    expect(sharedWith("H3", matrix).map(({ row, others }) => [row.key, others.map((c) => `${c.hypothesis} ${c.side}`)])).toEqual([["D:F5", ["H1 counter", "H2 counter"]]]);
    expect(sharedWith("H4", matrix)).toEqual([]);
  });
  it("reads the shared fixture", () => {
    const { hypotheses } = full().analysis!;
    const all = buildMatrix(hypotheses, identify);
    expect(keys(all.shared)).toEqual(["D:F1", "D:claude.S1", "C:F2"]);
    expect(all.shared[0]!.use.competing).toEqual(["H1", "H2"]);
    expect(keys(all.rejected)).toEqual(["D:F6"]);
  });
});

it("joins alternatives once and says who names whom", () => {
  expect(alternativePairs(invented())).toEqual([
    { a: "H1", b: "H2", namedBy: ["H1", "H2"] },
    { a: "H1", b: "H3", namedBy: ["H1"] },
    { a: "H2", b: "H3", namedBy: ["H2", "H3"] },
  ]);
  const [h] = invented();
  h!.alternatives = ["H1", "H9"];
  expect(alternativePairs([h!])).toEqual([]);
});

describe("relation map", () => {
  const ids = ["H1", "H2", "H3", "H4"];
  const pairs = alternativePairs(invented());
  const layout = layoutMap(ids, [...matrix.shared, ...matrix.single, ...matrix.rejected], pairs);

  it("draws every link that counts and no rejected one", () => {
    expect(layout.links).toHaveLength(10);
    expect(new Set(layout.links.map((l) => l.id)).size).toBe(10);
    expect(layout.items.flatMap((item) => item.ports).some((p) => p.link.review.status === "rejected")).toBe(false);
    expect(keys(layout.items.map((item) => item.row))).not.toContain("D:F12");
  });
  it("keeps the order of the hypotheses and lets nothing overlap", () => {
    expect(layout.hypotheses.map((box) => box.id)).toEqual(ids);
    for (const column of [layout.hypotheses, layout.items]) {
      column.slice(1).forEach((box, i) => expect(box.y).toBeGreaterThanOrEqual(column[i]!.y + column[i]!.height));
      expect(Math.min(...column.map((box) => box.y))).toBeGreaterThanOrEqual(0);
      expect(Math.max(...column.map((box) => box.y + box.height))).toBeLessThanOrEqual(layout.height + 0.001);
    }
  });
  it("gives arcs over the same stretch lanes of their own", () => {
    const lane = (a: string, b: string, all: typeof layout) => all.alternatives.find((l) => l.id === `${a} ${b}`)!.path.match(/L(-?[\d.]+),/)![1];
    expect(lane("H1", "H2", layout)).toBe(lane("H2", "H3", layout));
    const crossing = layoutMap(ids, [], [{ a: "H1", b: "H3", namedBy: ["H1"] }, { a: "H2", b: "H4", namedBy: ["H2"] }]);
    expect(lane("H1", "H3", crossing)).not.toBe(lane("H2", "H4", crossing));
  });
  it("works with nothing to draw", () => {
    expect(layoutMap(["H1"], [], [])).toMatchObject({ items: [], links: [], alternatives: [], arcs: 0 });
  });
});
