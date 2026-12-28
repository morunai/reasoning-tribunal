/** What the last sections of the Reader say, on the invented fixtures. */
import { describe, expect, it } from "vitest";
import { TOOLS } from "@/app/tools";
import type { Bundle, Hypothesis } from "@/lib/bundle-types";
import { createResolver } from "@/lib/resolver";
import { alsoOpen, doorOf, effortBars, effortOf, explanationRefs, methodsLine, methodText, openItems, optionLabels, pieces, secondOpinion, wayNames } from "@/reader/rest/model";
import { bare, demo, digested, full } from "../fixtures/bundles";

const primary = (bundle: Bundle) => bundle.arms.find((arm) => arm.id === bundle.bundle.primary_arm)!;

describe("identifiers in the text of an analysis", () => {
  const { resolveRef } = createResolver(full());
  const options = new Map([["O1", "Ask first"]]);

  it("become numbers in brackets, words in a sentence, and names for options", () => {
    expect(pieces("The date is open (F7, OQ3), so she waits.", resolveRef)).toEqual([{ text: "The date is open" }, { refs: ["F7", "OQ3"] }, { text: ", so she waits." }]);
    expect(pieces("Answer OQ1 first.", resolveRef)).toEqual([{ text: "Answer " }, { noun: "open question", ref: "OQ1" }, { text: " first." }]);
    expect(pieces("Then O1 is better.", resolveRef, options)).toEqual([{ text: "Then “Ask first” is better." }]);
    expect(pieces("A decline (O1) is better.", resolveRef, options)).toEqual([{ text: "A decline is better." }]);
    expect(pieces("As the auditor says (audit1.O2, C:F1).", resolveRef)[1]).toEqual({ refs: ["audit1.O2", "C:F1"] });
  });

  it("leave everything else as it was written", () => {
    for (const text of ["He left (in the winter, by train).", "Room Z99 (Z98) is empty.", "claude answered; see the synthesis.", "A mixed bracket (F1 and the letter's own words) stays."]) {
      const words = pieces(text, resolveRef).map((p) => ("text" in p ? p.text : "refs" in p ? "#" : p.ref));
      expect(words.join("")).toBe(text);
    }
  });

  it("leave no identifier of the demonstration in sight", () => {
    const bundle = demo();
    const { verdict } = bundle.analysis!.decision!;
    const { resolveRef: resolve } = createResolver(bundle);
    const texts = [...verdict.next_actions, ...verdict.because, ...verdict.would_reverse_if].map((item) => item.text);
    const shown = texts.flatMap((text) => pieces(text, resolve, optionLabels(bundle))).flatMap((p) => ("text" in p ? [p.text] : []));
    expect(shown.filter((text) => /\b(?:F|OQ|CC|NS|O)\d+\b/.test(text))).toEqual([]);
  });
});

describe("other explanations", () => {
  const h = full().analysis!.hypotheses[0]!;
  const by = (reviewer_model: string | null): Hypothesis => ({ ...h, supporting: [{ ...h.supporting[0]!, review: { status: "confirmed", reviewer_model, note: null } }] });

  it("show the first item that another model than the author confirmed, or say why there is none", () => {
    expect(secondOpinion(h, "supporting", "invented-model").link?.ref).toBe("F1");
    expect(secondOpinion(by("invented-model"), "supporting", "invented-model").link).toBeNull();
    expect(secondOpinion(by(null), "supporting", "invented-model").link).toBeNull();
    expect(secondOpinion(h, "counter", "invented-model")).toEqual({ link: null, none: "A second model confirmed none of the items here." });
    expect(secondOpinion({ ...h, counter: [] }, "counter", "x")).toEqual({ link: null, none: "The analysis lists nothing here." });
    const rejected = { ...h, counter: [{ ...h.counter[0]!, review: { status: "rejected" as const, reviewer_model: "other", note: null } }] };
    expect(secondOpinion(rejected, "counter", "x")).toEqual({ link: null, none: "A reviewer rejected every item here." });
  });

  it("list only references that lead somewhere", () => {
    const { resolveRef } = createResolver(demo());
    expect(explanationRefs(demo()).filter((ref) => !resolveRef(ref))).toEqual([]);
    expect(explanationRefs(bare())).toEqual([]);
  });
});

