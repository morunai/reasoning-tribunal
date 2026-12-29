import { href } from "@/app/router";
import type { Resolved } from "@/lib/resolver";

/** Where Research goes on from an object. The address holds references only, with the run in front unless it is `primary`. */
export function researchHref(target: Resolved, primary: string | null): string {
  switch (target.kind) {
    case "entry":
      return href("research/evidence", { show: target.id });
    case "hypothesis":
      return href("research/hypotheses", { layout: "board", h: target.id });
    case "open_question":
    case "change_condition":
    case "framing":
    case "synthesis":
    case "pivot":
      // They have no place in the graph, because the run records no link to them.
      return href("research/argument");
    default:
      return href("research/argument", { focus: target.arm === null || target.arm === primary ? target.ref : target.id });
  }
}
