import { describe, expect, it } from "vitest";
import { createResolver } from "../../src/lib/resolver";
import { citedIn, grouped, ordered, pieces, quotedWords, readingsOf, wordsOfRun } from "../../src/research/evidence/model";
import { demo, full } from "../fixtures/bundles";

const bundle = demo();
const run = bundle.arms.find((arm) => arm.id === "D")!.tribunal!;
const resolver = createResolver(bundle);

describe("a passage in pieces", () => {
  const text = "The gate is fixed. The gate squeaks.";
  it("loses nothing, whatever is marked", () => {
    for (const [quoted, term] of [[[], ""], [["The gate is fixed."], "gate"], [["gate is", "is fixed"], "THE"], [["not there"], "x"]] as [string[], string][])
      expect(pieces(text, quoted, term).map((piece) => piece.text).join("")).toBe(text);
  });
  it("marks quoted words and searched words apart from each other", () => {
    expect(pieces(text, ["The gate is fixed."], "gate").filter((piece) => piece.hit).map((piece) => [piece.text, piece.quoted])).toEqual([["gate", true], ["gate", false]]);
    // Two quotations that overlap are one stretch.
    expect(pieces(text, ["gate is", "is fixed"], "")).toContainEqual({ text: "gate is fixed", quoted: true, hit: false });
  });
  it("finds the recorded quotations of the demonstration in their passages", () => {
    const words = wordsOfRun(run);
    for (const [id, texts] of words) {
      const entry = bundle.case.entries.find((e) => e.id === id)!;
      for (const quote of texts) expect(entry.text).toContain(quote);
    }
    expect([...quotedWords(run.findings.find((f) => f.id === "F4")!.quotes)]).toEqual([["context:15", ["I haven't told Bramwell about the trial part."]]]);
  });
});

describe("what quotes a passage", () => {
  it("names every one of them, findings first", () => {
    const cited = citedIn(resolver, "context:7", "D");
    expect(cited.refs).toHaveLength(cited.findings + cited.challenges + cited.statements + cited.premises);
    expect(cited.refs[0]).toMatch(/^F\d/);
    expect(cited.refs.filter((ref) => !resolver.resolveRef(ref, "D"))).toEqual([]);
    expect(citedIn(resolver, "context:7", null).refs).toEqual([]);
  });
});

describe("order", () => {
  const { entries } = full().case;
  it("keeps the source order and names each source once", () => {
    const groups = grouped(entries, "source");
    expect(groups.map((group) => group.source)).toEqual(["question", "context", "offer-letter.md", "letters.txt"]);
    expect(groups.flatMap((group) => group.entries)).toEqual(entries);
    expect(grouped([], "sent")).toEqual([]);
  });
  it("puts undated passages after the dated ones, in their own order", () => {
    const sorted = ordered(entries, "sent", () => 0);
    expect(sorted.slice(0, 3).map((e) => e.id)).toEqual(["E0001", "E0002", "E0003"]);
    expect(sorted.slice(3)).toEqual(entries.filter((e) => !e.sent));
    expect(ordered(entries, "quoted", (e) => (e.id === "E0002" ? 1 : 0))[0]!.id).toBe("E0002");
  });
});

describe("words that the readers classed differently", () => {
  it("stand at the passage they are from, with how each of them read them", () => {
    const found = readingsOf(run, bundle.case.entries);
    expect([...found.values()].flat()).toHaveLength(run.reading_conflicts.length);
    expect(found.get("context:15")).toHaveLength(2);
    expect(found.get("context:9")).toEqual([
      { text: "Things have been odd since the winter anyway.", ways: [{ ref: "claude.C13", by: "claude", kind: "reported_event" }, { ref: "codex.C14", by: "codex", kind: "stated_belief" }] },
    ]);
    for (const [id, readings] of found) for (const { text } of readings) expect(bundle.case.entries.find((e) => e.id === id)!.text).toContain(text);
  });
});
