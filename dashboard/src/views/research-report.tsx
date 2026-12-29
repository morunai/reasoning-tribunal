import { useMemo } from "react";
import { useBundle } from "@/app/bundle-context";
import { Contents } from "@/components/shared/contents";
import { Markdown } from "@/components/shared/markdown";
import { LayerBlock } from "@/components/shared/layer-mark";
import type { Bundle } from "@/lib/bundle-types";
import { headings, type Heading } from "@/lib/headings";
import { researchReport, researchSections } from "@/lib/report";

export function saveReport(bundle: Bundle) {
  const url = URL.createObjectURL(new Blob([researchReport(bundle)], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  // The name carries no words of the case.
  link.download = `research-report-${bundle.bundle.id}${bundle.bundle.synthetic ? "" : "-PRIVATE"}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ResearchReport() {
  const { bundle } = useBundle();
  const { sections, contents } = useMemo(() => {
    const taken = new Map<string, number>();
    const contents: Heading[] = [];
    const sections = researchSections(bundle, { links: true }).map((section) => {
      const before = new Map(taken);
      contents.push(...headings(section.markdown, [2, 3], taken));
      return { ...section, before };
    });
    return { sections, contents };
  }, [bundle]);
  return (
    <>
      <div className="no-print type-note mb-7 text-muted-foreground">
        <p>The whole bundle as one text, put together here without a model. The exported file has the same content.</p>
        {!bundle.bundle.synthetic && <p className="mt-1 text-critical">The exported file contains private material. Keep it out of the repository.</p>}
      </div>
      <Contents items={contents}>
        <div className="space-y-12">
          {sections.map(({ origin, markdown, before }, i) => {
            const text = <Markdown className="prose-compact" taken={before}>{markdown}</Markdown>;
            return origin ? (
              <LayerBlock key={i} origin={origin} className="sm:pl-8">
                {text}
              </LayerBlock>
            ) : (
              <div key={i} className="sm:pl-8">{text}</div>
            );
          })}
        </div>
      </Contents>
    </>
  );
}
