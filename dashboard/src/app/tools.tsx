/** The tools of Research. The switcher, the palette, "Go deeper" and the page title read this list; there is no other. */
import { ChartNoAxesColumn, Clock, FileText, GitFork, Lightbulb, Scale, ShieldCheck, TextQuote, type LucideIcon } from "lucide-react";
import { lazy, type ComponentType } from "react";
import type { Bundle, Origin } from "@/lib/bundle-types";

export interface Tool {
  /** Shown at `#/research/<id>`. */
  id: string;
  label: string;
  /** What it is for, in a few words without a full stop. */
  hint: string;
  group: "Follow" | "Compare" | "Check";
  icon: LucideIcon;
  /** The layer that the tool, or the part of it named by the parameters, shows. */
  layer: Origin | "mixed" | ((params: URLSearchParams) => Origin | "mixed");
  /** False: the bundle has nothing for it. The tool stays reachable and says so itself. */
  has: (bundle: Bundle) => boolean;
  /** Takes no properties. Data comes from `useBundle()` and `useArms()`, parameters from `useLocation()`. */
  view: ComponentType;
}

const tool = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => lazy(() => load().then((module) => ({ default: module[name] })));
const ran = (bundle: Bundle) => bundle.arms.some((arm) => arm.tribunal);

export const TOOLS: readonly Tool[] = [
  { id: "evidence", label: "Evidence", hint: "The material, passage by passage", group: "Follow", icon: TextQuote, layer: "experiment", has: () => true, view: tool(() => import("@/research/tools/evidence"), "EvidenceTool") },
  { id: "argument", label: "Argument", hint: "One conclusion and what it rests on", group: "Follow", icon: GitFork, layer: "experiment", has: ran, view: tool(() => import("@/research/tools/argument"), "ArgumentTool") },
  { id: "timeline", label: "Timeline", hint: "What was sent when", group: "Follow", icon: Clock, layer: "mixed", has: (b) => b.case.entries.some((e) => e.sent), view: tool(() => import("@/research/tools/timeline"), "TimelineTool") },
  { id: "hypotheses", label: "Hypotheses", hint: "Other explanations, side by side", group: "Compare", icon: Lightbulb, layer: "post_hoc_analysis", has: (b) => Boolean(b.analysis?.hypotheses.length), view: tool(() => import("@/research/tools/hypotheses"), "HypothesesTool") },
  { id: "benchmark", label: "Benchmark", hint: "The same question, asked in different ways", group: "Compare", icon: ChartNoAxesColumn, layer: (params) => (["record", "answers"].includes(params.get("tab") ?? "") ? "experiment" : "mixed"), has: () => true, view: tool(() => import("@/research/tools/benchmark"), "BenchmarkTool") },
  { id: "decision-study", label: "Decision study", hint: "The recommendation and how it was reached", group: "Compare", icon: Scale, layer: "decision_recommendation", has: (b) => Boolean(b.analysis?.decision || b.decision_study), view: tool(() => import("@/research/tools/decision-study"), "DecisionStudyTool") },
  { id: "reports", label: "Reports", hint: "The full written accounts", group: "Check", icon: FileText, layer: (params) => (params.get("report") === "research" ? "mixed" : "post_hoc_analysis"), has: () => true, view: tool(() => import("@/research/tools/reports"), "ReportsTool") },
  { id: "provenance", label: "Provenance", hint: "Files, models, calls and fingerprints", group: "Check", icon: ShieldCheck, layer: "experiment", has: () => true, view: tool(() => import("@/research/tools/provenance"), "ProvenanceTool") },
];

/** `research/argument` and `research` name a tool, every other path the Reader (null). */
export function toolOf(path: string): Tool | null {
  const [half, id] = path.split("/");
  return half === "research" ? (TOOLS.find((t) => t.id === id) ?? TOOLS[0]!) : null;
}
