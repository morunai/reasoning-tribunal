import { Lightbulb } from "lucide-react";
import { lazy, Suspense, useMemo } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { href, navigate, useLocation } from "@/app/router";
import { ViewHeader } from "@/components/shared/layout";
import { OriginBlock } from "@/components/shared/origin";
import { Empty } from "@/components/ui/knowns/empty";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/knowns/tabs";
import type { Analysis } from "@/lib/bundle-types";
import { plural, utc } from "@/lib/format";
import { Board } from "./hypotheses/board";
import { Comparison } from "./hypotheses/comparison";
import { buildMatrix, reviewSummary } from "./hypotheses/model";
import { useTargets } from "./hypotheses/use-targets";

const RelationMap = lazy(() => import("./hypotheses/relation-map").then((module) => ({ default: module.RelationMap })));

const LAYOUTS = [
  ["board", "Dossiers"],
  ["matrix", "Comparison"],
  ["map", "Relation map"],
] as const;

export function HypothesesView() {
  const { analysis } = useBundle().bundle;
  if (analysis?.hypotheses.length) return <Written analysis={analysis} />;
  return (
    <>
      <ViewHeader title="Hypotheses" />
      <Empty
        bordered
        icon={<Lightbulb />}
        title={analysis ? "The analysis in this bundle has no hypotheses" : "No analysis was written for this bundle"}
        description={
          <>
            An analysis is a separate layer that a model writes after the run, from the finished bundle. It proposes candidate explanations and links each to what the run recorded. The run itself makes none, so there is nothing to show here.
            {!analysis && (
              <>
                {" "}
                An analysis file is added with the option <code className="font-mono text-[12.5px] whitespace-nowrap">--analysis</code> of scripts/export_bundle.py; docs/bundle.md describes its format.
              </>
            )}
          </>
        }
        actions={
          <a className="text-primary underline underline-offset-2" href={href("research")}>
            See what the run recorded
          </a>
        }
      />
    </>
  );
}

function Written({ analysis: { hypotheses, provenance } }: { analysis: Analysis }) {
  const { bundle } = useBundle();
  const { params } = useLocation();
  const lookup = useTargets();
  const layout = LAYOUTS.find(([id]) => id === params.get("layout"))?.[0] ?? "board";
  const confirmedOnly = params.get("links") === "confirmed";
  const go = (next: string, confirmed: boolean) => navigate("hypotheses", { layout: next, ...(confirmed ? { links: "confirmed" } : {}) });

  const matrix = useMemo(() => buildMatrix(hypotheses, (ref) => lookup(ref)?.id ?? null, confirmedOnly), [hypotheses, lookup, confirmedOnly]);
  const { total, byStatus, doubtfulReviewer } = useMemo(() => reviewSummary(hypotheses, provenance.author_model), [hypotheses, provenance]);
  const reviewers = useMemo(() => [...new Set(hypotheses.flatMap((h) => [...h.supporting, ...h.counter].flatMap((l) => l.review.reviewer_model ?? [])))], [hypotheses]);
  const shared = { hypotheses, matrix, confirmedOnly };

  return (
    <ArmScope arm={bundle.bundle.primary_arm}>
      <ViewHeader title="Hypotheses" />
      <OriginBlock origin="post_hoc_analysis">
        <p role="note" className="text-[14.5px] leading-relaxed">
          Candidate explanations written by a model after the run. They are not findings of the experiment. No weights or probabilities are shown because none were measured.
        </p>
        <p className="mt-1 text-[12.5px] text-muted-foreground">
          Written by {provenance.author_model}, {utc(provenance.written_utc)}.{" "}
          {reviewers.length ? `The links were judged by ${reviewers.join(" and ")}, also a model, not a person.` : "No reviewer of the links is named."} “Confirmed” means that the reviewer found the link accurate, not that the explanation is true or that the event happened.
          {doubtfulReviewer > 0 && ` For ${plural(doubtfulReviewer, "confirmed link")} the reviewer is not named or is the model that wrote the analysis, so independence is not shown.`}
        </p>
        <details className="mt-1 text-[13px]">
          <summary className="w-fit text-primary">The author's note in full, with its limits and inputs</summary>
          <p className="mt-2 max-w-[95ch] whitespace-pre-line">{provenance.note || "The author left no note."}</p>
          <p className="mt-2 max-w-[95ch] text-muted-foreground">Written from: {provenance.inputs.join(", ") || "not stated"}.</p>
        </details>

        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-border pt-2.5 text-[13px]">
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" className="check" checked={confirmedOnly} onChange={(event) => go(layout, event.target.checked)} />
            Links a second model confirmed
          </label>
          <p role="status" className="text-muted-foreground">
            {confirmedOnly
              ? `${byStatus.confirmed} of ${plural(total, "link")} shown`
              : `${plural(total, "link")}: ${byStatus.confirmed} confirmed, ${byStatus.disputed} disputed, ${byStatus.unreviewed} not reviewed, ${byStatus.rejected} rejected`}
          </p>
          <p className="text-[12px] text-muted-foreground">Counts are the number of linked items, not strength of support. Rejected links are left out of every other count. The order is not a ranking.</p>
        </div>

        <Tabs value={layout} onValueChange={(value) => go(value, confirmedOnly)} draggable={false} className="mt-1">
          <TabsList aria-label="Ways to look at the hypotheses" flush>
            {LAYOUTS.map(([id, label]) => (
              <TabsTrigger key={id} value={id}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="board" className="pt-2">
            <Board {...shared} />
          </TabsContent>
          <TabsContent value="matrix" className="pt-2">
            <Comparison {...shared} />
          </TabsContent>
          <TabsContent value="map" className="pt-2">
            <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
              <RelationMap {...shared} />
            </Suspense>
          </TabsContent>
        </Tabs>
      </OriginBlock>
    </ArmScope>
  );
}
