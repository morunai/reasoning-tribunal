import { FileText, Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { Contents } from "@/components/shared/contents";
import { DisclosureLine } from "@/components/shared/disclosure";
import { ViewHeader } from "@/components/shared/layout";
import { Markdown } from "@/components/shared/markdown";
import { LayerMark } from "@/components/shared/layer-mark";
import { Select } from "@/components/shared/select";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { utc } from "@/lib/format";
import { headings } from "@/lib/headings";

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function ReaderReport() {
  const { bundle } = useBundle();
  const reports = bundle.reader_reports;
  const [index, setIndex] = useState(0);
  const report = reports[index];
  const contents = useMemo(() => (report ? headings(report.markdown) : []), [report]);
  if (!report) {
    return (
      <>
        <ViewHeader title="Written account" />
        <EmptyState
          icon={<FileText />}
          title="This bundle has no reader report"
          description="A reader report is a plain-language account of the results. It is written after the run and added with the option --reader of scripts/export_bundle.py. The research report is always available."
          actions={
            <a className="link" href="#/research/reports?report=research">
              Open the research report
            </a>
          }
        />
      </>
    );
  }
  return (
    <>
      <div className="no-print">
        <ViewHeader title="Written account" lead="A plain-language account, written after the run.">
          <DisclosureLine className="mt-2" line="How to read this">
            Open a reference to see what it rests on. A reference that opens proves only that its target exists. References in a dashed frame lead to text that was itself written after the run; the others lead to what the run recorded.
          </DisclosureLine>
        </ViewHeader>
        <div className="mb-9 flex flex-wrap items-end gap-3">
          {reports.length > 1 && (
            <Select
              label="Language and edition"
              value={String(index)}
              onChange={(value) => setIndex(Number(value))}
              choices={reports.map((r, i) => ({ value: String(i), label: `${languageName(r.lang)}, ${r.edition}` }))}
              className="w-56"
            />
          )}
          <Button variant="secondary" icon={<Printer />} onClick={() => window.print()}>
            Print
          </Button>
        </div>
      </div>
      <Contents items={contents} lang={report.lang}>
        <article lang={report.lang} data-origin="post_hoc_analysis" className="layer-block pl-5 sm:pl-8">
          {/* On paper too: without it the report reads as a plain statement of fact. */}
          <div lang="en" className="mb-8">
            <LayerMark origin="post_hoc_analysis" className="mb-1" />
            <p className="measure type-note text-muted-foreground">
              {report.author.model ? `Written after the run by ${report.author.model}` : "Written after the run; the author is not recorded"}
              {report.author.written_utc && `, ${utc(report.author.written_utc)}`}. This is an account of the results, not a finding of the run.
            </p>
          </div>
          <ArmScope arm={bundle.bundle.primary_arm}>
            <Markdown className="prose-book">{report.markdown}</Markdown>
          </ArmScope>
        </article>
      </Contents>
    </>
  );
}
