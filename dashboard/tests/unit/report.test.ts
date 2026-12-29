import { describe, expect, it } from "vitest";
import { headings } from "@/lib/headings";
import { lowerHeadings, researchReport, researchSections } from "@/lib/report";
import { createResolver, tribunalArms } from "@/lib/resolver";
import { bare, demo, digested, full, published, stopped } from "../fixtures/bundles";

describe("research report", () => {
  it("holds every finding, challenge, objection and limitation", () => {
    const bundle = full();
    const report = researchReport(bundle);
    for (const { tribunal: run } of tribunalArms(bundle)) {
      for (const f of run.findings) expect(report).toContain(`**${f.id}**`);
      for (const c of run.challenges) expect(report).toContain(`- ${c.ref} against `);
      for (const o of run.objections) expect(report).toContain(`- ${o.id} against `);
      expect(report.split("still stands: yes".replace("still", "Still")).length - 1).toBeGreaterThanOrEqual(run.challenges.filter((c) => c.standing).length);
    }
    for (const hash of Object.values(bundle.bundle.sources[0]!.frozen_sha256)) expect(report).toContain(hash);
    expect(report).toContain("## Decision Study");
    expect(report).toContain("no participant was asked to reply");
    expect(report).not.toContain("[[");
    expect(report).not.toMatch(/undefined|\[object|NaN/);
  });

  it("marks a run that stopped beside its numbers, gives the reason, and has no multiple of it", () => {
    const report = researchReport(stopped());
    expect(report).toContain("stopped, failed (transport: The invented provider reports a usage limit)");
    expect(report).toMatch(/\| E-codex \(stopped\) \| 10 \| 12 \|.*6 of 12 attempts/);
    expect(report).toContain("| E-codex (stopped) | stopped | stopped | stopped | stopped |");
    expect(report).toContain("not the cost of a finished run");
    expect(researchReport(demo())).not.toContain("(stopped)");
  });

  it("holds every score, and does not turn an empty list into a statement", () => {
    const bundle = demo();
    const report = researchReport(bundle);
    const { assessment } = bundle.decision_study!;
    for (const { note } of assessment!.scores!) expect(report).toContain(note!.slice(0, 11).trim());
    expect(report.split("Assessor 2: ").length - 1).toBe(assessment!.scores!.length / 2);
    expect(report).toContain("by the study's own rule; see the notes");
    expect(report).not.toContain("added nothing material");
    expect(report).toContain("no condition is listed separately; see the statement");
    expect(report).toContain("- **O4 ");
  });

  it("writes links that all resolve", () => {
    const bundle = full();
    const resolver = createResolver(bundle);
    const refs = [...researchReport(bundle, { links: true }).matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1]!);
    expect(refs.length).toBeGreaterThan(500);
    expect(refs.filter((ref) => !resolver.resolveRef(ref))).toEqual([]);
  });

  it("marks the layer of each part", () => {
    const origins = Object.fromEntries(researchSections(full()).map((s) => [headings(s.markdown)[0]?.text ?? "title", s.origin]));
    expect(origins).toMatchObject({ title: null, "Hypotheses written after the run": "post_hoc_analysis", Decision: "decision_recommendation", "Decision Study": "decision_recommendation", Reproducibility: null });
    expect(researchSections(bare()).some((s) => s.origin !== null && s.origin !== "experiment")).toBe(false);
  });

  it("warns in a private report and shows bundle text as text", () => {
    const bundle = demo();
    bundle.bundle.synthetic = false;
    bundle.case.question = "# Not a heading\n\n1. <b>not bold</b> | *plain* [[F1]]";
    const report = researchReport(bundle);
    expect(report).toContain("**Private data.**");
    expect(report).toContain("\\# Not a heading");
    expect(report).toContain("1\\. \\<b\\>not bold\\</b\\> \\| \\*plain\\* \\[\\[F1\\]\\]");
  });

  it("has the whole plain-language account, with what was checked of it", () => {
    const report = researchReport(published());
    const digest = published().digests![0]!;
    expect(report).toContain("## Plain-language account, written after the run (en)");
    expect(report).toContain("by her own account, he has not said so");
    expect(report).toContain("A second model checked 14 of 34 items.");
    expect(report).toContain("Not in the record: ");
    for (const { title } of [...digest.key_findings, ...digest.revealed, ...digest.changed]) expect(report).toContain(title.replace(/"/g, '"').slice(0, 12));
    // One section for each language.
    expect(researchReport(digested()).match(/^## Plain-language account/gm)).toHaveLength(2);
    expect(researchReport(demo())).not.toContain("Plain-language account");
  });

  it("names the state of a condition, never on or off", () => {
    const report = researchReport(demo());
    expect(report).not.toMatch(/\((?:on|off) by default\)/);
    expect(report).toMatch(/A1 .*\(not established\)/);
    expect(report).toMatch(/A4 .*\(assumed\)/);
  });

  it("gives every heading of the page a name of its own, and skips no level", () => {
    const taken = new Map<string, number>();
    const all = researchSections(published(), { links: true }).flatMap((s) => headings(s.markdown, [1, 2, 3, 4, 5, 6], taken));
    expect(new Set(all.map((h) => h.id)).size).toBe(all.length);
    all.forEach((h, i) => i && expect(h.level - all[i - 1]!.level, h.text).toBeLessThanOrEqual(1));
  });

  it("sets headings lower, but not in code", () => {
    expect(lowerHeadings("# A\n```\n# b\n```\n#### C")).toBe("#### A\n```\n# b\n```\n###### C");
  });
});

it("lists headings as the page names them", () => {
  expect(headings("# T\n## Kết quả: *một* [[F1]]\n```\n## no\n```\n")).toEqual([{ level: 2, text: "Kết quả: một", id: "h-kết-quả-một" }]);
});
