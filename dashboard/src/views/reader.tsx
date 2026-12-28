import { Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { Contents } from "@/components/shared/contents";
import { ViewHeader } from "@/components/shared/layout";
import { Markdown } from "@/components/shared/markdown";
import { Select } from "@/components/shared/select";
import { Button } from "@/components/ui/knowns/button";
import { Empty } from "@/components/ui/knowns/empty";
import { utc } from "@/lib/format";
import { headings } from "@/lib/headings";

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function Reader() {
  const { bundle } = useBundle();
  const reports = bundle.reader_reports;
  const [index, setIndex] = useState(0);
  const report = reports[index];
  const contents = useMemo(() => (report ? headings(report.markdown) : []), [report]);
  if (!report) {
    return (
      <>
        <ViewHeader title="Reader report" />
        <Empty
          bordered
          title="This bundle has no reader report"
          description="A reader report is a plain-language account of the results. It is written after the run and added with the option --reader of scripts/export_bundle.py. The research report is always available."
          actions={
            <a className="text-primary underline underline-offset-2" href="#/research">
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
        <ViewHeader title="Reader report" lead="A plain-language account written after the run. Open a reference to see what it rests on. A reference that opens proves only that its target exists." />
        <div className="mb-7 flex flex-wrap items-end gap-3">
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
      <Contents items={contents}>
        <article lang={report.lang}>
          <ArmScope arm={bundle.bundle.primary_arm}>
            <Markdown className="prose-book">{report.markdown}</Markdown>
          </ArmScope>
          <p lang="en" className="measure mt-8 border-t border-border pt-3 text-[12px] text-muted-foreground">
            {report.author.model ? `Written by ${report.author.model}` : "The author is not recorded"}
            {report.author.written_utc && `, ${utc(report.author.written_utc)}`}. It mixes findings of the run with text written afterwards; the references show which is which.
          </p>
        </article>
      </Contents>
    </>
  );
}
