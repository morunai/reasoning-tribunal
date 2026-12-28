import { describe, expect, it } from "vitest";
import { parseBundle, readablePath, validateBundle } from "@/lib/load";
import { demo, digested, full } from "../fixtures/bundles";

describe("loading", () => {
  it("accepts the demonstration and the extended fixture", async () => {
    expect((await validateBundle(demo())).ok).toBe(true);
    const result = await validateBundle(full());
    expect(result.ok ? [] : result.problems).toEqual([]);
  });

  it("reads version 1.0 without digests and version 1.1 with or without them", async () => {
    const old = { ...demo(), schema_version: "1.0" as const };
    delete old.digests;
    for (const bundle of [old, { ...old, digests: [] }, { ...old, schema_version: "1.1", digests: [] }, digested()]) {
      const result = await validateBundle(bundle);
      expect(result.ok ? [] : result.problems).toEqual([]);
    }
    const bad = digested();
    bad.digests[1].conclusion.refs = [];
    (bad.digests[1].support as unknown as Record<string, unknown>).score = 3;
    const result = await validateBundle(bad);
    expect(result).toMatchObject({ ok: false, summary: "This file does not match the bundle format, version 1.1." });
    expect(result.ok ? [] : result.problems.map((p) => p.path)).toEqual(expect.arrayContaining(["digests[1].conclusion.refs", "digests[1].support"]));
  });

  it("refuses two digests in one language", async () => {
    const bad = digested();
    bad.digests[1].lang = "EN";
    expect(await validateBundle(bad)).toMatchObject({ ok: false, problems: [{ path: "digests[1].lang", message: expect.stringContaining('"EN"') }], more: 0 });
  });

  it("names the place and the reason of a problem", async () => {
    const bad = demo();
    (bad.arms[5]!.tribunal!.findings[0] as { status: string }).status = "certain";
    (bad.case as unknown as Record<string, unknown>).mood = "blue";
    const result = await validateBundle(bad);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toContainEqual({ path: "case", message: 'must NOT have additional properties: "mood"' });
    const status = result.problems.find((p) => p.path === "arms[5].tribunal.findings[0].status");
    expect(status?.message).toMatch(/allowed values: documented, user_reported/);
  });

  it("refuses what is not a bundle, without repeating it", async () => {
    const broken = await parseBundle('{"secret words": ');
    expect(broken).toMatchObject({ ok: false, summary: "This file is not valid JSON." });
    for (const text of ["[]", "null", "3", "{}"]) expect((await parseBundle(text)).ok).toBe(false);
    const later = await validateBundle({ ...demo(), schema_version: "2.0" });
    expect(later).toMatchObject({ ok: false, summary: expect.stringContaining('"2.0"') });
  });

  it("limits the list", async () => {
    const bad = demo() as unknown as { case: { entries: unknown[] } };
    bad.case.entries = Array.from({ length: 100 }, () => 1);
    const result = await validateBundle(bad);
    expect(result.ok ? null : [result.problems.length, result.more]).toEqual([40, 60]);
  });

  it("writes paths as in code", () => {
    expect(readablePath("/arms/3/roles/a~1b")).toBe("arms[3].roles.a/b");
    expect(readablePath("")).toBe("(whole file)");
  });
});
