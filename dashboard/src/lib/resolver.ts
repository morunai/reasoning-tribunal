/** Turns references such as F3, C:F3, claude.r1.X2, OQ1, H1 or an entry id into the objects they name. */
import type {
  Agreement,
  Answer,
  Arm,
  Bundle,
  Challenge,
  Digest,
  DigestPivot,
  Entry,
  Finding,
  Hypothesis,
  LedgerItem,
  NextStep,
  Objection,
  Origin,
  Participant,
  Quote,
  Statement,
  TribunalRun,
} from "./bundle-types";

interface RunKinds {
  finding: Finding;
  statement: Statement;
  ledger_item: LedgerItem;
  challenge: Challenge;
  objection: Objection;
  participant: Participant;
  participant_answer: Participant;
  answer: Answer;
  next_step: NextStep;
  open_question: string;
  change_condition: string;
  /** The way the question is posed. */
  framing: null;
  synthesis: null;
}

export type RunKind = keyof RunKinds;

interface Common {
  /** The reference without an arm. */
  ref: string;
  /** Unambiguous in the whole bundle: `D:F3`, `H1`, or an entry id. */
  id: string;
  origin: Origin;
  /** The wording, for lists and previews. */
  text: string;
}

export type RunObject = {
  [K in RunKind]: Common & { kind: K; arm: string; run: TribunalRun; data: RunKinds[K] };
}[RunKind];

export type Resolved =
  | RunObject
  | (Common & { kind: "entry"; arm: null; data: Entry })
  | (Common & { kind: "hypothesis"; arm: null; data: Hypothesis })
  /** The statement the case turns on, in one language of the digest. Nothing in a bundle refers to it. */
  | (Common & { kind: "pivot"; arm: null; data: DigestPivot; lang: string });

/** `pivot:en`: under which the statement of a digest can be opened. */
export const pivotRef = (lang: string) => `pivot:${lang}`;

export type ObjectKind = Resolved["kind"];

/** Everything recorded about one reference by other objects of the same run. References have no arm. */
export interface Backlinks {
  findings: string[];
  statements: string[];
  participantAnswers: string[];
  nextSteps: string[];
  answer: boolean;
  challenges: string[];
  objections: string[];
  agreements: Agreement[];
}

export interface Citations {
  findings: string[];
  statements: string[];
  ledger: string[];
  challenges: string[];
}

const NO_CITATIONS: Citations = { findings: [], statements: [], ledger: [], challenges: [] };

export interface Resolver {
  /** `arm` is where a reference without a prefix is looked up. Default: `bundle.primary_arm`. */
  resolveRef(ref: string, arm?: string | null): Resolved | null;
  /** What names this reference as its basis, target or source, within one run. */
  backlinks(ref: string, arm: string): Backlinks;
  /** What quotes an entry, within one run. */
  citations(entry: string, arm: string): Citations;
  /** Ids of the entries that one object quotes. */
  quotedEntries(target: Resolved): string[];
  /** Every object that a bundle can refer to, for the search. */
  all(): Resolved[];
}

const entriesOf = (quotes: Quote[]) => [...new Set(quotes.flatMap((quote) => quote.entry_ids))];

function indexRun(arm: string, run: TribunalRun): Map<string, RunObject> {
  const index = new Map<string, RunObject>();
  const add = <K extends RunKind>(kind: K, ref: string, data: RunKinds[K], text: string) => {
    const item = { kind, ref, id: `${arm}:${ref}`, arm, run, data, text, origin: "experiment" };
    index.set(ref, item as unknown as RunObject);
  };
  add("answer", "answer", run.answer, run.answer.text || run.answer.inconclusive_reason || "No answer was given.");
  add("synthesis", "synthesis", null, "The synthesis as a whole");
  add("framing", "framing", null, "The way the question is posed");
  for (const p of run.participants) {
    add("participant", p.id, p, p.id);
    const said = p.final_answer || p.inconclusive_reason;
    if (said) add("participant_answer", `${p.id}.answer`, p, said);
  }
  for (const f of run.findings) add("finding", f.id, f, f.text);
  for (const s of run.statements) add("statement", s.ref, s, s.text);
  for (const l of run.ledger) add("ledger_item", l.ref, l, l.text ?? l.quotes[0]?.text ?? "");
  for (const c of run.challenges) add("challenge", c.ref, c, c.text);
  for (const o of run.objections) add("objection", o.id, o, o.text);
  run.open_questions.forEach((text, i) => add("open_question", `OQ${i + 1}`, text, text));
  run.change_conditions.forEach((text, i) => add("change_condition", `CC${i + 1}`, text, text));
  run.next_steps.forEach((step, i) => add("next_step", `NS${i + 1}`, step, step.text));
  return index;
}

