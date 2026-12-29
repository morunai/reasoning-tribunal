/** The first screen, the key findings and what was revealed: what is counted, what is picked, and what is drawn. */
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bundle, TribunalRun } from "@/lib/bundle-types";
import { reviewChanges } from "@/lib/narrative";
import { createResolver } from "@/lib/resolver";
import { ArmScope } from "@/app/arm-context";
import { CitationNumbers } from "@/components/shared/citation";
import { splitLead } from "@/components/shared/long-text";
import { ReaderProvider, useReader } from "@/reader/reader-context";
import type { SectionProps } from "@/reader/parts";
import { KeyFindings } from "@/reader/sections/key-findings";
import { Recommendation } from "@/reader/sections/recommendation";
import { Revealed } from "@/reader/sections/revealed";
import { Summary } from "@/reader/sections/summary";
import { answerPassages, answerText, changePreview, CLAIM_LIMIT, claimLength, condense, cutAt, costRows, disputeSummary, excerpt, recordedFindings, supportGroups, supportSentence } from "@/reader/summary/model";
import { EvidenceProvider } from "@/evidence/evidence-context";
import { bare, demo, digested, published, stopped } from "../fixtures/bundles";

const opened = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/app/bundle-context", () => ({ useBundle: () => opened.value }));

const primary = (bundle: Bundle) => bundle.arms.find((a) => a.id === bundle.bundle.primary_arm)!.tribunal as TribunalRun;
const sum = (groups: { count: number }[]) => groups.reduce((n, g) => n + g.count, 0);

/** What the Reader puts around its sections. */
function Page({ children }: { children?: ReactNode }) {
  const { bundle, arm } = useReader();
  return createElement(CitationNumbers, { of: bundle, children: createElement(ArmScope, { arm: arm?.id ?? null, children }) });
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
  it("puts every finding into exactly one group", () => {
    for (const arm of demo().arms) if (arm.tribunal) expect(sum(supportGroups(arm.tribunal.findings))).toBe(arm.tribunal.findings.length);
  });

  it("counts as disagreement only what one model put to the other", () => {
    const run = primary(demo());
    const summary = disputeSummary(run);
    expect(summary).toMatchObject({ between: 7, open: 3 });
    expect(sum(summary.groups)).toBe(7);
    // Run C had no round in which anybody could reply.
    expect(disputeSummary(demo().arms.find((a) => a.id === "C")!.tribunal!).between).toBe(0);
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
    expect(names).toEqual(["Claude, one call", "Codex, one call", "Claude, checking itself", "Codex, checking itself", "Without review", "With review"]);
    bundle.arms.push({ ...bundle.arms.at(-1)!, id: "D.2", wall_seconds: null, output_tokens: { ...bundle.arms[0]!.output_tokens, sum: null } });
    const rows = costRows(bundle);
    expect(new Set(rows.map((r) => r.name)).size).toBe(rows.length);
    expect(rows.at(-1)).toMatchObject({ seconds: null, tokens: null });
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
    expect(shown.at(-1)!.text).toMatch(/[.!?]["”’)]? …$/);
    for (const segment of shown) if (segment.kind !== "kept") expect(diff.segments).toContainEqual(segment);
    const kept = `${"One more word. ".repeat(20)}The last of them, `;
    const segments = excerpt([{ kind: "kept", text: kept }, { kind: "added", text: "new" }]);
    expect(segments[0]!.text).toBe("… The last of them, ");
    // Nothing is left out inside a sentence, however long it is.
    const whole = "word ".repeat(90);
    expect(excerpt([{ kind: "kept", text: whole }, { kind: "added", text: "new" }, { kind: "kept", text: whole }]).map((s) => s.text)).toEqual([whole, "new", whole]);
    expect(cutAt([{ kind: "kept", text: "One. " }, { kind: "added", text: "Two." }], 7)).toEqual([{ kind: "kept", text: "One. " }, { kind: "added", text: "Tw" }]);
    expect(segments[1]).toEqual({ kind: "added", text: "new" });
    expect(excerpt([{ kind: "kept", text: "short " }])).toEqual([{ kind: "kept", text: "short " }]);
  });
});

describe("a long comparison", () => {
  it("gives up only unchanged words, and says where", () => {
    const { diff } = reviewChanges(primary(demo())).find((c) => c.ref === "answer")!;
    const short = condense(diff.segments);
    const size = (segments: { text: string }[]) => segments.reduce((n, s) => n + s.text.length, 0);
    expect(size(short)).toBeLessThan(size(diff.segments));
    const changed = (segments: typeof short) => segments.filter((s) => s.kind !== "kept");
    expect(changed(short)).toEqual(changed(diff.segments));
    for (const [i, s] of short.entries()) if (s.text !== diff.segments[i]!.text) expect(s.text).toContain("…");
  });
});

describe("the claim in the figure", () => {
  it("has a size by its length", () => {
    expect(["short", "medium", "long", "longest"]).toEqual([24, 52, 84, 120].map((n) => claimLength("x".repeat(n))));
  });

  it("is drawn in a circle, and whole on a card where one sentence is too long for that", () => {
    const bundle = digested();
    expect(draw(bundle, Summary)).toContain('data-drawn="circle"');
    const claim = `${"He will certainly end it within a few months of the move, whatever he says now, ".repeat(2)}and she knows it.`;
    expect(claim.length).toBeGreaterThan(CLAIM_LIMIT);
    bundle.digests[0].pivot!.claim = claim;
    const html = draw(bundle, Summary);
    expect(html).toContain('data-drawn="card"');
    expect(html).toContain(`<span>${claim}</span>`);
  });

  it("shows whole sentences of a passage and of the note, then More, and keeps all of it for a screen reader", () => {
    const bundle = digested();
    const note = `He is only heard through her account. ${"Nobody asked him again after the letter had come. ".repeat(4).trim()}`;
    bundle.digests[0].pivot!.missing!.note = note;
    const html = draw(bundle, Summary);
    expect(html).toContain(`<span class="sr-only print:not-sr-only">${note}</span>`);
    expect(html).toMatch(/<span>He is only heard through her account\. (?:Nobody asked him again after the letter had come\. ?)+<\/span> <span[^>]*>More<\/span>/);
  });
});

describe("what it took", () => {
  it("shows a run that stopped as stopped, with its reason and without a bar", () => {
    const bundle = stopped();
    expect(costRows(bundle).filter((r) => r.stopped).map((r) => r.arm)).toEqual(["E-claude", "E-codex"]);
    const html = draw(bundle, Summary);
    const rows = [...html.matchAll(/<li data-stopped="true".*?<\/li>/gs)].map(([row]) => row);
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row).not.toContain("bg-chart");
    expect(words(rows[1]!)).toContain("transport: The invented provider reports a usage limit. Used until then: 15 min 00 s, 8,100 tokens written (reported for 6 of 12 attempts).");
    expect(words(rows[0]!)).toContain("Its last complete version is kept.");
    // The longest run that finished sets the scale, not the one that stopped later.
    expect(html).toContain("width:100%");
    expect(draw(digested(), Summary)).not.toContain("data-stopped");
  });
});

