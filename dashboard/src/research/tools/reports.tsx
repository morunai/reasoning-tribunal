/** `?report=reader`: accounts written after the run. `?report=research`: the whole bundle as one text. */
import { navigate, useLocation } from "@/app/router";
import { useBundle } from "@/app/bundle-context";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ReaderReport } from "@/views/reader-report";
import { ResearchReport } from "@/views/research-report";

const PARTS = [
  { value: "reader", label: "Written account" },
  { value: "research", label: "Research report" },
] as const;

export function ReportsTool() {
  const { bundle } = useBundle();
  const asked = useLocation().params.get("report");
  const part = PARTS.find((p) => p.value === asked)?.value ?? (bundle.reader_reports.length ? "reader" : "research");
  return (
    <>
      <SegmentedControl className="no-print mb-7" label="Reports" value={part} segments={PARTS} onChange={(report) => navigate("research/reports", { report })} />
      {part === "reader" ? <ReaderReport /> : <ResearchReport />}
    </>
  );
}
