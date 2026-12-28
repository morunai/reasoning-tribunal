import { describe, expect, it } from "vitest";
import { headings } from "@/lib/headings";
import { lowerHeadings, researchReport, researchSections } from "@/lib/report";
import { createResolver, tribunalArms } from "@/lib/resolver";
import { bare, demo, full } from "../fixtures/bundles";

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

  it("sets headings lower, but not in code", () => {
    expect(lowerHeadings("# A\n```\n# b\n```\n#### C")).toBe("#### A\n```\n# b\n```\n###### C");
  });
});

it("lists headings as the page names them", () => {
  expect(headings("# T\n## Kết quả: *một* [[F1]]\n```\n## no\n```\n")).toEqual([{ level: 2, text: "Kết quả: một", id: "h-kết-quả-một" }]);
});
