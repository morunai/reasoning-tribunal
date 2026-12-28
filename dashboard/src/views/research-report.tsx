import { Download, Printer } from "lucide-react";
import { useMemo } from "react";
import { useBundle } from "@/app/bundle-context";
import { Contents } from "@/components/shared/contents";
import { ViewHeader } from "@/components/shared/layout";
import { Markdown } from "@/components/shared/markdown";
import { LayerBlock } from "@/components/shared/layer-mark";
import { Button } from "@/components/ui/button";
import { headings } from "@/lib/headings";
import { researchReport, researchSections } from "@/lib/report";

export function ResearchReport() {
  const { bundle } = useBundle();
  const sections = useMemo(() => researchSections(bundle, { links: true }), [bundle]);
  const contents = useMemo(() => sections.flatMap((s) => headings(s.markdown, [2, 3])), [sections]);
  const save = () => {
    const url = URL.createObjectURL(new Blob([researchReport(bundle)], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    // The name carries no words of the case.
    link.download = `research-report-${bundle.bundle.id}${bundle.bundle.synthetic ? "" : "-PRIVATE"}.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <>
      <div className="no-print">
        <ViewHeader title="Research report" lead="The whole bundle as one text, put together here without a model. The exported file has the same content." />
        <div className="mb-9 flex flex-wrap items-center gap-2">
          <Button icon={<Download />} onClick={save}>
            Export as Markdown
          </Button>
          <Button variant="secondary" icon={<Printer />} onClick={() => window.print()}>
            Print
          </Button>
          {!bundle.bundle.synthetic && <p className="type-small text-critical">The exported file contains private material. Keep it out of the repository.</p>}
        </div>
      </div>
      <Contents items={contents}>
        <div className="space-y-12">
          {sections.map(({ origin, markdown }, i) => {
            const text = <Markdown className="prose-compact">{markdown}</Markdown>;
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
