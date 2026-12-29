import { describe, expect, it } from "vitest";
import type { Challenge, TribunalRun } from "@/lib/bundle-types";
import {
  agreements,
  compareWording,
  afterAudit,
  citeKey,
  createNumbers,
  diffWords,
  digestFor,
  disagreements,
  effortComparison,
  keyFindings,
  READER_PARTS,
  readerOutline,
  reviewChanges,
  uncertainty,
  type DiffSegment,
} from "@/lib/narrative";
import { createResolver } from "@/lib/resolver";
import { bare, demo, digested, full } from "../fixtures/bundles";

const bundle = demo();
const runOf = (arm: string): TribunalRun => structuredClone(bundle.arms.find((a) => a.id === arm)!.tribunal!);
const [d, c] = [runOf("D"), runOf("C")];

const text = (segments: DiffSegment[], kind: "removed" | "added") =>
  segments
    .filter((s) => s.kind === "kept" || s.kind === kind)
    .map((s) => s.text)
    .join("");
const marked = (before: string, after: string) =>
  diffWords(before, after)
    .map((s) => (s.kind === "kept" ? s.text : s.kind === "removed" ? `[-${s.text}]` : `[+${s.text}]`))
    .join("");

describe("key findings", () => {
  it("puts the basis of the answer first and keeps the run's order", () => {
    const items = keyFindings(d);
    const own = d.findings.map((f) => f.id);
    expect(items).toHaveLength(own.length);
    expect(items.map((f) => f.ref)).toEqual([...own.filter((id) => d.answer.basis.includes(id)), ...own.filter((id) => !d.answer.basis.includes(id))]);
    expect(items.filter((f) => f.inBasis)).toHaveLength(12);
  });

  it("carries the recorded status and counts only what stands", () => {
    const by = Object.fromEntries(keyFindings(d).map((f) => [f.ref, f]));
    expect(by.F5).toMatchObject({ status: "inference", contested: true, standingChallenges: 0 });
    expect(by.F5!.dissent).toBeTruthy();
    // Two challenges are recorded beneath F3, and one of them was settled.
    expect(d.findings[2]!.trace.challenges).toHaveLength(2);
    expect(by.F3!.standingChallengeRefs).toEqual(["claude.X2"]);
    expect(keyFindings(c).find((f) => f.ref === "F17")!.standingObjectionRefs).toEqual(["audit2.O1"]);
  });
});

describe("word diff", () => {
  it("marks what changed", () => {
    expect(marked("She will leave in May.", "She may leave in May.")).toBe("She [-will ][+may ]leave in May.");
    expect(marked("One two.", "One two.")).toBe("One two.");
    expect(marked("", "New.")).toBe("[+New.]");
    expect(marked("Old.", "")).toBe("[-Old.]");
    expect(diffWords("", "")).toEqual([]);
    expect(marked("the house", "the house is old")).toBe("the house[+ is old]");
  });

  it("does not keep a lone word between two changes", () => {
    expect(marked("Alpha beta the gamma delta end", "One two the three four end")).toBe("[-Alpha beta the gamma delta ][+One two the three four ]end");
  });

  it("handles Vietnamese in both Unicode forms, numbers and line breaks", () => {
    expect(marked("Cô ấy đã nói rồi", "Cô ấy chưa nói rồi")).toBe("Cô ấy [-đã ][+chưa ]nói rồi");
    const decomposed = "Cô ấy đã nói".normalize("NFD");
    expect(diffWords(decomposed, "Cô ấy đã nói")).toEqual([{ kind: "kept", text: "Cô ấy đã nói" }]);
    expect(marked("It costs 1,200 now", "It costs 1,300 now")).toBe("It costs [-1,200 ][+1,300 ]now");
    expect(marked("a b\nc", "a b c")).toBe("a b[-\n][+ ]c");
  });

  it("gives both texts back exactly, for every pair of the demonstration", () => {
    const texts = [...d.changes, ...c.changes].flatMap((x) => [x.before, x.after]).map((x) => (typeof x === "string" ? x : (x?.text ?? "")));
    texts.push("  lead", "trail \n", "…", "a  b", "b a");
    for (const a of texts) {
      for (const b of texts.slice(-9)) {
        expect(text(diffWords(a, b), "removed")).toBe(a);
        expect(text(diffWords(a, b), "added")).toBe(b);
      }
    }
  });

  it("copes with very long texts", () => {
    const long = (word: string) => Array.from({ length: 5000 }, (_, i) => `${word}${i}`).join(" ");
    const result = compareWording(`Start. ${long("a")} End.`, `Start. ${long("b")} End.`);
    expect(result.inline).toBe(false);
    expect(result.segments.map((s) => s.kind)).toEqual(["kept", "removed", "added", "kept"]);
  });

  it("marks words side by side where the texts share a stretch, and nowhere else", () => {
    const changes = reviewChanges(d);
    const marked = changes.filter((c) => c.diff.marked).map((c) => c.ref);
    expect(marked).toEqual(expect.arrayContaining(["claude.S13", "answer"]));
    expect(marked).not.toContain("claude.S3");
    for (const c of changes) if (c.diff.inline) expect(c.diff.marked).toBe(true);
  });

  it("says when the two are better shown side by side", () => {
    expect(compareWording("He will certainly leave her in the spring of this year.", "He will perhaps leave her in the spring of this year.").inline).toBe(true);
    expect(compareWording("He will leave.", "Nothing in the account settles this question.").inline).toBe(false);
    expect(compareWording("Same.", "Same.").inline).toBe(true);
    const inline = Object.fromEntries(reviewChanges(d).map((x) => [x.ref, x.diff.inline]));
    expect(inline).toMatchObject({ answer: true, "claude.S3": false });
  });
});

