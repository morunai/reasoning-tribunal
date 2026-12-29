import { lazy, Suspense, useMemo } from "react";
import { ArmScope } from "@/app/arm-context";
import { useBundle } from "@/app/bundle-context";
import { href, navigate, useLocation } from "@/app/router";
import { DisclosureLine } from "@/components/shared/disclosure";
import { ViewHeader } from "@/components/shared/layout";
import { focusAfter } from "@/app/focus";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Analysis } from "@/lib/bundle-types";
import { plural, utc } from "@/lib/format";
import { Board } from "./hypotheses/board";
import { Comparison } from "./hypotheses/comparison";
import { buildMatrix, reviewSummary } from "./hypotheses/model";
import { useTargets } from "./hypotheses/use-targets";

const RelationMap = lazy(() => import("./hypotheses/relation-map").then((module) => ({ default: module.RelationMap })));

const LEAD = "Candidate explanations written by a model. They are not findings of the experiment.";

const LAYOUTS = [
  ["comparison", "Comparison"],
  ["board", "Dossiers"],
  ["map", "Relation map"],
] as const;

export function HypothesesView() {
  const { analysis } = useBundle().bundle;
  if (analysis?.hypotheses.length) return <Written analysis={analysis} />;
  return (
    <>
      <ViewHeader title="Hypotheses" lead={LEAD} />
      <EmptyState
        title="Nobody has proposed other explanations"
        description="A model can write them after the run. This bundle has none."
        actions={
          <a className="link" href={href("research/argument")}>
            Follow what the run itself concluded
          </a>
        }
        help={
          <>
            <p>An analysis is a separate layer, written from the finished bundle. It proposes candidate explanations and links each to what the run recorded. The run itself proposes none.</p>
            <p>
              It is added with the option <code className="machine whitespace-nowrap">--analysis</code> of scripts/export_bundle.py; docs/bundle.md describes its format.
            </p>
          </>
        }
      />
    </>
  );
}

function Written({ analysis: { hypotheses, provenance } }: { analysis: Analysis }) {
  const { bundle } = useBundle();
  const { params } = useLocation();
  const lookup = useTargets();
  const asked = params.get("layout");
  /** `matrix` is the comparison with the table of every link open. */
  const table = asked === "matrix";
  const layout = LAYOUTS.find(([id]) => id === asked)?.[0] ?? "comparison";
  const named = params.get("h");
  const chosen = hypotheses.some((h) => h.id === named) ? named : null;
  const confirmedOnly = params.get("links") === "confirmed";
  const go = (next: string, confirmed: boolean, h: string | null = null) => navigate("research/hypotheses", { layout: next, ...(h ? { h } : {}), ...(confirmed ? { links: "confirmed" } : {}) });

  const matrix = useMemo(() => buildMatrix(hypotheses, (ref) => lookup(ref)?.id ?? null, confirmedOnly), [hypotheses, lookup, confirmedOnly]);
  const { total, byStatus, doubtfulReviewer } = useMemo(() => reviewSummary(hypotheses, provenance.author_model), [hypotheses, provenance]);
  const reviewers = useMemo(() => [...new Set(hypotheses.flatMap((h) => [...h.supporting, ...h.counter].flatMap((l) => l.review.reviewer_model ?? [])))], [hypotheses]);
  const shared = { hypotheses, matrix, confirmedOnly };

  return (
    <ArmScope arm={bundle.bundle.primary_arm}>
      <ViewHeader title="Hypotheses" lead={LEAD}>
        <DisclosureLine className="mt-1" line={<>How to read this <span className="text-faint">· by {provenance.author_model}, {utc(provenance.written_utc)}, written after the run</span></>}>
          <p>Links are not votes: their number says nothing about which explanation holds. The order is not a ranking, and no weights or probabilities are shown because none were measured.</p>
          <p className="mt-2 whitespace-pre-line">{provenance.note || "The author left no note."}</p>
          <p className="mt-2">Written from: {provenance.inputs.join(", ") || "not stated"}.</p>
          <p className="mt-2">{reviewers.length ? `The links were judged by ${reviewers.join(" and ")}, also a model, not a person.` : "No reviewer of the links is named."}</p>
        </DisclosureLine>
      </ViewHeader>
      <Tabs value={layout} onValueChange={(value) => go(value, confirmedOnly)}>
        <TabsList aria-label="Ways to look at the hypotheses">
          {LAYOUTS.map(([id, label]) => (
            <TabsTrigger key={id} value={id}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="mt-4 mb-5 flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <label className="type-small flex items-center gap-2.5 font-medium pointer-coarse:py-2">
            <input type="checkbox" className="check" checked={confirmedOnly} onChange={(event) => go(table ? "matrix" : layout, event.target.checked, chosen)} />
            Links a second model confirmed
          </label>
          <p role="status" className="type-note text-muted-foreground">
            {confirmedOnly
              ? `${byStatus.confirmed} of ${plural(total, "link")} shown`
              : `${plural(total, "link")}: ${byStatus.confirmed} confirmed, ${byStatus.disputed} disputed, ${byStatus.unreviewed} not reviewed, ${byStatus.rejected} rejected`}
          </p>
          <p className="type-note text-muted-foreground">
            <span>A model confirming a link does not verify the event.</span>
            {doubtfulReviewer > 0 && ` For ${plural(doubtfulReviewer, "confirmed link")} the reviewer is not named or is the model that wrote the analysis, so a second model is not shown.`}
          </p>
        </div>
        {named && !chosen && (
          <p role="status" className="type-note mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
            <span>{named} leads to nothing here. All explanations are shown.</span>
            <Button variant="quiet" size="sm" onClick={() => (go(table ? "matrix" : layout, confirmedOnly), focusAfter(() => document.getElementById("view-title")))}>
              Clear it
            </Button>
          </p>
        )}
        <TabsContent value="comparison" className="pt-0">
          <Comparison {...shared} author={provenance.author_model} chosen={chosen} table={table} />
        </TabsContent>
        <TabsContent value="board" className="pt-0">
          <Board {...shared} only={chosen} />
        </TabsContent>
        <TabsContent value="map" className="pt-0">
          <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
            <RelationMap {...shared} />
          </Suspense>
        </TabsContent>
      </Tabs>
    </ArmScope>
  );
}
