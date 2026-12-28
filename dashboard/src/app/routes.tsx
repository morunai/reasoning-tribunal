/** The route table. A new view needs one entry here; the navigation, the search and the smoke test read this list. */
import { Clock, FileText, FlaskConical, GitFork, LayoutList, Lightbulb, Scale, ScrollText, TextQuote, type LucideIcon } from "lucide-react";
import { lazy, type ComponentType } from "react";
import type { Origin } from "@/lib/bundle-types";

export interface Route {
  /** Hash path: `evidence` is shown at `#/evidence`. The first route is also the default. */
  path: string;
  label: string;
  group: "Case" | "Interpretation" | "Experiment" | "Reports";
  icon: LucideIcon;
  /** Shown in the status line, and above the title on narrow screens: which layer the view, or the part of it named by the parameters, belongs to. */
  layer: Origin | "mixed" | ((params: URLSearchParams) => Origin | "mixed");
  /** Takes no properties. Data comes from `useBundle()` and `useArms()`, parameters from `useLocation()`. */
  view: ComponentType;
}

const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then((module) => ({ default: module[name] })));

/** The first tab compares what the runs recorded with what the decision study chose. */
const benchmarkLayer = (params: URLSearchParams) => {
  const tab = params.get("tab");
  if (tab === "study") return "decision_recommendation";
  return tab === "record" || tab === "answers" ? "experiment" : "mixed";
};

export const ROUTES: Route[] = [
  { path: "overview", label: "Overview", group: "Case", icon: LayoutList, layer: "experiment", view: page(() => import("@/views/overview"), "Overview") },
  { path: "evidence", label: "Evidence", group: "Case", icon: TextQuote, layer: "experiment", view: page(() => import("@/views/evidence"), "Evidence") },
  { path: "graph", label: "Argument graph", group: "Case", icon: GitFork, layer: "experiment", view: page(() => import("@/views/graph"), "GraphView") },
  { path: "timeline", label: "Timeline", group: "Case", icon: Clock, layer: "mixed", view: page(() => import("@/views/timeline"), "TimelineView") },
  { path: "hypotheses", label: "Hypotheses", group: "Interpretation", icon: Lightbulb, layer: "post_hoc_analysis", view: page(() => import("@/views/hypotheses"), "HypothesesView") },
  { path: "decision", label: "Decision", group: "Interpretation", icon: Scale, layer: "decision_recommendation", view: page(() => import("@/views/decision"), "DecisionView") },
  { path: "benchmark", label: "Benchmark lab", group: "Experiment", icon: FlaskConical, layer: benchmarkLayer, view: page(() => import("@/views/benchmark"), "Benchmark") },
  { path: "reader", label: "Reader report", group: "Reports", icon: FileText, layer: "mixed", view: page(() => import("@/views/reader"), "Reader") },
  { path: "research", label: "Research report", group: "Reports", icon: ScrollText, layer: "mixed", view: page(() => import("@/views/research"), "Research") },
];

export const routeOf = (path: string) => ROUTES.find((route) => route.path === path) ?? ROUTES[0]!;
