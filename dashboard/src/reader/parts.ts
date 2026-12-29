/** The parts of the Reader in reading order. The section rail, the palette and the page itself read this list. */
import type { ComponentType } from "react";
import type { ReaderOutline, ReaderPart, ReaderPartId } from "@/lib/narrative";
import { Disagreements } from "./sections/disagreements";
import { Explanations } from "./sections/explanations";
import { GoDeeper } from "./sections/go-deeper";
import { KeyFindings } from "./sections/key-findings";
import { Method } from "./sections/method";
import { Recommendation } from "./sections/recommendation";
import { Revealed } from "./sections/revealed";
import { ReviewChanges } from "./sections/review-changes";
import { Summary } from "./sections/summary";
import { Uncertainty } from "./sections/uncertainty";

export type SectionId = ReaderPartId | "deeper";

/** Every section takes this and nothing else. Data comes from `useReader()`. */
export interface SectionProps {
  /** Where the material of this part comes from, plainest first: `digest`, `analysis`, `run`. Never empty. */
  sources: ReaderPart["sources"];
}

export interface Section {
  id: SectionId;
  /** In the rail, the palette and as the title of the section. */
  label: string;
  view: ComponentType<SectionProps>;
}

export const SECTIONS: readonly Section[] = [
  { id: "summary", label: "Summary", view: Summary },
  { id: "changes", label: "What review changed", view: ReviewChanges },
  { id: "findings", label: "Key findings", view: KeyFindings },
  { id: "revealed", label: "What it revealed", view: Revealed },
  { id: "disagreements", label: "Where they disagreed", view: Disagreements },
  { id: "interpretations", label: "Other explanations", view: Explanations },
  { id: "uncertainty", label: "Still uncertain", view: Uncertainty },
  { id: "recommendation", label: "Recommendation", view: Recommendation },
  { id: "method", label: "How it was done", view: Method },
  { id: "deeper", label: "Go deeper", view: GoDeeper },
];

export interface PresentSection extends Section {
  sources: ReaderPart["sources"];
}

/** Those that the bundle has material for. "Go deeper" is always there. */
export function presentSections(outline: ReaderOutline): PresentSection[] {
  return SECTIONS.flatMap((section) => {
    if (section.id === "deeper") return [{ ...section, sources: ["run"] }];
    const part = outline.parts.find((p) => p.id === section.id);
    return part?.present ? [{ ...section, sources: part.sources }] : [];
  });
}

export const sectionLabel = (id: SectionId) => SECTIONS.find((s) => s.id === id)!.label;
