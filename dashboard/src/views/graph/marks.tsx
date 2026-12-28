/** Lines and signs, shared by the canvas and the legend. */
import type { NodeType, Relation } from "@/lib/bundle-types";

/** The sign at the recorded target of a link. None is an arrowhead: a link says who names what, not what follows. */
export function Terminal({ relation, x, y }: { relation: Relation; x: number; y: number }) {
  const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.5 };
  const solid = { fill: "currentColor" };
  const hollow = { ...line, fill: "var(--background)" };
  const at = `translate(${x} ${y})`;
  switch (relation) {
    case "in_answer":
      return <circle transform={at} r="3.5" {...solid} />;
    case "derived_from":
      return <circle transform={at} r="3.5" {...hollow} />;
    case "rests_on":
      return <path transform={at} d="M0-5V5" {...line} strokeWidth="2.5" />;
    case "cites":
      return <path transform={at} d="M-3-3H3V3H-3Z" {...solid} />;
    case "challenges":
      return <path transform={at} d="M-4-4 4 4M4-4-4 4" {...line} strokeWidth="2" />;
    case "objects_to":
      return <path transform={at} d="M0-5 5 0 0 5-5 0Z" {...solid} />;
    case "answered_by_revision":
      return <path transform={at} d="M0-5 5 0 0 5-5 0Z" {...hollow} />;
    case "answered_by_withdrawal":
      return <path transform={at} d="M0-5 5 0 0 5-5 0ZM-2.5 0H2.5" {...hollow} />;
    case "agrees_with":
      return <path transform={at} d="M-2-5V5M2-5V5" {...line} />;
  }
}

export function LegendLine({ relation }: { relation: Relation }) {
  return (
    <svg viewBox="0 0 48 14" aria-hidden className="graph-link h-3.5 w-12 flex-none" data-relation={relation}>
      <path className="graph-line" d="M1 7H41" />
      <Terminal relation={relation} x={41} y={7} />
    </svg>
  );
}

/** A sign for kinds that have neither an epistemic class nor a flag. */
export function TypeGlyph({ type }: { type: NodeType }) {
  const shape =
    type === "entry" ? "M3 1.5h7l3 3v10H3zM5.5 8h5M5.5 11h5"
    : type === "answer" ? "M1.5 1.5h13v13h-13zM5 5h6v6H5z"
    : type === "participant" || type === "participant_answer" ? "M8 1.8a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM2 14.5c0-3.5 2.5-5 6-5s6 1.5 6 5"
    : "M2 4h12M2 8h12M2 12h7";
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className="size-2.5 flex-none text-primary">
      <path d={shape} />
    </svg>
  );
}
