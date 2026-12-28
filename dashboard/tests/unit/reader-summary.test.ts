/** The first screen, the key findings and what was revealed: what is counted, what is picked, and what is drawn. */
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bundle, TribunalRun } from "@/lib/bundle-types";
import { reviewChanges } from "@/lib/narrative";
import { createResolver } from "@/lib/resolver";
import { ArmScope } from "@/app/arm-context";
import { CitationNumbers } from "@/components/shared/citation";
import { ReaderProvider, useReader } from "@/reader/reader-context";
import type { SectionProps } from "@/reader/parts";
import { KeyFindings } from "@/reader/sections/key-findings";
import { Revealed } from "@/reader/sections/revealed";
import { Summary } from "@/reader/sections/summary";
import { answerPassages, answerText, challengeGroups, changePreview, clock, costRows, excerpt, recordedFindings, supportGroups, supportSentence } from "@/reader/summary/model";
import { EvidenceProvider } from "@/evidence/evidence-context";
import { bare, demo, digested } from "../fixtures/bundles";

const opened = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/app/bundle-context", () => ({ useBundle: () => opened.value }));

const primary = (bundle: Bundle) => bundle.arms.find((a) => a.id === bundle.bundle.primary_arm)!.tribunal as TribunalRun;
const sum = (groups: { count: number }[]) => groups.reduce((n, g) => n + g.count, 0);

/** What the Reader puts around its sections. */
function Page({ children }: { children?: ReactNode }) {
  const { citations, arm } = useReader();
  return createElement(CitationNumbers, { value: citations }, createElement(ArmScope, { arm: arm?.id ?? null, children }));
}

function draw(bundle: Bundle, view: ComponentType<SectionProps>, props: SectionProps = { sources: ["digest"] }): string {
  opened.value = { bundle, resolver: createResolver(bundle) };
  return renderToStaticMarkup(createElement(EvidenceProvider, null, createElement(ReaderProvider, null, createElement(Page, null, createElement(view, props)))));
}
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const without = (bundle: Bundle) => ({ ...bundle, arms: bundle.arms.filter((a) => !a.tribunal), bundle: { ...bundle.bundle, primary_arm: null } });

beforeEach(() => {
  opened.value = null;
});

describe("counts", () => {
  it("puts every finding and every challenge into exactly one group", () => {
    for (const arm of demo().arms) {
      if (!arm.tribunal) continue;
      expect(sum(supportGroups(arm.tribunal.findings))).toBe(arm.tribunal.findings.length);
      expect(sum(challengeGroups(arm.tribunal))).toBe(arm.tribunal.challenges.length);
    }
  });

  it("puts every outcome into one group, standing or not", () => {
    const run = primary(demo());
    const outcomes = ["answered_by_revision", "answered_by_withdrawal", "challenge_withdrawn", "defended", "qualified", "reinstated", "unanswered", "not_put_to_a_participant"] as const;
    const challenges = outcomes.flatMap((outcome) => [true, false].map((standing) => ({ ...run.challenges[0]!, outcome, standing })));
    const groups = challengeGroups({ ...run, challenges });
    expect(groups.map((g) => g.count)).toEqual([1, 1, 4, 6, 2, 2]);
    expect(new Set(groups.map((g) => g.fill)).size).toBe(groups.length);
  });

  it("says in one sentence how many findings are quoted from a document", () => {
    const { findings } = primary(demo());
    expect(supportSentence(findings)).toBe("2 of 21 findings are quoted from a document.");
    expect(supportSentence(findings.filter((f) => f.epistemic_class === "self_report"))).toBe("The one finding is not quoted from a document.");
    expect(supportSentence(findings.filter((f) => f.epistemic_class === "inference"))).toBe("None of the 10 findings is quoted from a document.");
    expect(supportSentence([])).toBe("The run recorded no findings.");
  });

  it("names every way of asking apart, and keeps a missing number missing", () => {
    const bundle = demo();
    const names = costRows(bundle).map((r) => r.name);
    expect(names).toEqual(["One call, Claude", "One call, Codex", "Self-review, Claude", "Self-review, Codex", "No review", "With review"]);
    bundle.arms.push({ ...bundle.arms.at(-1)!, id: "D.2", wall_seconds: null, output_tokens: { ...bundle.arms[0]!.output_tokens, sum: null } });
    const rows = costRows(bundle);
    expect(new Set(rows.map((r) => r.name)).size).toBe(rows.length);
    expect(rows.at(-1)).toMatchObject({ seconds: null, tokens: null });
    expect(clock(375.8)).toBe("6:16");
    expect(clock(59.7)).toBe("1:00");
  });
});

describe("the answer without a digest", () => {
  it("takes whole sentences, and says whether there is more", () => {
    expect(answerText("One thing. Another thing.")).toEqual({ headline: "One thing.", lead: "Another thing.", more: false });
    expect(answerText("Only this.")).toEqual({ headline: "Only this.", lead: null, more: false });
    const text = primary(demo()).answer.text!;
    const { headline, lead, more } = answerText(text);
    expect(text.startsWith(headline)).toBe(true);
    expect(text.replace(/\s+/g, " ")).toContain(lead!);
    expect(lead).toMatch(/[.!?]$/);
    expect(more).toBe(true);
  });

  it("passes over headings and lists of a Markdown answer", () => {
    expect(answerText("# Answer\n\n- a point\n\n**Wait** first. Then ask.", true)).toEqual({ headline: "Wait first.", lead: "Then ask.", more: true });
  });

  it("shows only passages that a finding of the basis quotes, each once", () => {
    const bundle = demo();
    const run = primary(bundle);
    const passages = answerPassages(run, bundle.case.entries);
    expect(passages).toHaveLength(3);
    expect(new Set(passages.map((p) => p.entry.id)).size).toBe(3);
    const quoted = run.findings.filter((f) => run.answer.basis.includes(f.id)).flatMap((f) => f.quotes.map((q) => q.text));
    for (const { quote } of passages) expect(quoted).toContain(quote);
    expect(answerPassages({ ...run, answer: { ...run.answer, basis: [] } }, bundle.case.entries)).toEqual([]);
  });
});