describe("changes after review", () => {
  const items = reviewChanges(d);
  const item = (ref: string) => items.find((x) => x.ref === ref)!;

  it("has one item per change, and the corrected answer last", () => {
    expect(items.map((x) => x.id)).toEqual([...d.changes.map((x) => `${x.ref}@1`), "answer@audit"]);
  });

  it("joins a change to the challenges it answers", () => {
    expect(item("claude.S4")).toMatchObject({
      object: "statement",
      by: { kind: "participant", id: "claude" },
      concession: "hedged",
      before: { status: "inference" },
      after: { status: "unresolved" },
      statusChanged: true,
      stillStands: false,
    });
    expect(item("claude.S4").motives.map((m) => [m.ref, m.raisedBy, m.own])).toEqual([
      ["claude.r1.X7", "claude", true],
      ["codex.r1.X1", "codex", false],
    ]);
    expect(item("claude.S4").quotes).toHaveLength(2);
    expect(item("claude.S14").stillStands).toBe(true);
    expect(item("codex.answer")).toMatchObject({ object: "participant_answer", before: { status: null } });
    // The challenge was aimed at the answer. The recorded reply to it says that S5 was revised as well.
    expect(item("claude.S5").motives).toMatchObject([{ ref: "claude.r1.X1", link: "reply", own: true }]);
    expect(item("claude.S4").motives.every((m) => m.kind === "objection" || m.link === "target")).toBe(true);
  });

  it("does not credit a challenge that was defended in the same round", () => {
    const run = runOf("D");
    const other = run.challenges.find((x) => x.ref === "codex.r1.X1")!;
    Object.assign(other, { reply_action: "defend", resolution: "defended", outcome: "defended", standing: true } satisfies Partial<Challenge>);
    const change = reviewChanges(run).find((x) => x.ref === "claude.S4")!;
    expect(change.motives.map((m) => m.ref)).toEqual(["claude.r1.X7"]);
    expect(change.stillStands).toBe(false);
  });

  it("links the corrected answer only to accepted objections that were aimed at it or whose reply names it", () => {
    expect(item("answer")).toMatchObject({ by: { kind: "synthesizer" }, round: null, stillStands: true });
    expect(item("answer").motives).toMatchObject([{ kind: "objection", ref: "audit1.O2", raisedBy: "auditor" }, { ref: "audit1.O3" }]);
    // Run C was corrected after objections to the synthesis as a whole. One of the replies says that "the answer text" was changed.
    expect(reviewChanges(c)).toMatchObject([{ ref: "answer", motives: [{ ref: "audit1.O1", link: "reply" }], stillStands: false }]);
  });

  it("leaves out withdrawals and answers that stayed the same", () => {
    const run = runOf("D");
    run.changes = run.changes.slice(0, 1).map((x) => ({ ...x, action: "retracted", after: null }));
    run.earlier_synthesis!.answer = run.answer.text;
    expect(reviewChanges(run)).toEqual([]);
  });
});

