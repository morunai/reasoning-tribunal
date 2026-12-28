/** WCAG AA for every pair of text and surface that the style sheet defines. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8");
const block = (selector: string) => {
  const body = css.split(`${selector} {`)[1]!.split("}")[0]!;
  return Object.fromEntries([...body.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]));
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
};

const text = [
  "foreground",
  "muted-foreground",
  "primary",
  "critical",
  "flag",
  ...["direct_evidence", "self_report", "inference", "hypothesis", "normative", "unresolved"].map((c) => `ep-${c}`),
  ...["cites", "challenges", "objects", "revises"].map((r) => `rel-${r}`),
];
// Canvas, surface, active object; then the strip behind headers and rows, and the fill of what is chosen in a list.
const surfaces = ["background", "panel", "popover", "muted", "accent"];
const objects = ["background", "panel", "popover"];

/** Lightness as the eye sees it (CIE L*), 0 to 100. */
const lightness = (hex: string) => {
  const y = luminance(hex);
  return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
};
/** Distance between the strongest and the weakest channel: how coloured a surface is. */
const chroma = (hex: string) => {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...channels) - Math.min(...channels);
};

it.each([":root", ".dark"])("%s", (selector) => {
  const c = block(selector);
  const pairs = [
    ...text.flatMap((t) => surfaces.map((s) => [t, s, 4.5] as const)),
    ["accent-foreground", "accent", 4.5],
    ["primary-foreground", "primary", 4.5],
    ["foreground", "mark", 4.5],
    // Parts of controls and charts.
    ...objects.flatMap((s) => [["border-strong", s, 3], ["chart", s, 3]] as const),
  ] as const;
  for (const [a, b, least] of pairs) expect(contrast(c[a]!, c[b]!), `${a} on ${b}`).toBeGreaterThanOrEqual(least);
});

it.each([[":root", 2.5], [".dark", 5]] as const)("surfaces of %s are told apart by lightness, not by colour", (selector, step) => {
  const c = block(selector);
  const [canvas, surface, active] = objects.map((name) => lightness(c[name]!));
  expect(surface! - canvas!).toBeGreaterThanOrEqual(step);
  expect(active! - surface!).toBeGreaterThanOrEqual(step);
  for (const name of objects) expect(chroma(c[name]!), name).toBeLessThanOrEqual(25);
});

it("less motion sets every duration and shift to zero", () => {
  const names = (text: string) => [...text.matchAll(/--((?:dur|shift)-[\w-]+): ([^;]+);/g)];
  const all = new Set(names(css).map((m) => m[1]));
  const still = names(css.split('html[data-motion="reduced"] {')[1]!.split("}")[0]!);
  expect(new Set(still.map((m) => m[1]))).toEqual(all);
  for (const [, name, value] of still) expect(parseFloat(value!), name).toBe(0);
});
