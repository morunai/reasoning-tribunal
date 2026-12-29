/** The shared parts, rendered to text. */
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ArmsTable } from "@/components/shared/arms-table";
import { BarSet, UnitStrip } from "@/components/shared/charts";
import { compareWording } from "@/lib/narrative";
import { DiffLines, DiffText } from "@/components/shared/diff";
import { DisclosureSection } from "@/components/shared/disclosure";
import { LayerObject } from "@/components/shared/layer-mark";
import { Conditions } from "@/components/shared/recommendation";
import { StatusWord } from "@/components/shared/status";
import { Panel } from "@/components/ui/panel";
import { Headline } from "@/components/shared/two-tone";
import type { Finding, ReviewedLink } from "@/lib/bundle-types";
import { OBJECT_STATUS, ORIGIN, type ObjectStatus } from "@/lib/labels";
import { findingStatus, firstConfirmed } from "@/lib/selectors";
import { stopped } from "../fixtures/bundles";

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

it("a condition has its state in a word, and is never called met", () => {
  const html = renderToStaticMarkup(
    <Conditions
      items={[
        { id: "a", text: "The date is open.", state: "not_established", href: "#/x" },
        { id: "b", text: "She writes a rule.", state: "assumed" },
        { id: "c", text: "She wants it.", state: "off" },
        { id: "d", text: "d", state: null },
      ]}
      empty="None."
    />,
  );
  const text = html.replace(/<[^>]+>/g, " ");
  for (const word of ["Not established", "Assumed", "Not assumed", "does not define"]) expect(text).toContain(word);
  expect(html).toContain('href="#/x"');
  expect(text).not.toMatch(/\bon\b|\boff\b|\bmet\b/);
  expect(renderToStaticMarkup(<Conditions items={[]} empty="None." />)).toContain("None.");
});

it("a panel takes a heading as its title, and as a link has a short name", () => {
  const plain = renderToStaticMarkup(<Panel title={<h2>What changed</h2>}>Text</Panel>);
  expect(plain).not.toMatch(/<p\b[^>]*>(?:(?!<\/p>).)*<h2/);
  const link = renderToStaticMarkup(<Panel title={<h2>What changed</h2>} href="#/x">The old words</Panel>);
  expect(link).toMatch(/<a href="#\/x"[^>]*><h2>What changed<\/h2><\/a>/);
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
  // A quotation from a document shows that the words are there, not that they are true.
  expect(findingStatus(finding({}))).toBeNull();
  expect(findingStatus(finding({ contested: true }))).toBe("contested");
  expect(findingStatus(finding({ epistemic_class: "unresolved" }))).toBe("unresolved");
  expect(findingStatus(finding({ epistemic_class: "inference" }))).toBeNull();
});

it("takes the first confirmed link in the given order", () => {
  const links = (["disputed", "confirmed", "confirmed"] as const).map((status, i) => ({ ref: `F${i}`, review: { status } })) as unknown as ReviewedLink[];
  expect(firstConfirmed(links)).toBe(links[1]);
  expect(firstConfirmed(links.slice(0, 1))).toBeNull();
});

it("a comparison marks what went and what is new, and stands whole where too little is shared", () => {
  const { segments } = compareWording("He will leave her if she goes away.", "He may leave her if she goes away.");
  const words = (side?: "before" | "after") => renderToStaticMarkup(<DiffText segments={segments} side={side} />);
  expect(words()).toMatch(/<del[^>]*>.*?removed: <\/span>will<\/del>.*<ins[^>]*>.*?added: <\/span>may<\/ins>/);
  expect(words("before")).not.toContain("<ins");
  expect(words("after")).not.toContain("<del");
  // Too little in common: the review window then shows both texts whole.
  expect(compareWording("One thing entirely.", "Quite another matter, told at length.")).toMatchObject({ inline: false, marked: false });
  const lines = renderToStaticMarkup(<DiffLines before="Old." after="New." lang="en" />);
  expect(lines.replace(/<[^>]+>/g, "")).toContain("Before Old.");
  expect(lines.replace(/<[^>]+>/g, "")).toContain("After New.");
  // A sentence that was replaced is not struck from end to end; one that kept most of its words has its marks.
  expect(lines).not.toContain("<del");
  expect(renderToStaticMarkup(<DiffLines before="He will leave her if she goes away." after="He may leave her if she goes away." />)).toMatch(/<del.*will.*<ins.*may/);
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

it("a bar of a run that stopped is not drawn like a finished one", () => {
  const html = renderToStaticMarkup(<BarSet label="Time" bars={[{ name: "A", value: 10, text: "10 s" }, { name: "B", value: 9, text: "stopped after 9 s", stopped: true }]} />);
  expect(html.match(/data-stopped/g)).toHaveLength(1);
});

it("the table of runs says of every number of a stopped run that it is one, and gives the reason", () => {
  const text = renderToStaticMarkup(<ArmsTable arms={stopped().arms.filter((a) => a.id === "E-codex")} />).replace(/<[^>]+>/g, " ");
  expect(text).toContain("stopped, failed");
  expect(text).toContain("transport: The invented provider reports a usage limit.");
  expect(text.match(/until it stopped/g)).toHaveLength(4);
  expect(text).toContain("6 of 12 attempts");
  expect(text).not.toMatch(/of 12 calls/);
});

it("a headline of two sentences is dimmed and bright, a single one only bright", () => {
  expect(renderToStaticMarkup(<Headline>She is sure. He has not said so.</Headline>)).toContain('<span class="dimmed block">She is sure.</span> <span class="headline-turn">He has not said so.</span>');
  expect(renderToStaticMarkup(<Headline>She is sure; he has not said so.</Headline>)).toContain('<span class="dimmed block">She is sure;</span> <span class="headline-turn">he has not said so.</span>');
  expect(renderToStaticMarkup(<Headline>He has not said so.</Headline>)).not.toContain("dimmed");
});
