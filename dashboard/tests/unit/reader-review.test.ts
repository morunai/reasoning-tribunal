/** What the review sections show, on the public demonstration, the invented digest and small altered runs. */
import { describe, expect, it } from "vitest";
import type { Challenge, ChallengeOutcome, TribunalRun } from "@/lib/bundle-types";
import { OUTCOMES } from "@/lib/labels";
import { reviewChanges } from "@/lib/narrative";
import { challengeGroups, CLOSED, countDisputes, deedOf, disputeWords, firstShown, GROUPS, itemFate, kindOf, motiveFate, muchLonger, OBJECTION_FATE, rewordedSentence, reviewItems, shownQuotes } from "@/reader/review/model";
import { changeHref } from "@/reader/review/address";
import { demo, digested, published } from "../fixtures/bundles";

const runOf = (bundle = demo()): TribunalRun => bundle.arms.find((a) => a.id === "D")!.tribunal!;

describe("recorded changes", () => {
  it("lists every recorded change once, each with its own address", () => {
    const run = runOf();
    const items = reviewItems(run, null, "D");
    expect(items.map((i) => i.ref)).toEqual(reviewChanges(run).map((c) => c.ref));
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
    expect(changeHref("claude.S3")).toBe("#/reader?change=claude.S3");
  });

  it("puts what the digest tells first, and does not list it twice", () => {
    const bundle = digested();
    const items = reviewItems(runOf(bundle), bundle.digests[0], "D");
    expect(items).toHaveLength(reviewChanges(runOf(bundle)).length);
    expect(items[0]).toMatchObject({ key: "claude.S3", title: "What his reply meant", lang: "en" });
    expect(items.filter((i) => i.told)).toHaveLength(1);
    expect(firstShown(items)).toBe(items[0]);
    expect(reviewItems(runOf(bundle), bundle.digests[1], "D")[0]).toMatchObject({ key: "claude.S3", lang: "vi" });
  });

  it("reads a reference with the arm in front, and keeps a told change that is not recorded", () => {
    const { digests } = digested();
    const digest = digests[0];
    digest.changed[0]!.change_ref = "D:claude.S3";
    expect(reviewItems(runOf(), digest, "D")[0]!.key).toBe("claude.S3");
    digest.changed[0]!.change_ref = "claude.S999";
    const items = reviewItems(runOf(), digest, "D");
    expect(items[0]).toMatchObject({ key: "told1", before: null, after: null });
    expect(itemFate(items[0]!)).toBeNull();
    expect(firstShown(items)).not.toBe(items[0]);
  });

  it("tells several rounds of one statement apart", () => {
    const run = runOf();
    const change = run.changes.find((c) => c.ref === "claude.S3")!;
    run.changes.push({ ...change, round: 2 });
    const digest = digested().digests[0];
    const items = reviewItems(run, digest, "D").filter((i) => i.ref === "claude.S3");
    expect(items.map((i) => i.key)).toEqual(["claude.S3@1", "claude.S3@2"]);
    expect(items.map((i) => i.title)).toEqual(["What his reply meant (1)", "What his reply meant (2)"]);
  });

  it("shows what was taken back, but not a challenge that was", () => {
    const run = runOf();
    const change = run.changes.find((c) => c.ref === "claude.S3")!;
    Object.assign(change, { action: "retracted", after: null });
    run.changes.push({ ...change, ref: run.challenges[0]!.ref, action: "withdrawn", before: "An invented challenge." });
    const items = reviewItems(run, null, "D");
    expect(items.filter((i) => i.after === null).map((i) => i.ref)).toEqual(["claude.S3"]);
    expect(rewordedSentence(items, run)).toContain("1 text was taken back.");
  });

  it("puts an objection of somebody else before one of the author, and opens on such a statement", () => {
    const items = reviewItems(runOf(), null, "D");
    for (const { motives } of items) {
      const own = motives.map((m) => m.own);
      expect(own).toEqual([...own].sort((a, b) => Number(a) - Number(b)));
    }
    const first = firstShown(items)!;
    expect(first.object).toBe("statement");
    expect(first.motives[0]!.own).toBe(false);
    expect(firstShown([])).toBeUndefined();
  });

  it("counts what followed a challenge apart from what the audit changed", () => {
    const run = runOf();
    const items = reviewItems(run, null, "D");
    expect(rewordedSentence(items, run)).toBe("11 texts were reworded after a challenge. After the audit, the final answer and 2 findings were reworded, and 1 finding was newly marked as contested.");
    const alone = { ...run, earlier_synthesis: null };
    expect(rewordedSentence(items.slice(0, 1), alone)).toBe("1 text was reworded after a challenge.");
    expect(rewordedSentence(items.slice(0, 2).map((item, i) => (i ? item : { ...item, motives: [] })), alone)).toBe("2 texts were reworded, 1 of them after a recorded challenge.");
    expect(rewordedSentence([], alone)).toBeNull();
  });

  it("never calls a change settled while a challenge stands, and names a missing link", () => {
    for (const item of reviewItems(runOf(), null, "D")) {
      const stands = item.motives.some((m) => m.standing);
      expect(item.standing).toBe(item.motives.length ? (stands ? "unchecked" : "settled") : "unlinked");
      if (stands) expect(itemFate(item)).not.toMatch(/closed/i);
      // Nobody checked the new wording of a closed one either, so it is the rule that is named.
      expect(itemFate(item)).not.toMatch(/settled|checked/i);
      if (!item.motives.length) expect(itemFate(item)).toBe("No challenge is linked to it");
      for (const m of item.motives) expect(motiveFate(m)).toBeTruthy();
    }
  });
});

