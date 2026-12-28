/** The two halves of the app: addresses, tools, parts of the Reader and the numbers on its page. */
import { describe, expect, it } from "vitest";
import { href, parseHash, redirect } from "@/app/router";
import { toolOf, TOOLS } from "@/app/tools";
import { digestFor, readerOutline, READER_PARTS } from "@/lib/narrative";
import { createResolver } from "@/lib/resolver";
import { presentSections, SECTIONS } from "@/reader/parts";
import { readerRefs } from "@/reader/refs";
import { bare, demo, digested } from "../fixtures/bundles";

describe("addresses", () => {
  it("starts in the Reader", () => {
    for (const hash of ["", "#", "#/", "#/reader"]) {
      expect(parseHash(hash).path).toBe("reader");
      expect(toolOf(parseHash(hash).path)).toBeNull();
      expect(redirect(hash)).toBeNull();
    }
  });

  it("sends every address of the first dashboard to its new home, with its parameters", () => {
    expect(redirect("#/overview")).toBe("#/reader");
    expect(redirect("#/evidence?cited=D%3AF1")).toBe("#/research/evidence?cited=D%3AF1");
    expect(redirect("#/graph?focus=F3")).toBe("#/research/argument?focus=F3");
    expect(redirect("#/timeline")).toBe("#/research/timeline");
    expect(redirect("#/hypotheses?layout=board&h=H2")).toBe("#/research/hypotheses?layout=board&h=H2");
    expect(redirect("#/decision")).toBe("#/research/decision-study?tab=recommendation");
    expect(redirect("#/benchmark?tab=record")).toBe("#/research/benchmark?tab=record");
    expect(redirect("#/benchmark?tab=study")).toBe("#/research/decision-study?tab=study");
    expect(redirect("#/research")).toBe("#/research/evidence");
  });

  it("leaves every new address alone, and no redirect leads to another one", () => {
    for (const { id } of TOOLS) {
      expect(redirect(href(`research/${id}`))).toBeNull();
      expect(toolOf(`research/${id}`)?.id).toBe(id);
    }
    for (const old of ["overview", "evidence", "graph", "timeline", "hypotheses", "decision", "benchmark", "research"]) expect(redirect(redirect(`#/${old}`)!)).toBeNull();
    // An unknown tool is the first one, an unknown path the Reader.
    expect(toolOf("research/nothing")).toBe(TOOLS[0]);
    expect(toolOf("nothing")).toBeNull();
  });
});

describe("the Reader", () => {
  it("has a section for every part of the outline, in its order, and the way on at the end", () => {
    expect(SECTIONS.map((s) => s.id)).toEqual([...READER_PARTS, "deeper"]);
  });

  it("leaves out what the bundle has nothing for", () => {
    const ids = (bundle = demo()) => presentSections(readerOutline(bundle)).map((s) => s.id);
    expect(ids()).toContain("recommendation");
    expect(ids(bare())).not.toContain("recommendation");
    const alone = bare();
    alone.arms = alone.arms.filter((a) => !a.tribunal);
    alone.bundle.primary_arm = null;
    expect(ids(alone)).toEqual(["summary", "method", "deeper"]);
  });

  it("lists only references that lead somewhere, those of the digest first", () => {
    for (const bundle of [demo(), digested()]) {
      const resolver = createResolver(bundle);
      const digest = digestFor(bundle);
      const run = bundle.arms.find((a) => a.id === bundle.bundle.primary_arm)!.tribunal;
      const refs = readerRefs(bundle, digest, run);
      expect(refs.filter((ref) => !resolver.resolveRef(ref))).toEqual([]);
      expect(refs[0]).toBe(digest ? digest.conclusion.refs[0] : "answer");
    }
  });
});
