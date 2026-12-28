/** Views that are not built yet. Replace the matching entry in src/app/routes.tsx and delete the one here. */
import { Clock, GitFork, Lightbulb, Scale } from "lucide-react";
import { ViewHeader } from "@/components/shared/layout";
import { Empty } from "@/components/ui/knowns/empty";
import { href } from "@/app/router";

const link = "text-primary underline underline-offset-2";

export function Graph() {
  return (
    <>
      <ViewHeader title="Argument graph" />
      <Empty
        bordered
        icon={<GitFork />}
        title="This view is not built yet"
        description="It will draw the links the run recorded between findings, statements, challenges and input passages. Until then, open any finding to follow its links in the inspector."
        actions={
          <a className={link} href={href("research")}>
            See all findings in the research report
          </a>
        }
      />
    </>
  );
}

export function Timeline() {
  return (
    <>
      <ViewHeader title="Timeline" />
      <Empty
        bordered
        icon={<Clock />}
        title="This view is not built yet"
        description="It will place dated passages on a time axis. It applies only to cases whose passages carry the time they were sent."
        actions={
          <a className={link} href={href("evidence")}>
            See the passages in Evidence
          </a>
        }
      />
    </>
  );
}

export function Hypotheses() {
  return (
    <>
      <ViewHeader title="Hypotheses" />
      <Empty
        bordered
        icon={<Lightbulb />}
        title="This view is not built yet"
        description="It will compare candidate explanations that a model wrote after the run. A bundle has them only when it was exported with an analysis file."
      />
    </>
  );
}

export function Decision() {
  return (
    <>
      <ViewHeader title="Decision" />
      <Empty
        bordered
        icon={<Scale />}
        title="This view is not built yet"
        description="It will show the options, the conditions they depend on and a conditional recommendation. A bundle has them only when it was exported with an analysis file."
      />
    </>
  );
}
