/** The shared parts, rendered to text. */
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BriefBlock } from "@/components/shared/brief-block";
import { BarSet, UnitStrip } from "@/components/shared/charts";
import { compareWording } from "@/lib/narrative";
import { DiffText } from "@/components/shared/diff";
import { DisclosureSection } from "@/components/shared/disclosure";
import { LayerObject } from "@/components/shared/layer-mark";
import { StatusWord } from "@/components/shared/status";
import { Headline } from "@/components/shared/two-tone";
import type { Finding, ReviewedLink } from "@/lib/bundle-types";
import { OBJECT_STATUS, ORIGIN, type ObjectStatus } from "@/lib/labels";
import { findingStatus, firstConfirmed } from "@/lib/selectors";

it("a layer is told by an attribute and by its label", () => {
  for (const origin of ["experiment", "post_hoc_analysis", "decision_recommendation"] as const) {
    const html = renderToStaticMarkup(<LayerObject origin={origin}>Text</LayerObject>);
    expect(html).toContain(`data-origin="${origin}"`);
    expect(html).toContain(ORIGIN[origin].label);
    expect(html).not.toContain("data-selected");
  }
  const selected = renderToStaticMarkup(<LayerObject origin="experiment" selected>Text</LayerObject>);
  expect(selected).toContain("data-selected");
});

it("a status has a glyph and a word", () => {
  for (const status of Object.keys(OBJECT_STATUS) as ObjectStatus[]) {
    const html = renderToStaticMarkup(<StatusWord status={status} />);
    expect(html).toContain("<svg");
    expect(html).toContain(OBJECT_STATUS[status].label);
  }
});

it("a brief block numbers only when asked, and says what an empty list means", () => {
  const items = [{ text: "Ask first.", aside: "by Friday" }, { text: "Then wait." }];
  const numbered = renderToStaticMarkup(<BriefBlock title="Next actions" items={items} numbered empty="Nothing listed." />);
  expect(numbered).toContain("<ol");
  expect(numbered).toContain(">02<");
  expect(numbered).toContain("by Friday");
  const plain = renderToStaticMarkup(<BriefBlock title="Unresolved" items={items} empty="Nothing listed." />);
  expect(plain).toContain("<ul");
  expect(plain).not.toContain("01");
  expect(renderToStaticMarkup(<BriefBlock title="Unresolved" items={[]} empty="Nothing listed." />)).toContain("Nothing listed.");
});

it("a disclosure is closed at first, and draws lazy content only when open", () => {
  const closed = renderToStaticMarkup(<DisclosureSection title="All reasons" hint="7 reasons">Inside</DisclosureSection>);
  expect(closed).not.toContain(" open");
  expect(closed).toContain("Inside");
  expect(renderToStaticMarkup(<DisclosureSection title="Map" lazy>Inside</DisclosureSection>)).not.toContain("Inside");
  expect(renderToStaticMarkup(<DisclosureSection title="Map" lazy defaultOpen>Inside</DisclosureSection>)).toContain("Inside");
});

const finding = (more: object) => ({ contested: false, epistemic_class: "direct_evidence", trace: { serious_challenges: [] }, ...more }) as unknown as Finding;

it("reads a status from what is recorded, or gives none", () => {
  expect(findingStatus(finding({}))).toBe("established");
  expect(findingStatus(finding({ contested: true }))).toBe("contested");
  expect(findingStatus(finding({ epistemic_class: "unresolved" }))).toBe("unresolved");
  expect(findingStatus(finding({ epistemic_class: "inference" }))).toBeNull();
  expect(findingStatus(finding({ trace: { serious_challenges: ["claude.X1"] } }))).toBeNull();
});

it("takes the first confirmed link in the given order", () => {
  const links = (["disputed", "confirmed", "confirmed"] as const).map((status, i) => ({ ref: `F${i}`, review: { status } })) as unknown as ReviewedLink[];
  expect(firstConfirmed(links)).toBe(links[1]);
  expect(firstConfirmed(links.slice(0, 1))).toBeNull();
});

it("a comparison marks what went and what is new, and stands whole where too little is shared", () => {
  const { segments } = compareWording("He will leave her if she goes away.", "He may leave her if she goes away.");
  const words = (side?: "before" | "after") => renderToStaticMarkup(<DiffText segments={segments} side={side} />);
  expect(words()).toMatch(/<del[^>]*>will <\/del>.*<ins[^>]*>may<\/ins>/);
  expect(words("before")).not.toContain("<ins");
  expect(words("after")).not.toContain("<del");
  // Too little in common: the review window then shows both texts whole.
  expect(compareWording("One thing entirely.", "Quite another matter, told at length.").inline).toBe(false);
});

it("bars and units carry their numbers as text, and a missing value is said", () => {
  const bars = renderToStaticMarkup(<BarSet label="Time" bars={[{ name: "A", value: 10, text: "10 s", marked: true }, { name: "B", value: null, text: "not reported" }]} />);
  expect(bars.match(/bar-fill/g)).toHaveLength(1);
  expect(bars).toContain("not reported");
  const units = renderToStaticMarkup(<UnitStrip groups={[{ name: "quoted", count: 2, fill: "solid" }, { name: "open", count: 0, fill: "open" }]} />);
  // Two units and the one in the legend.
  expect(units.match(/data-fill="solid"/g)).toHaveLength(3);
  expect(units).not.toContain('data-fill="open"');
});

it("a headline of two sentences is dimmed and bright, a single one only bright", () => {
  expect(renderToStaticMarkup(<Headline>She is sure. He has not said so.</Headline>)).toContain('<span class="dimmed block">She is sure.</span> <span class="block">He has not said so.</span>');
  expect(renderToStaticMarkup(<Headline>She is sure; he has not said so.</Headline>)).toContain('<span class="dimmed block">She is sure;</span> <span class="block">he has not said so.</span>');
  expect(renderToStaticMarkup(<Headline>He has not said so.</Headline>)).not.toContain("dimmed");
});
