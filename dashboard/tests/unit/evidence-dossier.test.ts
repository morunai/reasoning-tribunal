import { expect, it } from "vitest";
import { challengesOf, changesBeneath, changesInReply, historyOf, objectionsOf, quotesBehind, quotesOf, standingText } from "../../src/evidence/dossier";
import type { TribunalRun } from "../../src/lib/bundle-types";
import { createResolver } from "../../src/lib/resolver";
import { demo } from "../fixtures/bundles";

const run = (): TribunalRun => demo().arms.find((arm) => arm.id === "D")!.tribunal!;
const finding = (from: TribunalRun, id: string) => from.findings.find((f) => f.id === id)!;

it("lists the challenges that the run traced beneath a finding, each once", () => {
  const all = run();
  for (const f of all.findings) {
    const { own, beneath } = challengesOf(all, f);
    expect(own).toEqual([]);
    expect(beneath.map((c) => c.ref).sort()).toEqual([...f.trace.challenges].sort());
  }
  all.challenges[0]!.target = "F1";
  expect(challengesOf(all, finding(all, "F1")).own).toEqual([all.challenges[0]]);
});

it("says how many stand next to how many there are", () => {
  expect(standingText([])).toBe("none recorded");
  expect(standingText([{ standing: true }, { standing: false }])).toBe("2; 1 still stands");
  expect(standingText([{ standing: false }])).toBe("1; none still stands");
});

it("connects two versions of a finding by equal words only, never by number", () => {
  const all = run();
  expect(historyOf(all, finding(all, "F1"))).toEqual({ kind: "unchanged", id: "F1" });
  const corrected = historyOf(all, finding(all, "F13"));
  expect(corrected).toMatchObject({ kind: "corrected", sameId: { id: "F13" } });
  all.earlier_synthesis!.findings[0]!.id = "F40";
  expect(historyOf(all, finding(all, "F1"))).toEqual({ kind: "unchanged", id: "F40" });
  all.earlier_synthesis = null;
  expect(historyOf(all, finding(all, "F13"))).toEqual({ kind: "single" });
});

it("finds the changes beneath a finding and those made in reply to a challenge", () => {
  const all = run();
  expect(changesBeneath(all, finding(all, "F3")).map((c) => c.ref)).toEqual(["claude.S3"]);
  expect(changesBeneath(all, finding(all, "F8"))).toEqual([]);
  const challenge = (ref: string) => all.challenges.find((c) => c.ref === ref)!;
  expect(changesInReply(all, challenge("claude.r1.X2")).map((c) => c.ref)).toEqual(["claude.S11"]);
  expect(changesInReply(all, challenge("claude.X1"))).toEqual([]);
});

it("keeps apart objections to the present wording and to an earlier one", () => {
  const all = run();
  expect(objectionsOf(all, "F13").present).toEqual([]);
  expect(objectionsOf(all, "F13").earlier.map((o) => o.id)).toEqual(["audit1.O3"]);
  expect(objectionsOf(all, "synthesis").present.map((o) => o.id)).toEqual(["audit1.O1"]);
  expect(objectionsOf(all, "F1")).toEqual({ present: [], earlier: [] });
});

it("finds words of the input behind an object that quotes none itself", () => {
  const resolver = createResolver(demo());
  const resolve = (ref: string) => resolver.resolveRef(ref, "D");
  const answer = resolve("answer")!;
  expect(quotesOf(answer)).toEqual([]);
  const behind = quotesBehind(answer, resolve);
  expect(behind.length).toBeGreaterThan(3);
  // In the order of what the answer names, each passage once, and always with the finding that quotes it.
  expect(behind[0]!.of.ref).toBe(run().answer.basis[0]);
  expect(new Set(behind.map(({ quote }) => `${quote.entry_ids.join()}|${quote.text}`)).size).toBe(behind.length);
  for (const { of, quote } of behind) expect(quotesOf(of)).toContain(quote);
});
