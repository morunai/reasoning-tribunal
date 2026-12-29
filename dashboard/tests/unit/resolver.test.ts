import { describe, expect, it } from "vitest";
import { createResolver, tribunalArms } from "@/lib/resolver";
import { demo, digested, full } from "../fixtures/bundles";

const bundle = full();
const resolver = createResolver(bundle);

it("finds the statement a digest turns on, in each language, and keeps it out of the search", () => {
  const own = createResolver(digested());
  for (const { lang, pivot } of digested().digests) {
    expect(own.resolveRef(`pivot:${lang}`)).toMatchObject({ kind: "pivot", text: pivot!.claim, origin: "post_hoc_analysis", lang });
  }
  expect(own.resolveRef("pivot:xx")).toBeNull();
  expect(own.all().some((o) => o.kind === "pivot")).toBe(false);
});

describe("resolveRef", () => {
  it.each([
    ["F3", "finding", "D:F3"],
    ["C:F3", "finding", "C:F3"],
    ["claude.S1", "statement", "D:claude.S1"],
    ["codex.C4", "ledger_item", "D:codex.C4"],
    ["claude.X1", "challenge", "D:claude.X1"],
    ["claude.r1.X2", "challenge", "D:claude.r1.X2"],
    ["audit1.O2", "objection", "D:audit1.O2"],
    ["OQ1", "open_question", "D:OQ1"],
    ["CC1", "change_condition", "D:CC1"],
    ["C:NS1", "next_step", "C:NS1"],
    ["claude.answer", "participant_answer", "D:claude.answer"],
    ["claude", "participant", "D:claude"],
    ["answer", "answer", "D:answer"],
    ["framing", "framing", "D:framing"],
    ["synthesis", "synthesis", "D:synthesis"],
    ["H1", "hypothesis", "H1"],
    ["E0002", "entry", "E0002"],
    ["offer-letter:3", "entry", "offer-letter:3"],
  ])("%s is a %s", (ref, kind, id) => {
    expect(resolver.resolveRef(ref)).toMatchObject({ kind, id });
  });

  it("looks a bare reference up in the given run, and lets a prefix win", () => {
    expect(resolver.resolveRef("F1", "C")).toMatchObject({ arm: "C" });
    expect(resolver.resolveRef("D:F1", "C")).toMatchObject({ arm: "D" });
  });

  it("gives null for what is not there", () => {
    for (const ref of ["F99", "A:F1", "OQ0", "OQ99", "H9", "", ":", "constructor"]) expect(resolver.resolveRef(ref)).toBeNull();
    expect(resolver.resolveRef("claude.r1.X2", "C")).toBeNull();
  });

  it("can open everything it lists", () => {
    for (const item of resolver.all()) expect(resolver.resolveRef(item.id)?.id).toBe(item.id);
  });

  it("resolves every reference that the runs of the demonstration record", () => {
    for (const { id, tribunal: run } of tribunalArms(bundle)) {
      const refs = [
        ...run.answer.basis,
        ...run.findings.flatMap((f) => [...f.derived_from, ...Object.values(f.trace).flat(), ...f.quotes.flatMap((q) => q.entry_ids)]),
        ...run.statements.flatMap((s) => [s.participant, ...s.basis]),
        ...run.challenges.flatMap((c) => [c.target, ...c.moved_to]),
        ...run.graph.nodes.map((n) => n.ref),
      ];
      for (const ref of refs) expect(resolver.resolveRef(ref, id), ref).not.toBeNull();
    }
  });

  it("works for a bundle without a tribunal result", () => {
    const none = demo();
    none.bundle.primary_arm = null;
    for (const arm of none.arms) arm.tribunal = null;
    const empty = createResolver(none);
    expect(empty.resolveRef("F1")).toBeNull();
    expect(empty.resolveRef("question:1")).toMatchObject({ kind: "entry" });
    expect(tribunalArms(none)).toEqual([]);
  });
});

describe("links in the other direction", () => {
  it("agrees with what the objects themselves say", () => {
    const run = bundle.arms.find((arm) => arm.id === "D")!.tribunal!;
    const challenge = run.challenges.find((c) => c.target === "claude.S3")!;
    expect(resolver.backlinks("claude.S3", "D").challenges).toContain(challenge.ref);
    expect(resolver.backlinks(run.answer.basis[0]!, "D").answer).toBe(true);
    for (const finding of run.findings) {
      for (const quote of finding.quotes) {
        for (const entry of quote.entry_ids) expect(resolver.citations(entry, "D").findings).toContain(finding.id);
      }
    }
  });

  it("keeps runs apart", () => {
    expect(resolver.citations("context:7", "D")).not.toEqual(resolver.citations("context:7", "C"));
    expect(resolver.citations("context:7", "A")).toMatchObject({ findings: [], challenges: [] });
  });
});