describe("the advice", () => {
  it("has the steps and the conditions before the reasons, and two reasons in sight", () => {
    const bundle = published();
    const html = draw(bundle, Recommendation, { sources: ["digest", "analysis"] }).replace(/&#x27;/g, "'");
    const { why, next_steps } = bundle.digests![0]!.recommendation!;
    const at = (text: string) => { expect(html, text).toContain(text); return html.indexOf(text); };
    const order = [at(next_steps[0]!), at("It holds only if"), at("What would reverse it"), at(why[0]!), at(why[1]!), at("4 more reasons"), at(why[2]!)];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // Between the second and the third a part begins that is closed.
    expect(html.slice(at(why[1]!), at(why[2]!))).toContain("<details");
    expect(html.slice(at("What would reverse it"), at(why[1]!)).match(/<details/g)?.length ?? 0).toBe(html.slice(at("What would reverse it"), at(why[1]!)).match(/<\/details/g)?.length ?? 0);
    expect(html).toContain("Sources of all these reasons");
  });

  it("does the same with the recorded reasons where there is no account", () => {
    const text = words(draw(demo(), Recommendation, { sources: ["analysis"] }));
    expect(text.indexOf("What to do, in order")).toBeLessThan(text.indexOf(" Why "));
    expect(text).toMatch(/\d+ more reasons?/);
    expect(text).not.toContain("Sources of all these reasons");
  });
});

describe("drawn with a digest", () => {
  it("does not promise a strength, and sets the kinds of findings apart under a heading of their own", () => {
    const html = draw(digested(), Summary);
    expect(html).toContain("<h2>What it rests on</h2>");
    expect(words(html)).not.toMatch(/how strong/i);
    expect(html).toMatch(/<div data-kinds="true" class="[^"]*border-t[^"]*"><h3[^>]*>The 21 findings, by what they rest on<\/h3>/);
  });

  it("has the question, one headline, and the figure with its empty slot", () => {
    const html = draw(digested(), Summary, { sources: ["digest"] });
    const text = words(html);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(text).toContain("Should she turn the post down because he might leave?");
    expect(text).toContain("I already know Bramwell will leave me if I go");
    expect(text).toContain("A prediction");
    expect(text).toContain("He is only heard through her account.");
    expect(text).toContain("Not in the record");
    // The bundle does not say which passages support the claim, so nothing may read as if it did.
    expect(text).toContain("What the case turns on, and what the record says about it");
    expect(text).not.toMatch(/drawn from|support from/i);
  });

  it("never folds what qualifies a statement", () => {
    const bundle = published();
    const { conclusion, support, why_it_matters } = bundle.digests![0]!;
    const html = draw(bundle, Summary).replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
    // The first sentence of a cell is set apart; the rest follows it, whole for paper and for whoever listens.
    for (const text of [conclusion.body, ...splitLead(support.statement), why_it_matters.text]) expect(html).toContain(text);
    expect(html).not.toContain("<details");
  });

  it("leaves the slot out when nothing is missing, and the figure when there is no pivot", () => {
    const bundle = digested();
    bundle.digests[0].pivot!.missing = null;
    expect(draw(bundle, Summary)).not.toContain("Not in the record");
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

  it("marks every disputed part on the first screen, the change and the disagreement included", () => {
    const bundle = digested();
    const digest = bundle.digests[0];
    const items = [digest.conclusion, digest.support, digest.pivot!, digest.why_it_matters, digest.uncertain[0]!, digest.changed[0]!, digest.disagreements[0]!];
    // Only a topic between the models is named on the first screen.
    digest.disagreements[0]!.refs.push("codex.r1.X3");
    items.forEach((item, i) => (item.review = { status: "disputed", reviewer_model: "invented-reviewer", note: `Point ${i}.` }));
    const text = words(draw(bundle, Summary));
    items.forEach((_, i) => expect(text).toContain(`by a reviewer: Point ${i}.`));
  });

  it("says beside the conclusion whether a second model checked it", () => {
    const bundle = digested();
    expect(words(draw(bundle, Summary))).toContain("Checked by a second model");
    bundle.digests[0].conclusion.review = { status: "unreviewed", reviewer_model: null, note: null };
    expect(words(draw(bundle, Summary))).toContain("Not checked by a second model");
  });

  it("names a topic between the models, or none, and counts the topics", () => {
    const text = words(draw(published(), Summary));
    expect(text).toContain("Does the job-versus-him question need him to declare first?");
    expect(text).toContain("4 points in dispute, 1 of them between the models");
    // One is Claude against its own answer.
    expect(text).not.toContain("Is his coldness about the offer?");
    expect(words(draw(digested(), Summary))).not.toContain("What the tiredness explains");
  });

  it("puts one marker behind a sentence, and says how many sources it opens", () => {
    const html = draw(digested(), Summary);
    for (const [list] of html.matchAll(/<span class="cite-list">.*?<\/span>/gs)) expect(list.match(/<button/g)).toHaveLength(1);
    expect(html).toContain("First of 2 sources.");
  });

  it("does not count a doubt about her premise as a point against the finding that shares it", () => {
    const text = words(draw(published(), KeyFindings));
    expect(text).toContain("The recorded wording, 5 doubts about a premise");
    expect(text).toContain("5 doubts about a premise behind it");
    expect(text).not.toContain("5 points still standing");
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
    // Whose question it is, word for word. The answer speaks to the one who asked.
    expect(text).toContain("Asked: (Synthetic example: every person, place and event below is invented.) Should I turn down the Port Vellum job");
    expect(text).toContain("7 challenges between them");
    expect(html).not.toContain("post_hoc_analysis");
    expect(text).not.toContain("Why does it matter?");
  });

  it("needs no tribunal", () => {
    const html = draw(without(bare()), Summary, { sources: ["run"] });
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(words(html)).toContain("What it took");
    expect(html).not.toContain("What it rests on");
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
