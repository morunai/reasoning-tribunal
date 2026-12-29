/** Invented graphs. The texts say nothing about anybody. */
import type { Edge, EdgeAttributes, Graph, Node, NodeType, Relation } from "../../src/lib/bundle-types";

export const node = (type: NodeType, ref: string, label = `Invented ${type} ${ref}`): Node => ({ origin: "experiment", id: `${type}:${ref}`, type, label, ref });

export const edge = (source: string, relation: Relation, target: string, attributes: Partial<EdgeAttributes> = {}): Edge => ({
  id: `${relation}|${source}|${target}`,
  source,
  target,
  relation,
  attributes: { outcome: null, standing: null, ambiguous: null, agreement_state: null, ...attributes },
});

/**
 * One of each: F1 is in the answer and rests on a.S1, which rests on a.C1 and a.C2. F2 is outside the answer and shares
 * a.C1. b.S9 is used by nothing, and b.S7 and b.S8 name each other.
 */
export const small = (): Graph => ({
  nodes: [
    node("answer", "answer", "Mend the gate first."),
    node("finding", "F1", "The hinge is loose."),
    node("finding", "F2", "The paint can wait."),
    node("statement", "a.S1", "The gate is hanging."),
    node("ledger_item", "a.C1", "The gate was fixed in May."),
    node("ledger_item", "a.C2", "Nobody painted the gate. Đậu xanh."),
    node("challenge", "b.X1", "May is not recent."),
    node("challenge", "b.X10", "Which gate?"),
    node("objection", "audit1.O1", "Overstates the hinge."),
    node("entry", "notes:1", "The gate is fixed."),
    node("statement", "b.S9", "A gate needs posts."),
    node("statement", "b.S7", "One."),
    node("statement", "b.S8", "Two."),
    node("open_question", "OQ1", "Who has the key?"),
  ],
  edges: [
    edge("finding:F1", "in_answer", "answer:answer"),
    edge("finding:F1", "derived_from", "statement:a.S1"),
    edge("finding:F1", "cites", "entry:notes:1"),
    edge("finding:F2", "derived_from", "ledger_item:a.C1"),
    edge("statement:a.S1", "rests_on", "ledger_item:a.C1"),
    edge("statement:a.S1", "rests_on", "ledger_item:a.C2"),
    edge("ledger_item:a.C1", "cites", "entry:notes:1", { ambiguous: true }),
    edge("challenge:b.X1", "challenges", "statement:a.S1", { outcome: "answered_by_revision", standing: false }),
    edge("challenge:b.X1", "answered_by_revision", "statement:a.S1", { outcome: "answered_by_revision", standing: false }),
    edge("challenge:b.X10", "challenges", "ledger_item:a.C2", { outcome: "not_put_to_a_participant", standing: true }),
    edge("objection:audit1.O1", "objects_to", "finding:F1", { standing: true }),
    edge("statement:b.S7", "rests_on", "statement:b.S8"),
    edge("statement:b.S8", "rests_on", "statement:b.S7"),
  ],
});

/** About as large as the graph of a long real run: 400 objects and 700 links. */
export function large(): Graph {
  const count = { finding: 40, statement: 70, ledger_item: 130, challenge: 80, entry: 79 };
  const refs = (type: keyof typeof count) => Array.from({ length: count[type] }, (_, i) => node(type, `${type === "finding" ? "F" : `${type}.`}${i + 1}`));
  const [findings, statements, ledger, challenges, entries] = [refs("finding"), refs("statement"), refs("ledger_item"), refs("challenge"), refs("entry")];
  const edges = new Map<string, Edge>();
  const link = (source: Node, relation: Relation, target: Node) => {
    const next = edge(source.id, relation, target.id);
    edges.set(next.id, next);
  };
  const answer = node("answer", "answer");
  findings.slice(0, 20).forEach((f) => link(f, "in_answer", answer));
  findings.forEach((f, i) => [0, 1].forEach((k) => link(f, "derived_from", statements[(i * 7 + k * 3) % statements.length]!)));
  findings.forEach((f, i) => link(f, "cites", entries[(i * 5) % entries.length]!));
  statements.forEach((s, i) => [0, 1, 2].forEach((k) => link(s, "rests_on", ledger[(i * 2 + k * 11) % ledger.length]!)));
  ledger.forEach((l, i) => link(l, "cites", entries[(i * 3) % entries.length]!));
  challenges.forEach((c, i) => link(c, "challenges", i % 2 ? statements[i % statements.length]! : ledger[(i * 3) % ledger.length]!));
  challenges.forEach((c, i) => [0, 1].forEach((k) => i + k < 140 && link(c, "cites", entries[(i * 2 + k * 9) % entries.length]!)));
  return { nodes: [answer, ...findings, ...statements, ...ledger, ...challenges, ...entries], edges: [...edges.values()] };
}