function indexCitations(run: TribunalRun): Map<string, Citations> {
  const index = new Map<string, Citations>();
  const note = (key: keyof Citations, ref: string, quotes: Quote[]) => {
    for (const entry of entriesOf(quotes)) {
      let item = index.get(entry);
      if (!item) index.set(entry, (item = { findings: [], statements: [], ledger: [], challenges: [] }));
      item[key].push(ref);
    }
  };
  for (const f of run.findings) note("findings", f.id, f.quotes);
  for (const s of run.statements) note("statements", s.ref, s.quotes);
  for (const l of run.ledger) note("ledger", l.ref, l.quotes);
  for (const c of run.challenges) note("challenges", c.ref, c.quotes);
  return index;
}

export function createResolver(bundle: Bundle): Resolver {
  const { primary_arm: primary } = bundle.bundle;
  const entries = new Map(bundle.case.entries.map((entry) => [entry.id, entry]));
  const hypotheses = new Map((bundle.analysis?.hypotheses ?? []).map((h) => [h.id, h]));
  const runs = new Map<string, { run: TribunalRun; index: Map<string, RunObject>; cited: Map<string, Citations> }>();
  for (const { id, tribunal: run } of tribunalArms(bundle)) {
    runs.set(id, { run, index: indexRun(id, run), cited: indexCitations(run) });
  }

  const entryObject = (entry: Entry): Resolved => ({
    kind: "entry",
    ref: entry.id,
    id: entry.id,
    arm: null,
    origin: "experiment",
    text: entry.text,
    data: entry,
  });
  const hypothesisObject = (h: Hypothesis): Resolved => ({
    kind: "hypothesis",
    ref: h.id,
    id: h.id,
    arm: null,
    origin: h.origin,
    text: `${h.title}. ${h.statement}`,
    data: h,
  });

  const pivots = new Map(
    (bundle.digests ?? []).flatMap((digest: Digest): [string, Resolved][] => {
      const { pivot, lang } = digest;
      const ref = pivotRef(lang);
      return pivot ? [[ref, { kind: "pivot", ref, id: ref, arm: null, origin: pivot.origin, text: pivot.claim, data: pivot, lang }]] : [];
    }),
  );

  return {
    resolveRef(ref, arm = primary) {
      // Entry ids come first, as in the exporter: `offer-letter:3` has a colon but no arm.
      const entry = entries.get(ref);
      if (entry) return entryObject(entry);
      const colon = ref.indexOf(":");
      const named = colon > 0 ? runs.get(ref.slice(0, colon)) : undefined;
      if (named) return named.index.get(ref.slice(colon + 1)) ?? null;
      const found = arm === null ? undefined : runs.get(arm)?.index.get(ref);
      if (found) return found;
      const hypothesis = hypotheses.get(ref);
      return hypothesis ? hypothesisObject(hypothesis) : (pivots.get(ref) ?? null);
    },
    backlinks(ref, arm) {
      const run = runs.get(arm)?.run;
      return {
        findings: run?.findings.filter((f) => f.derived_from.includes(ref)).map((f) => f.id) ?? [],
        statements: run?.statements.filter((s) => s.basis.includes(ref)).map((s) => s.ref) ?? [],
        participantAnswers: run?.participants.filter((p) => p.answer_basis.includes(ref)).map((p) => `${p.id}.answer`) ?? [],
        nextSteps: run?.next_steps.flatMap((s, i) => (s.basis.includes(ref) ? [`NS${i + 1}`] : [])) ?? [],
        answer: run?.answer.basis.includes(ref) ?? false,
        challenges: run?.challenges.filter((c) => c.target === ref).map((c) => c.ref) ?? [],
        objections: run?.objections.filter((o) => o.target_ref === ref).map((o) => o.id) ?? [],
        agreements: run?.agreements.filter((a) => a.target === ref) ?? [],
      };
    },
    citations: (entry, arm) => runs.get(arm)?.cited.get(entry) ?? NO_CITATIONS,
    quotedEntries(target) {
      switch (target.kind) {
        case "finding":
        case "statement":
        case "ledger_item":
        case "challenge":
          return entriesOf(target.data.quotes);
        default:
          return [];
      }
    },
    all: () => [
      ...[...runs.values()].flatMap(({ index }) => [...index.values()]),
      ...[...hypotheses.values()].map(hypothesisObject),
      ...[...entries.values()].map(entryObject),
    ],
  };
}

/** Arms that can be shown as a tribunal, the primary one first. */
export const tribunalArms = (bundle: Bundle): (Arm & { tribunal: TribunalRun })[] =>
  bundle.arms
    .filter((arm): arm is Arm & { tribunal: TribunalRun } => arm.tribunal !== null)
    .sort((a, b) => Number(b.id === bundle.bundle.primary_arm) - Number(a.id === bundle.bundle.primary_arm));
