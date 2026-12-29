/** Six sizes of text below the headings. Others cannot be told apart by eye and only make neighbours look uneven. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../../src", import.meta.url));
const SCALE = [11, 13, 14, 16, 17, 20];

it("uses no size of text beside the scale", () => {
  const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((name) => /\.(tsx|css)$/.test(name));
  expect(files.length).toBeGreaterThan(50);
  const wrong = files.flatMap((name) => {
    const text = readFileSync(join(SRC, name), "utf8");
    return [...text.matchAll(/text-\[([\d.]+)px\]|font-size:\s*([\d.]+)px/g)].flatMap(([found, a, b]) => (SCALE.includes(Number(a ?? b)) ? [] : [`${name}: ${found}`]));
  });
  expect(wrong).toEqual([]);
});
