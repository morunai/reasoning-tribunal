/** What the review sections show, on the public demonstration, the invented digest and small altered runs. */
import { describe, expect, it } from "vitest";
import type { Challenge, ChallengeOutcome, TribunalRun } from "@/lib/bundle-types";
import { OUTCOMES } from "@/lib/labels";
import { reviewChanges } from "@/lib/narrative";
import { challengeGroups, countMeaning, firstShown, GROUPS, itemFate, motiveFate, muchLonger, OBJECTION_FATE, rewordedSentence, reviewItems, shownQuotes } from "@/reader/review/model";
import { changeHref } from "@/reader/review/address";
import { demo, digested } from "../fixtures/bundles";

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
    expect(countMeaning(items)).toContain("1 text was taken back.");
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

  it("says what the count means with counts of the record", () => {
    const items = reviewItems(runOf(), null, "D");
    expect(rewordedSentence(items)).toBe("9 statements, 2 full answers and the final answer were reworded.");
    expect(countMeaning(items)).toBe("11 of 12 rewrites followed a recorded challenge. A rewrite is not proof that the first wording was wrong.");
    const one = items.slice(0, 1);
    expect(rewordedSentence(one)).toBe("1 statement was reworded.");
    expect(countMeaning(one)).toBe("It followed a challenge. A rewrite is not proof that the first wording was wrong.");
    expect(rewordedSentence([])).toBeNull();
  });

  it("never calls a change settled while a challenge stands, and names a missing link", () => {
    for (const item of reviewItems(runOf(), null, "D")) {
      const stands = item.motives.some((m) => m.standing);
      expect(item.standing).toBe(item.motives.length ? (stands ? "unchecked" : "settled") : "unlinked");
      if (stands) expect(itemFate(item)).not.toMatch(/settled/i);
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
