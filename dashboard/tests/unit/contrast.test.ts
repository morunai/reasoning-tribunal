/** WCAG AA for every pair of text and surface that the style sheet defines, in both appearances and both themes. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8");
const all = (selector: string) => {
  const body = css.split(`${selector} {`)[1]!.split("}")[0]!;
  return Object.fromEntries([...body.matchAll(/--([\w-]+): ([^;]+);/g)].map((m) => [m[1]!, m[2]!]));
};
const colours = (selector: string) => Object.fromEntries(Object.entries(all(selector)).filter(([, value]) => /^#[0-9a-f]{6}$/.test(value)));
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((n) => {
    const v = n / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
};

const LOOKS = {
  "Mono, light": ":root",
  "Mono, dark": ".dark",
  "Glow, light": ':root[data-appearance="glow"]',
  "Glow, dark": '.dark[data-appearance="glow"]',
};
const text = ["strong", "foreground", "muted-foreground", "faint", "primary", "critical"];
// Ground, both ends of a panel, raised, floating; the strip behind headers and controls, the fill of what is chosen, the line that came.
const surfaces = ["background", "panel", "panel-top", "raise", "popover", "muted", "accent", "segment", "added"];
const grounds = ["background", "panel", "panel-top", "raise", "popover"];

describe.each(Object.entries(LOOKS))("%s", (_, selector) => {
  const c = colours(selector);
  const pairs = [
    ...text.flatMap((t) => surfaces.map((s) => [t, s, 4.5] as const)),
    // The hero: each half of the headline and every stop of its gradient, and the words of the claim at both of its ends.
    ...["headline-first", "headline-from", "headline-via", "headline-to"].map((t) => [t, "background", 4.5] as const),
    ...["strong", "muted-foreground", "primary"].flatMap((t) => [[t, "claim-top", 4.5], [t, "claim", 4.5]] as const),
    ["accent-foreground", "accent", 4.5],
    ["button-foreground", "button", 4.5],
    ["primary-foreground", "primary", 4.5],
    ["strong", "highlight", 4.5],
    ["added-sign", "added", 4.5],
    // Outlines of controls, bars, units, and what marks the place where one is.
    ...["control", "chart", "unit", "mark", "primary-fill"].flatMap((t) => grounds.map((s) => [t, s, 3] as const)),
    ["on-fill", "primary-fill", 3],
  ] as const;
  it.each(pairs)("%s on %s", (a, b, least) => expect(contrast(c[a]!, c[b]!)).toBeGreaterThanOrEqual(least));
});

it("every look sets every colour, so that none shows through from another", () => {
  // The first block also holds the sizes.
  const names = Object.keys(all(".dark"));
  expect(names.filter((name) => !(name in all(":root")))).toEqual([]);
  for (const selector of [LOOKS["Glow, light"], LOOKS["Glow, dark"]]) expect(Object.keys(all(selector)).filter((name) => !name.startsWith("corner-"))).toEqual(names);
});

/** Distance between the strongest and the weakest channel: how coloured something is. */
const chroma = (hex: string) => Math.max(...channels(hex)) - Math.min(...channels(hex));

it.each([":root", ".dark"])("Mono, %s: one hue, which is blue; everything else is grey, and nothing glows but the rim", (selector) => {
  const c = colours(selector);
  expect(Object.keys(c).filter((name) => chroma(c[name]!) > 0).sort()).toEqual(["critical", "primary", "primary-fill"]);
  // Blue, not violet: there is more green than red in it.
  for (const name of ["primary", "primary-fill"]) {
    const [r, g, b] = channels(c[name]!);
    expect(b!).toBeGreaterThan(g!);
    expect(g!).toBeGreaterThan(r!);
  }
  expect(all(selector).glow).toBe("transparent");
  expect(new Set([c.strong, c["headline-from"], c["headline-via"], c["headline-to"]]).size).toBe(1);
  expect(c.panel).toBe(c["panel-top"]);
});

it("the ground of Mono is pure white and pure black", () => {
  expect(colours(":root").background).toBe("#ffffff");
  expect(colours(".dark").background).toBe("#000000");
});

it("no component and no other style sheet names a colour", async () => {
  const files = Object.entries(import.meta.glob<string>(["../../src/**/*.{ts,tsx,css}", "!../../src/styles/tokens.css", "!../../src/lib/bundle-types.ts"], { query: "?raw", import: "default", eager: true }));
  expect(files.length).toBeGreaterThan(80);
  const named = /(?<![\w&/])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b(?!-)|\b(?:rgba?|hsla?|oklch|oklab)\(|\b(?:bg|text|border|fill|stroke|from|to|via|ring|shadow|outline)-(?:white|black|(?:gray|zinc|slate|neutral|red|green|blue|violet|indigo|purple)-\d+)\b|(?<!\w)dark:/i;
  const wrong = files.flatMap(([path, content]) =>
    path.includes("/knowns/") ? [] : content.split("\n").flatMap((line, i) => (named.test(line) && !/mask/.test(line) ? [`${path}:${i + 1} ${line.trim()}`] : [])),
  );
  expect(wrong).toEqual([]);
});

it("less motion sets every duration and shift to zero", () => {
  const names = (text: string) => [...text.matchAll(/--((?:dur|shift)-[\w-]+): ([^;]+);/g)];
  const every = new Set(names(css).map((m) => m[1]));
  const still = names(css.split('html[data-motion="reduced"] {')[1]!.split("}")[0]!);
  expect(new Set(still.map((m) => m[1]))).toEqual(every);
  for (const [, name, value] of still) expect(parseFloat(value!), name).toBe(0);
});