describe("still uncertain", () => {
  it("names who could answer only where the digest does", () => {
    const bundle = digested();
    const told = openItems(bundle.digests[0], primary(bundle).tribunal);
    expect(told.from).toBe("digest");
    expect(told.items.map((i) => i.who)).toEqual(["Bramwell himself.", null]);
    const own = openItems(null, primary(bundle).tribunal);
    expect(own.items).toHaveLength(primary(bundle).tribunal!.open_questions.length);
    expect(own.items.every((i) => i.who === null)).toBe(true);
  });

  it("falls back to unsettled findings, each once", () => {
    const run = primary(demo()).tribunal!;
    run.open_questions = [];
    const { items, from } = openItems(null, run);
    expect(from).toBe("findings");
    const refs = items.flatMap((i) => i.refs);
    expect(new Set(refs).size).toBe(refs.length);
    expect(refs).toEqual(expect.arrayContaining(run.findings.filter((f) => f.contested).map((f) => f.id)));
  });

  it("counts what else is open", () => {
    const run = primary(demo()).tribunal!;
    expect(alsoOpen(run)).toContain(`${run.findings.filter((f) => f.contested).length} disputed findings`);
    expect(alsoOpen({ ...run, findings: [], objections: [] })).toBeNull();
  });
});

describe("recommendation", () => {
  it("says whether the methods chose the same option", () => {
    const { analysis, decision_study: study } = demo();
    expect(methodsLine(analysis!.decision!, study)).toBe("3 methods gave a verdict. All of them chose this option.");
    const mixed = full();
    expect(methodsLine(mixed.analysis!.decision!, mixed.decision_study)).toBe("2 methods gave a verdict. None of them chose this option. 1 other method gave none.");
    mixed.analysis!.decision!.verdict.chosen_option = "stay";
    expect(methodsLine(mixed.analysis!.decision!, mixed.decision_study)).toContain("1 of them chose this option.");
    expect(methodsLine({ ...mixed.analysis!.decision!, verdicts_by_source: [] }, null)).toBeNull();
  });
});

describe("how it was done", () => {
  it("tells the ways of asking apart by name", () => {
    const arms = demo().arms;
    const names = wayNames(arms);
    expect(names.get("A")).toBe("Claude, one call");
    expect(names.get("D")).toBe("Claude and Codex, with review");
    expect(new Set(names.values()).size).toBe(arms.length);
    const twice = wayNames([arms[0]!, { ...arms[0]!, id: "A.2" }, { ...arms[0]!, id: "A.3", participants: ["claude:other"] }]);
    expect([...twice.values()]).toEqual(["Claude fable, one call", "Claude fable, one call, run 2", "Claude other, one call"]);
  });

  it("keeps a missing number missing", () => {
    const bundle = demo();
    bundle.arms[0]!.output_tokens = { sum: null, from: "0 of 1 calls", reported: 0, of: 1 };
    bundle.arms[1]!.output_tokens = { sum: 900, from: "1 of 2 calls", reported: 1, of: 2 };
    bundle.arms[2]!.status = "not_run";
    const bars = effortBars(effortOf(bundle), wayNames(bundle.arms), "written", "D");
    expect(bars[0]).toMatchObject({ value: null, text: "not reported" });
    expect(bars[1]!.text).toBe("900, from 1 of 2");
    expect(bars[2]).toMatchObject({ value: null, text: "not run" });
    expect(bars.filter((bar) => bar.marked).map((bar) => bar.id)).toEqual(["D"]);
  });

  it("describes a run from its record, and a bundle without one", () => {
    const bundle = demo();
    expect(methodText(bundle, primary(bundle))).toBe(
      "Claude and Codex each read the case on their own, then raised objections and replied to them in 1 round. One model then combined the readings into findings and an answer, and another checked them against the record and had them corrected. That took 10 calls and 6 min 16 s.",
    );
    const without = bundle.arms.find((arm) => arm.kind === "tribunal_no_review")!;
    expect(methodText(bundle, without)).not.toContain("objections and replied");
    expect(methodText(bundle, null)).toContain("6 ways");
  });
});

describe("go deeper", () => {
  it("has a question and a number for every tool, and a number above zero where there is something", () => {
    for (const bundle of [demo(), full(), bare()]) {
      const run = primary(bundle).tribunal;
      for (const tool of TOOLS) {
        const door = doorOf(tool.id, bundle, run);
        expect(door, tool.id).not.toBeNull();
        if (tool.has(bundle)) expect(door!.count, tool.id).toBeGreaterThan(0);
      }
    }
    expect(doorOf("a tool of tomorrow", demo(), null)).toBeNull();
  });
});
