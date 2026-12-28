/** `?tab=recommendation`: the decision of the analysis. `?tab=study`: the experiment on ways of deciding. The first that exists is shown. */
import { useBundle } from "@/app/bundle-context";
import { navigate, useLocation } from "@/app/router";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DecisionView } from "@/views/decision";
import { DecisionStudyTab } from "@/views/decision-study";

const PARTS = [
  { value: "recommendation", label: "The recommendation" },
  { value: "study", label: "How it was reached" },
] as const;

export function DecisionStudyTool() {
  const { bundle } = useBundle();
  const asked = useLocation().params.get("tab");
  const part = PARTS.find((p) => p.value === asked)?.value ?? (bundle.analysis?.decision || !bundle.decision_study ? "recommendation" : "study");
  return (
    <>
      <SegmentedControl className="no-print mb-4" label="Parts of the decision study" value={part} segments={PARTS} onChange={(tab) => navigate("research/decision-study", { tab })} />
      {part === "study" ? <DecisionStudyTab /> : <DecisionView />}
    </>
  );
}