describe("the change shown first", () => {
  it("joins the first change of the digest to its record, also with the arm in front", () => {
    const bundle = digested();
    const run = primary(bundle);
    const digest = bundle.digests[0];
    const count = reviewChanges(run).filter((c) => c.reworded).length;
    expect(changePreview(run, digest)).toMatchObject({ count, told: digest.changed[0], change: { ref: "claude.S3" } });
    digest.changed[0]!.change_ref = "D:claude.S3";
    expect(changePreview(run, digest)?.change?.ref).toBe("claude.S3");
  });

  it("is a recorded rewrite otherwise, and none when nothing was reworded", () => {
    const run = primary(demo());
    const { change, told } = changePreview(run, null)!;
    expect(told).toBeNull();
    expect(change!.before.text).not.toBe(change!.after.text);
    expect(changePreview({ ...run, changes: [], earlier_synthesis: null }, null)).toBeNull();
  });

  it("starts shortly before the first change, ends after enough, and never cuts changed words", () => {
    const run = primary(demo());
    const { diff } = changePreview(run, null)!.change!;
    const shown = excerpt(diff.segments);
    expect(shown.length).toBeLessThan(diff.segments.length);
    expect(shown.at(-1)!.text).toMatch(/ …$/);
    for (const segment of shown) if (segment.kind !== "kept") expect(diff.segments).toContainEqual(segment);
    const kept = "word ".repeat(40);
    const segments = excerpt([{ kind: "kept", text: kept }, { kind: "added", text: "new" }]);
    expect(segments[0]!.text).toMatch(/^… word /);
    expect(segments[0]!.text.length).toBeLessThan(60);
    expect(segments[1]).toEqual({ kind: "added", text: "new" });
    expect(excerpt([{ kind: "kept", text: "short " }])).toEqual([{ kind: "kept", text: "short " }]);
  });
});

describe("drawn with a digest", () => {
  it("has the question, one headline, the figure with its empty slot, and who could answer", () => {
    const html = draw(digested(), Summary, { sources: ["digest"] });
    const text = words(html);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(text).toContain("Should she turn the post down because he might leave?");
    expect(text).toContain("I already know Bramwell will leave me if I go");
    expect(text).toContain("A prediction");
    expect(text).toContain("He is only heard through her account.");
    expect(text).toContain("No support from here");
    expect(text).toMatch(/Could answer: Bramwell himself\./);
    expect(text.match(/Could answer:/g)).toHaveLength(1);
    expect(text).toContain("One source of support is missing.");
  });

  it("leaves the slot out when nothing is missing, and the figure when there is no pivot", () => {
    const bundle = digested();
    bundle.digests[0].pivot!.missing = null;
    expect(draw(bundle, Summary)).not.toContain("No support from here");
    bundle.digests[0].pivot = null;
    const html = draw(bundle, Summary);
    expect(html).not.toContain("<figure");
    expect(html).not.toContain("data-figure");
  });

  it("says when a reviewer disputes the retelling", () => {
    const bundle = digested();
    expect(draw(bundle, Summary)).not.toContain("by a reviewer");
    bundle.digests[0].conclusion.review = { status: "disputed", reviewer_model: "invented-reviewer", note: "Too strong." };
    expect(words(draw(bundle, Summary))).toContain("by a reviewer: Too strong.");
  });

  it("puts the recorded wording under each retold finding", () => {
    const bundle = digested();
    const text = words(draw(bundle, KeyFindings, { sources: ["digest"] }));
    expect(text).toContain("He has not said it");
    expect(text).toContain("The person's own account");
    expect(text).toContain(primary(bundle).findings[0]!.text);
    expect(recordedFindings(["D:F2", "F2", "F99"], [])).toEqual([]);
  });
});

describe("drawn without a digest", () => {
  it("shows the run's own answer, its passages and nothing that was written afterwards", () => {
    const html = draw(bare(), Summary, { sources: ["run"] });
    const text = words(html);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(text).toContain("The run's own answer");
    expect(text).toContain("Rests on 12 findings");
    expect(text).toContain("35 challenges on record");
    expect(html).not.toContain("post_hoc_analysis");
    expect(text).not.toContain("Why does it matter?");
  });

  it("needs no tribunal", () => {
    const html = draw(without(bare()), Summary, { sources: ["run"] });
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(words(html)).toContain("What it cost");
    expect(html).not.toContain("How strong is the support?");
  });

  it("shows no identifier as text in the three sections, and nests no control in a link", () => {
    for (const bundle of [bare(), digested()]) {
      const sources: SectionProps["sources"] = [bundle.digests ? "digest" : "run"];
      for (const view of [Summary, KeyFindings, Revealed]) {
        const html = draw(bundle, view, { sources });
        expect(words(html)).not.toMatch(/\b(?:F|OQ|CC)\d+\b|\.r\d+\.X\d+/);
        for (const [link] of html.matchAll(/<a\b.*?<\/a>/gs)) expect(link).not.toMatch(/<button|<a\b.*<a\b/s);
      }
    }
  });
});