describe("disagreement", () => {
  it("counts only challenges to what somebody else wrote", () => {
    const { betweenParticipants, elsewhere } = disagreements(d);
    expect(betweenParticipants.map((x) => x.ref)).toEqual(["claude.r1.X6", ...[1, 2, 3, 4, 5, 7].map((n) => `codex.r1.X${n}`)]);
    for (const item of betweenParticipants) expect(item.raisedBy).not.toBe(item.against);
    expect(betweenParticipants[0]).toMatchObject({ against: "codex", about: "answer", outcome: "answered_by_revision", standing: true });
    expect(betweenParticipants[0]!.changes.map((x) => x.ref)).toEqual(["codex.answer"]);
    expect([elsewhere.own.length, elsewhere.input.length]).toEqual([8, 20]);
    expect(betweenParticipants.length + 28).toBe(d.challenges.length);
    // Without a review round nobody saw what the other wrote.
    expect(disagreements(c).betweenParticipants).toEqual([]);
  });

  it("includes a premise that somebody else read in the input", () => {
    const run = runOf("C");
    run.challenges[0]!.target = "codex.C11";
    expect(disagreements(run).betweenParticipants).toMatchObject([{ against: "codex", about: "premise", outcome: "not_put_to_a_participant", changes: [] }]);
  });

  it("lists dissent and objections with their outcome", () => {
    const { findings, audit } = disagreements(d);
    expect(findings.map((f) => f.ref)).toEqual(["F5", "F13", "F15", "F16"]);
    expect(audit.map((o) => [o.ref, o.outcome, o.standing, o.targetRef])).toEqual([
      ["audit1.O1", "resolved", false, "synthesis"],
      ["audit1.O2", "noted", true, null],
      ["audit1.O3", "noted", true, null],
    ]);
  });
});

describe("agreement", () => {
  it("has what was said outright", () => {
    const { stated } = agreements(d);
    expect(stated.map((a) => [a.participant, a.with, a.target])).toEqual([
      ["claude", "codex", "codex.S1"],
      ["claude", "codex", "codex.S7"],
      ["codex", "claude", "claude.S10"],
      ["codex", "claude", "claude.S7"],
    ]);
    const run = runOf("D");
    run.agreements[0]!.state = "earlier wording";
    expect(agreements(run).stated[0]!.current).toBe(false);
  });

  it("calls a finding undisputed only if nothing stands against it, and names its sources", () => {
    expect(agreements(d).undisputed.map((f) => f.ref)).toEqual(["F1", "F4", "F8", "F12", "F7", "F11"]);
    expect(agreements(c).undisputed.map((f) => [f.ref, f.sources])).toEqual([
      ["F6", ["claude", "codex"]],
      ["F7", ["codex"]],
      ["F14", ["codex"]],
    ]);
  });
});

it("collects what is uncertain, with references that resolve", () => {
  const found = uncertainty(d);
  const resolver = createResolver(bundle);
  expect([found.openQuestions.length, found.changeConditions.length]).toEqual([10, 7]);
  for (const { ref, text: words } of [...found.openQuestions, ...found.changeConditions]) expect(resolver.resolveRef(ref, "D")?.text).toBe(words);
  expect(found.unresolved.map((f) => f.id)).toEqual(["F3", "F4", "F13", "F18", "F20"]);
  expect(found.contested.map((f) => f.id)).toEqual(["F5", "F13", "F15", "F16"]);
  expect(found.standingObjections.map((o) => o.id)).toEqual(["audit1.O2", "audit1.O3"]);
  expect(found.answer).toEqual({ contested: false, inconclusiveReason: null, standingChallenges: d.answer.serious_challenges });
});

describe("effort", () => {
  it("keeps measured effort and recorded procedure apart", () => {
    const result = effortComparison(bundle);
    expect(Object.keys(result)).toEqual(["measured", "recorded"]);
    expect(result.measured.map((a) => a.arm)).toEqual(bundle.arms.map((a) => a.id));
    expect(result.measured[5]).toMatchObject({ calls: 10, wallSeconds: 375.8, costUsd: { reported: 5, of: 10 } });
    expect(result.recorded.map((a) => [a.arm, a.findings, a.challenges, a.changes, a.objectionsStanding])).toEqual([
      ["C", 17, 22, 0, 2],
      ["D", 21, 35, 11, 2],
    ]);
    const shared = Object.keys(result.measured[0]!).filter((key) => key in result.recorded[0]!);
    expect(shared).toEqual(["arm", "label", "kind"]);
  });
});

