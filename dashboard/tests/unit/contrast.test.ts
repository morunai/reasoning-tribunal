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
const surfaces = ["background", "panel", "popover"];

it.each([":root", ".dark"])("%s", (selector) => {
  const c = block(selector);
  const pairs = [
    ...text.flatMap((t) => surfaces.map((s) => [t, s, 4.5] as const)),
    ["muted-foreground", "muted", 4.5],
    ["muted-foreground", "accent", 4.5],
    ["accent-foreground", "accent", 4.5],
    ["primary", "accent", 4.5],
    ["primary-foreground", "primary", 4.5],
    ["foreground", "mark", 4.5],
    // Parts of controls and charts.
    ["border-strong", "background", 3],
    ["chart", "background", 3],
  ] as const;
  for (const [a, b, least] of pairs) expect(contrast(c[a]!, c[b]!), `${a} on ${b}`).toBeGreaterThanOrEqual(least);
});
