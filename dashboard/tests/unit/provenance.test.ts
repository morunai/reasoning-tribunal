import { describe, expect, it } from "vitest";
import { alsoWrote, callText, frozenFiles, rejections, writtenAfter } from "../../src/research/provenance";
import { utc } from "../../src/lib/format";
import { bare, demo, digested, published } from "../fixtures/bundles";

const run = () => demo().arms.find((arm) => arm.id === "D")!.tribunal!;

describe("provenance", () => {
  it("lists every frozen file, with a size only where the bundle has one", () => {
    const files = frozenFiles(demo());
    expect(files.map((f) => f.kind).sort()).toEqual(["context", "document", "question"]);
    expect(files.find((f) => f.kind === "document")).toMatchObject({ name: "offer-letter.md", bytes: 539 });
    expect(files.find((f) => f.kind === "question")!.bytes).toBeNull();
  });
  it("falls back to the documents when no folder has fingerprints", () => {
    const bundle = demo();
    bundle.bundle.sources = [];
    expect(frozenFiles(bundle).map((f) => f.name)).toEqual(["offer-letter.md"]);
  });
  it("says what a call did, and the round only where there are several", () => {
    expect(callText({ actor: "claude", role: "review", round: 1 }, 1)).toBe("Claude challenges the readings");
    expect(callText({ actor: "codex", role: "rebuttal", round: 2 }, 2)).toBe("Codex answers the challenges, round 2");
  });
  it("keeps rejected replies, failures and lost challenges", () => {
    const { arms } = demo();
    expect(rejections(arms, run()).none).toBe(true);
    const d = run();
    d.calls[2]!.attempts = 2;
    arms[0]!.rejected = 1;
    expect(rejections(arms, d)).toMatchObject({ none: false, arms: [{ rejected: 1 }], calls: [{ attempts: 2 }] });
    const lost = run();
    lost.unrepeated_challenges.push({ origin: "experiment", raised_by: "claude", round: 1, target: "F1", issue: "other", severity: "note", text: "Invented." });
    expect(rejections(demo().arms, lost).none).toBe(false);
  });
  it("names every text written after the run with its layer", () => {
    expect(writtenAfter(bare())).toEqual([]);
    const texts = writtenAfter(digested());
    expect(texts.map((t) => t.what)).toEqual(["Analysis: hypotheses and decision", "Decision study", "Plain-language account (en)", "Plain-language account (vi)", "Reader report (en, standard)", "Reader report (vi, private)"]);
    expect(texts[1]).toMatchObject({ origin: "decision_recommendation", by: "invented-model" });
    expect(texts.at(-1)!.by).toBeNull();
  });
  it("says when a model that took part wrote about the run as well", () => {
    expect(alsoWrote(published())).toEqual(["claude-fable-5-2, which took part in it, also wrote some of this."]);
    expect(alsoWrote(digested())).toEqual([]);
  });
  it("shows no time of day where only a day was recorded", () => {
    expect(utc("2026-12-28")).toBe("2026-12-28");
    expect(utc("2026-12-28T04:17:53+00:00")).toBe("2026-12-28 04:17 UTC");
  });
});
