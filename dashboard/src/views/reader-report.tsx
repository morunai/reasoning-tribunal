import { useMemo } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { href } from "@/app/router";
import { Contents } from "@/components/shared/contents";
import { DisclosureLine } from "@/components/shared/disclosure";
import { Markdown } from "@/components/shared/markdown";
import { LayerMark } from "@/components/shared/layer-mark";
import { EmptyState } from "@/components/ui/empty-state";
import type { ReaderReport as Report } from "@/lib/bundle-types";
import { utc } from "@/lib/format";
import { headings } from "@/lib/headings";

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export const reportName = ({ lang, edition }: Report) => `${languageName(lang)}, ${edition}`;

export function ReaderReport({ report }: { report: Report | undefined }) {
  const { bundle } = useBundle();
  const contents = useMemo(() => (report ? headings(report.markdown) : []), [report]);
  if (!report) {
    return (
      <EmptyState
        title="Nobody has written an account of this bundle"
        description="The research report has everything the bundle holds."
        actions={
          <a className="link" href={href("research/reports", { report: "research" })}>
            Open the research report
          </a>
        }
        help={
          <p>
            A reader report is written after the run and added with the option <code className="machine whitespace-nowrap">--reader</code> of scripts/export_bundle.py.
          </p>
        }
      />
    );
  }
  return (
    <>
      <DisclosureLine className="no-print mb-7" line="How to read this">
        Open a reference to see what it rests on. A reference that opens proves only that its target exists. Those that begin with H lead to explanations that were themselves written after the run; the others lead to what the run recorded.
      </DisclosureLine>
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