describe("outline", () => {
  const present = (value: ReturnType<typeof readerOutline>) => value.parts.filter((p) => p.present).map((p) => p.id);

  it("works from the runs alone", () => {
    const outline = readerOutline(bare());
    expect(outline.parts.map((p) => p.id)).toEqual([...READER_PARTS]);
    expect(present(outline)).toEqual(READER_PARTS.filter((id) => id !== "recommendation"));
    expect(outline).toMatchObject({ arm: "D", hasDigest: false, hasHypotheses: false, hasDecision: false, hasDecisionStudy: false, hasReaderReports: false });
    for (const part of outline.parts) expect(part.sources).toEqual(part.present ? ["run"] : []);
  });

  it("names the digest first where it has something", () => {
    const outline = readerOutline(digested());
    expect(outline).toMatchObject({ hasDigest: true, hasHypotheses: true, hasDecision: true, hasDecisionStudy: true, hasReaderReports: true });
    expect(Object.fromEntries(outline.parts.map((p) => [p.id, p.sources]))).toMatchObject({
      summary: ["digest", "run"],
      interpretations: ["analysis", "run"],
      recommendation: ["digest", "analysis"],
    });
  });

  it("never offers a recommendation without a decision", () => {
    const value = digested();
    value.analysis!.decision = null;
    expect(present(readerOutline(value))).not.toContain("recommendation");
  });

  it("adapts to a bundle without a tribunal", () => {
    const value = bare();
    value.arms = value.arms.filter((a) => !a.tribunal);
    value.bundle.primary_arm = null;
    expect(readerOutline(value).arm).toBeNull();
    expect(present(readerOutline(value))).toEqual(["summary", "method"]);
  });
});

describe("digests", () => {
  it("gives the one in the language asked for, otherwise the first", () => {
    const value = digested();
    const [en, vi] = value.digests;
    expect(digestFor(value, "vi")).toBe(vi);
    expect(digestFor(value, "VI")).toBe(vi);
    expect(digestFor(value, "fr")).toBe(en);
    expect(digestFor(value)).toBe(en);
    expect(digestFor(bare(), "en")).toBeNull();
    expect(digestFor({ ...value, digests: [] }, "en")).toBeNull();
  });

  it("outlines the chosen one", () => {
    const value = digested();
    value.digests[1].revealed = [];
    const revealed = (lang: string) => readerOutline(value, lang).parts.find((p) => p.id === "revealed")!.sources;
    expect(revealed("en")).toContain("digest");
    expect(revealed("vi")).not.toContain("digest");
  });

  it("quotes the record exactly in the fixture", () => {
    const value = digested();
    const entries = new Map(value.case.entries.map((e) => [e.id, e.text]));
    for (const { pivot } of value.digests) {
      for (const source of pivot!.sources) expect(entries.get(source.quote_ref)).toContain(source.quote);
    }
  });
});

describe("the numbers of the page", () => {
  const { resolveRef } = createResolver(full());
  const key = (...refs: string[]) => citeKey(refs.flatMap((ref) => resolveRef(ref) ?? []));

  it("gives the same sources the same number, however they are written and in whatever order", () => {
    expect(key("D:F3", "OQ1")).toBe(key("OQ1", "F3", "F3"));
    expect(key("F3")).not.toBe(key("C:F3"));
    expect(key("F3")).not.toBe(key("F3", "OQ1"));
    expect(key("F99")).toBe("");
  });

  it("counts from 1 in the order given, and never changes a number", () => {
    const numbers = createNumbers();
    let told = 0;
    numbers.subscribe(() => (told += 1));
    numbers.add(["b", "a", "b"]);
    numbers.add(["c", "a"]);
    numbers.add(["a"]);
    expect(["b", "a", "c", "d"].map(numbers.get)).toEqual([1, 2, 3, undefined]);
    expect(told).toBe(2);
  });
});

describe("what the audit changed besides the answer", () => {
  const run = demo().arms.find((arm) => arm.id === "D")!.tribunal!;

  it("is read from the first version of the summary", () => {
    const audit = afterAudit(run)!;
    expect(audit.answer).toBe(true);
    expect(audit.reworded.map((f) => f.id)).toEqual(["F12", "F13"]);
    expect(audit.contested.map((f) => f.id)).toEqual(["F15"]);
    expect(audit.dissent.map((f) => f.id)).toEqual(["F16"]);
    expect(audit.steps.map((s) => s.ref)).toEqual(["NS5"]);
    expect(afterAudit({ ...run, earlier_synthesis: null })).toBeNull();
  });

  it("goes by the words, because a corrected summary numbers its findings afresh", () => {
    const moved = structuredClone(run);
    moved.earlier_synthesis!.findings.forEach((f, i) => (f.id = `F${i + 50}`));
    expect(afterAudit(moved)!.reworded.map((f) => f.id)).toEqual(["F12", "F13"]);
  });

  it("joins to the answer also the objection whose reply says that the answer was changed", () => {
    const answer = reviewChanges(run).find((c) => c.ref === "answer")!;
    expect(answer.motives.map((m) => [m.ref, m.link])).toEqual([["audit1.O2", "target"], ["audit1.O3", "reply"]]);
  });
});
