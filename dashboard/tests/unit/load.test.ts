import { describe, expect, it } from "vitest";
import { parseBundle, readablePath, validateBundle } from "@/lib/load";
import { demo, full } from "../fixtures/bundles";

describe("loading", () => {
  it("accepts the demonstration and the extended fixture", async () => {
    expect((await validateBundle(demo())).ok).toBe(true);
    const result = await validateBundle(full());
    expect(result.ok ? [] : result.problems).toEqual([]);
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
