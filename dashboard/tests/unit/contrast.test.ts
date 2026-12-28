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

const text = ["strong", "foreground", "muted-foreground", "faint", "primary", "critical"];
// Ground, panel, raised, floating; then the strip behind headers and controls, and the fill of what is chosen.
const surfaces = ["background", "panel", "raise", "popover", "muted", "accent"];

it.each([":root", ".dark"])("%s", (selector) => {
  const c = block(selector);
  const pairs = [
    ...text.flatMap((t) => surfaces.map((s) => [t, s, 4.5] as const)),
    ["accent-foreground", "accent", 4.5],
    ["button-foreground", "button", 4.5],
    ["primary-foreground", "primary", 4.5],
    ["strong", "highlight", 4.5],
    // Outlines of controls, bars, and the one fill that marks something.
    ...["background", "panel", "raise", "popover"].flatMap((s) => [["control", s, 3], ["chart", s, 3], ["primary-fill", s, 3]] as const),
  ] as const;
  for (const [a, b, least] of pairs) expect(contrast(c[a]!, c[b]!), `${a} on ${b}`).toBeGreaterThanOrEqual(least);
});

/** Distance between the strongest and the weakest channel: how coloured something is. */
const chroma = (hex: string) => {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...channels) - Math.min(...channels);
};

it.each([":root", ".dark"])("%s has one hue; everything else is grey", (selector) => {
  const coloured = Object.entries(block(selector)).filter(([, hex]) => chroma(hex) > 0).map(([name]) => name);
  expect(coloured.sort()).toEqual(["critical", "highlight", "primary", "primary-fill"]);
});

it("the ground is pure white and pure black", () => {
  expect(block(":root").background).toBe("#ffffff");
  expect(block(".dark").background).toBe("#000000");
});

it("less motion sets every duration and shift to zero", () => {
  const names = (text: string) => [...text.matchAll(/--((?:dur|shift)-[\w-]+): ([^;]+);/g)];
  const all = new Set(names(css).map((m) => m[1]));
  const still = names(css.split('html[data-motion="reduced"] {')[1]!.split("}")[0]!);
  expect(new Set(still.map((m) => m[1]))).toEqual(all);
  for (const [, name, value] of still) expect(parseFloat(value!), name).toBe(0);
});