describe("challenges by outcome", () => {
  it("has every challenge in exactly one group", () => {
    const run = runOf();
    const groups = challengeGroups(run);
    expect(groups.map((g) => [g.id, g.challenges.length])).toEqual([
      ["rewrite", 9],
      ["unchecked", 6],
      ["unasked", 20],
    ]);
    expect(groups.flatMap((g) => g.challenges.map((c) => c.ref)).sort()).toEqual(run.challenges.map((c) => c.ref).sort());
  });

  it("has a group for every outcome, whether it stands or not", () => {
    const run = runOf();
    const base = run.challenges[0]!;
    run.challenges = OUTCOMES.flatMap((outcome: ChallengeOutcome) => [true, false].map((standing): Challenge => ({ ...base, ref: `${outcome}.${standing}`, outcome, standing })));
    expect(challengeGroups(run).reduce((sum, g) => sum + g.challenges.length, 0)).toBe(run.challenges.length);
    expect(GROUPS.filter((g) => g.fill === "marked")).toHaveLength(1);
    expect(OBJECTION_FATE.stands).toBe("Still stands");
    for (const id of ["rewrite", "unchecked"]) expect(GROUPS.find((g) => g.id === id)!.meaning).toMatch(/Nobody checked the new wording/);
    expect(GROUPS.find((g) => g.id === "rewrite")!.name).toBe(CLOSED);
  });
});

describe("the topics of an account", () => {
  const bundle = published();
  const run = runOf(bundle);
  const topics = bundle.digests![0]!.disagreements;

  it("are between the models only where one of them challenged the other", () => {
    expect(topics.map((t) => kindOf(t, run, "D"))).toEqual(["within", "within", "between", "within"]);
    const other = digested();
    // Two readings that nobody put to each other: neither a challenge nor an objection.
    expect(kindOf(other.digests[0].disagreements[0]!, runOf(other), "D")).toBe("apart");
    expect(kindOf(topics[2]!, null, null)).toBe("apart");
  });

  it("are counted once, in the same words for the first screen and the section", () => {
    const count = countDisputes(topics, run, "D");
    expect(count).toEqual({ total: 4, between: 1, yes: 1, partly: 2, no: 1 });
    expect(disputeWords(count)).toBe("4 points in dispute, 1 of them between the models");
    expect(disputeWords({ ...count, between: 0 })).toBe("4 points in dispute, none of them between the models");
    expect(disputeWords({ ...count, total: 1, between: 0 })).toBe("1 point in dispute, with no challenge between the models");
  });

  it("say what the one on each side did", () => {
    const deeds = topics.map((t) => t.sides.map((s) => deedOf(s.refs, run, "D")));
    expect(deeds).toEqual([
      ["questioned its own first wording", "questioned a premise"],
      [null, "questioned its own first wording", null],
      [null, "objected to Claude", null],
      [null, null],
    ]);
  });
});

describe("texts", () => {
  it("shows the whole sentence of a clipped quotation and marks the quoted part", () => {
    const quotes = runOf().challenges.flatMap((c) => c.quotes);
    const clipped = quotes.filter((q) => q.places[0]?.sentence && q.places[0].sentence !== q.places[0].text);
    expect(clipped.length).toBeGreaterThan(0);
    for (const { text, part } of shownQuotes(clipped)) expect(text).toContain(part);
    expect(shownQuotes([{ ...quotes[0]!, places: [], text: "Invented words." }])[0]).toMatchObject({ text: "Invented words.", part: null, entry: null });
  });

  it("gives a much longer rewrite the wider column", () => {
    expect(muchLonger("a".repeat(100), "a".repeat(200))).toBe(true);
    expect(muchLonger("a".repeat(100), "a".repeat(120))).toBe(false);
  });
});
