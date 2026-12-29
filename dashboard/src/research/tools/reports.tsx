/** `?report=reader`: accounts written after the run. `?report=research`: the whole bundle as one text. */
import { Download, Printer } from "lucide-react";
import { useState } from "react";
import { navigate, useLocation } from "@/app/router";
import { useBundle } from "@/app/bundle-context";
import { ViewHeader } from "@/components/shared/layout";
import { Select } from "@/components/shared/select";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReaderReport, reportName } from "@/views/reader-report";
import { ResearchReport, saveReport } from "@/views/research-report";

const PARTS = ["reader", "research"] as const;

export function ReportsTool() {
  const { bundle } = useBundle();
  const reports = bundle.reader_reports;
  const asked = useLocation().params.get("report");
  const part = PARTS.find((p) => p === asked) ?? (reports.length ? "reader" : "research");
  const [index, setIndex] = useState(0);
  const print = (part === "research" || reports.length > 0) && (
    <Button variant="secondary" size="sm" icon={<Printer />} onClick={() => window.print()}>
      Print
    </Button>
  );
  return (
    <>
      <ViewHeader title="Reports" lead="The results written out in full, as an account to read and as a record to keep." />
      <Tabs value={part} onValueChange={(report) => navigate("research/reports", { report })}>
        <TabsList
          aria-label="Reports"
          actions={
            <>
              {part === "reader" && reports.length > 1 && (
                <Select inline labelHidden label="Language and edition" value={String(index)} onChange={(value) => setIndex(Number(value))} choices={reports.map((r, i) => ({ value: String(i), label: reportName(r) }))} />
              )}
              {part === "research" && (
                <Button size="sm" icon={<Download />} onClick={() => saveReport(bundle)}>
                  Export as Markdown
                </Button>
              )}
              {print}
            </>
          }
        >
          <TabsTrigger value="reader">Written account</TabsTrigger>
          <TabsTrigger value="research">Research report</TabsTrigger>
        </TabsList>
        <TabsContent value="reader">
          <ReaderReport report={reports[index]} />
        </TabsContent>
        <TabsContent value="research">
          <ResearchReport />
        </TabsContent>
      </Tabs>
    </>
  );
}
