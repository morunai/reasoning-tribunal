/** `?tab=recommendation`: the decision of the analysis. `?tab=study`: the experiment on ways of deciding. The first that exists is shown. */
import { useBundle } from "@/app/bundle-context";
import { navigate, useLocation } from "@/app/router";
import { ViewHeader } from "@/components/shared/layout";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DecisionView } from "@/views/decision";
import { DecisionStudyTab } from "@/views/decision-study";

const PARTS = ["recommendation", "study"] as const;

export function DecisionStudyTool() {
  const { bundle } = useBundle();
  const asked = useLocation().params.get("tab");
  const part = PARTS.find((p) => p === asked) ?? (bundle.analysis?.decision || !bundle.decision_study ? "recommendation" : "study");
  return (
    <>
      <ViewHeader title="Decision study" lead="What the models recommend, under which conditions, and how they got there." />
      <Tabs value={part} onValueChange={(tab) => navigate("research/decision-study", { tab })}>
        <TabsList aria-label="Parts of the decision study">
          <TabsTrigger value="recommendation">The recommendation</TabsTrigger>
          <TabsTrigger value="study">How it was reached</TabsTrigger>
        </TabsList>
        <TabsContent value="recommendation">
          <DecisionView />
        </TabsContent>
        <TabsContent value="study">
          <DecisionStudyTab />
        </TabsContent>
      </Tabs>
    </>
  );
}
