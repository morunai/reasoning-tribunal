/** The research report: the whole bundle as one Markdown text. The view renders the same text that is exported. */
import type {
  Arm,
  Bundle,
  Challenge,
  ChangeValue,
  Decision,
  Digest,
  DigestReview,
  Origin,
  Quote,
  ReasonedText,
  ReviewedLink,
  TribunalRun,
  Verdict,
} from "./bundle-types";
import { hasStopped } from "./effort";
import { bytes, dollars, duration, integer, plural, ratio, utc } from "./format";
import {
  ARM_STATUS,
  AUDIT_ISSUE,
  CLAIM_KIND,
  CONCESSION,
  CONDITION,
  EPISTEMIC,
  FLOOR,
  ISSUE,
  LEDGER,
  NO_LISTED_CONDITIONS,
  OBJECTION_OUTCOME,
  ORIGIN,
  OUTCOME,
  REPLY,
  REVIEW,
  SEVERITY,
  STATUS,
  SYNTHESIS,
} from "./labels";
import { digestCheck } from "./narrative";
import { createResolver, tribunalArms } from "./resolver";
import { armAnswer, conditionLabels, conditionState, evidenceSize, METRICS, negativeText, referenceArm, scoresDiffer, scoresOf, studyOptions, studyReference, tallyLinks, tallyText } from "./selectors";

/** Text of the bundle inside Markdown: shown as it is, never read as markup. */
const esc = (text: string) =>
  text
    .replace(/[\\`*_[\]<>|~]/g, "\\$&")
    .replace(/^(\s*)([#+-])/gm, "$1\\$2")
    .replace(/^(\s*\d+)([.)])/gm, "$1\\$2");
/** The same on one line, for list items and table cells. */
const line = (text: string) => esc(text.replace(/\s+/g, " ").trim());
/** Several paragraphs, indented to stay inside a list item. */
const paragraphs = (text: string, indent = "") =>
  esc(text.trim())
    .split(/\n\s*\n/)
    .map((p) => indent + p.replace(/\n/g, `  \n${indent}`))
    .join("\n\n");

/** The run beside its numbers, with a word where it did not finish. */
const stoppedId = (arm: Arm) => (hasStopped(arm) ? `${arm.id} (stopped)` : arm.id);

const table = (head: string[], rows: string[][], right: number[] = []) =>
  [
    `| ${head.join(" | ")} |`,
    `| ${head.map((_, i) => (right.includes(i) ? "---:" : "---")).join(" | ")} |`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");

export interface ReportOptions {
  /** Writes references as `[[F3]]`, which the app turns into links. The exported file has plain `F3`. */
  links?: boolean;
}

export interface ReportSection {
  /** Null for text about the report itself. */
  origin: Origin | null;
  markdown: string;
}

export const researchReport = (bundle: Bundle, options?: ReportOptions): string =>
  `${researchSections(bundle, options)
    .map((s) => s.markdown)
    .join("\n\n")}\n`;

/** The report in parts, each of one layer, so that the view can mark which is which. */
export function researchSections(bundle: Bundle, { links = false }: ReportOptions = {}): ReportSection[] {
  const sections: { origin: Origin | null; blocks: string[] }[] = [];
  const add = (...blocks: string[]) => sections.at(-1)!.blocks.push(...blocks.filter(Boolean));
  const section = (origin: Origin | null, ...blocks: string[]) => {
    sections.push({ origin, blocks: [] });
    add(...blocks);
  };
  const runs = tribunalArms(bundle);
  const resolver = createResolver(bundle);

  /** References of one run. In the text as a whole a bare F3 would be ambiguous between runs, so links carry the arm. */
  const refs = (arm: string | null) => {
    const one = (ref: string) => {
      const entry = bundle.case.entries.some((e) => e.id === ref);
      const full = arm && !entry && !bundle.arms.some((a) => a.tribunal && ref.startsWith(`${a.id}:`)) ? `${arm}:${ref}` : ref;
      return links ? `[[${full}]]` : line(ref);
    };
    const list = (items: readonly string[]) => (items.length ? items.map(one).join(", ") : "none");
    return { one, list };
  };

  const quotes = (items: Quote[], arm: string) => {
    const { list } = refs(arm);
    return items
      .map((quote) => {
        const place = quote.places[0];
        const at = place ? `${place.source}, line ${place.first_line}${place.last_line === place.first_line ? "" : ` to ${place.last_line}`}` : "place unknown";
        const notes = [
          quote.clipped && place?.sentence && `whole sentence: “${line(place.sentence)}”`,
          quote.ambiguous && `occurs in ${quote.places.length} places; the run does not know which was meant`,
          quote.altered && quote.model_wrote && `the model typed: “${line(quote.model_wrote)}”`,
          !quote.found && "not located in the input",
        ].filter(Boolean);
        return `  - Quote: “${line(quote.text)}” (${line(at)}; ${list(quote.entry_ids)})${notes.length ? `; ${notes.join("; ")}` : ""}`;
      })
      .join("\n");
  };

  const info = bundle.bundle;
  const size = evidenceSize(bundle.case);
  section(
null,
    `# Research report: ${line(info.title)}`,
    info.synthetic
      ? "**Synthetic demonstration data.** Every person, place and event in this case is invented."
      : "**Private data.** This report quotes private material. Do not publish it.",
    "This report is generated from the result bundle without a model. It repeats what the bundle holds and adds no judgment.",
  );

  section(null, "## How to read it");
  add(
    [
      `- **${ORIGIN.experiment.label}** (experiment): findings, challenges, objections and quotes. Recorded does not mean true. Labels were chosen by models.`,
      `- **${ORIGIN.post_hoc_analysis.label}** (post-hoc analysis): candidate explanations by a model that saw the results. Not findings.`,
      `- **${ORIGIN.decision_recommendation.label}** (decision recommendation): conditional advice from a model. Not findings.`,
      "- A reference that leads somewhere proves only that its target exists, not that the target supports the claim.",
      "- This is one case, run once. It shows what each arm did with this material, not that one way is better in general.",
    ].join("\n"),
  );

  section("experiment", "## The case", "### Question", paragraphs(bundle.case.question));
  if (bundle.case.context) add("### Context", paragraphs(bundle.case.context));
  add(
    "### Material",
    `${plural(size.documents, "supplied document")} (${bytes(size.documentBytes)}), cut into ${plural(size.passages.document, "passage")}. The context has ${plural(size.passages.context, "passage")} and the question ${size.passages.question}. ${size.dated ? `${plural(size.dated, "passage")} carry the time they were sent, from ${size.first} to ${size.last}.` : "No passage is dated."}`,
  );

  section("experiment", "## Configuration and effort");
  add("Origin: experiment.");
  add(
    table(
      ["Arm", "What was done", "Status", "Models requested", "Models reported back", "Participants' effort setting"],
      bundle.arms.map((arm) => [
        arm.id,
        line(arm.label),
        ARM_STATUS[arm.status] + (arm.error ? ` (${line(`${arm.error.kind}: ${arm.error.message}`)})` : ""),
        line(arm.participants.join(", ")),
        line(arm.models_reported.join(", ") || "not reported"),
        line(Object.entries(arm.roles).flatMap(([name, role]) => (role.effort ? [`${name}: ${role.effort}`] : [])).join(", ") || "provider default"),
      ]),
    ),
    table(
      ["Arm", "Calls", "Attempts", "Rejected", "Failed", "Time", "Input tokens", "Output tokens", "Cost", "Cost reported for", "Largest request"],
      bundle.arms.map((arm) => [
        stoppedId(arm),
        integer(arm.calls),
        integer(arm.attempts),
        integer(arm.rejected),
        integer(arm.failed),
        duration(arm.wall_seconds),
        `${integer(arm.input_tokens.sum)}${arm.input_tokens.reported < arm.input_tokens.of ? ` (${arm.input_tokens.reported} of ${arm.input_tokens.of} attempts)` : ""}`,
        `${integer(arm.output_tokens.sum)}${arm.output_tokens.reported < arm.output_tokens.of ? ` (${arm.output_tokens.reported} of ${arm.output_tokens.of} attempts)` : ""}`,
        dollars(arm.cost_usd.sum),
        `${arm.cost_usd.reported} of ${arm.cost_usd.of} attempts`,
        bytes(arm.largest_request_bytes),
      ]),
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    ),
  );
  if (bundle.arms.some(hasStopped)) add("The numbers of a run that stopped are what it used until then, not the cost of a finished run.");
  const reference = referenceArm(bundle.arms);
  if (reference) {
    add(
      "Relative to arm A. Arms with another model differ in more than the method.",
      table(
        ["Arm", "Input tokens", "Output tokens", "Time", "Calls"],
        bundle.arms.map((arm) => [
          stoppedId(arm),
          // What a run that stopped would have taken to the end is not known, so it has no multiple.
          ...(hasStopped(arm)
            ? Array.from({ length: 4 }, () => "stopped")
            : [
                ratio(arm.input_tokens.sum, reference.input_tokens.sum),
                ratio(arm.output_tokens.sum, reference.output_tokens.sum),
                ratio(arm.wall_seconds, reference.wall_seconds),
                ratio(arm.calls, reference.calls),
              ]),
        ]),
        [1, 2, 3, 4],
      ),
    );
  }

  if (runs.length) {
    section("experiment", "## Counts per tribunal run", "Origin: experiment.");
    add(
      table(
        ["Measure", ...runs.map((arm) => `Run ${arm.id}`), "What it counts", "What it does not show"],
        METRICS.flatMap(({ metrics }) => metrics.map((m) => [m.label, ...runs.map((arm) => integer(m.value(arm.tribunal))), m.counts, m.not])),
        runs.map((_, i) => i + 1),
      ),
    );
  }
  for (const arm of runs) run(arm, arm.tribunal);

  function run(arm: Arm, r: TribunalRun) {
    const { one, list } = refs(arm.id);
    const name = `Run ${arm.id}`;
    const items = (texts: string[], prefix: string) => texts.map((text, i) => `- ${one(`${prefix}${i + 1}`)}: ${line(text)}`).join("\n");
    section("experiment", `## ${name}: ${line(arm.label)}`, "Origin: experiment.");

    add(`### ${name}: answer`);
    const said = armAnswer(arm);
    add(said.text ? paragraphs(said.text) : `**The run gave no answer.** ${line(said.reason ?? "")}`);
    add(
      [
        `- Built on: ${list(r.answer.basis)}`,
        `- Rests at weakest on: ${r.answer.floor ? FLOOR[r.answer.floor] : "not recorded"}${r.answer.floor_source ? ` (${one(r.answer.floor_source)})` : ""}. A warning, not a score.`,
        `- Serious challenges beneath it: ${list(r.answer.serious_challenges)}`,
        `- Contested by a critical audit objection: ${r.answer_contested ? "yes" : "no"}`,
        `- Audit: ${SYNTHESIS[r.synthesis_status]}; ${r.audit.independent ? "by another model than the one that wrote it" : "by the same model that wrote it"}; ${r.audit.repaired ? "the text was corrected once" : "the text was not corrected"}`,
        r.answer.numbers_not_in_input.length ? `- Numbers not found in the input: ${line(r.answer.numbers_not_in_input.join(", "))}` : "",
        r.degraded ? "- A call was lost for good during this run." : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );

    add(`### ${name}: participants`);
    for (const p of r.participants) {
      add(
        `**${line(p.id)}** (${line(p.reported_models.join(", ") || `${p.requested_model ?? "unknown model"}, as requested`)}; ${p.status}; own confidence: ${p.confidence ?? "not stated"}, not calibrated). Final answer, resting on ${list(p.answer_basis)}:`,
        paragraphs(p.final_answer ?? p.inconclusive_reason ?? "No answer."),
      );
    }

    add(`### ${name}: findings (${r.findings.length})`);
    for (const f of r.findings) {
      add(
        [
          `- ${links ? one(f.id) : `**${f.id}**`} ${line(f.text)}`,
          `  - Class: ${EPISTEMIC[f.epistemic_class].label.toLowerCase()} (label of the model: ${STATUS[f.status]}). Rests at weakest on: ${f.floor ? FLOOR[f.floor] : "not recorded"}${f.floor_source ? ` (${one(f.floor_source)})` : ""}.`,
          `  - Derived from: ${list(f.derived_from)}`,
          f.trace.serious_challenges.length ? `  - Serious challenges beneath it: ${list(f.trace.serious_challenges)}` : "",
          f.contested ? `  - **Contested.** Dissent: ${line(f.dissent ?? "not stated")}` : "",
          quotes(f.quotes, arm.id),
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }

    add(`### ${name}: challenges (${r.challenges.length})`);
    add(r.challenges.length ? "That a challenge stands does not mean that it is right." : "None were raised.");
    for (const c of r.challenges) add(challenge(c, one, quotes(c.quotes, arm.id)));
    if (r.unrepeated_challenges.length) {
      add("Raised in a rejected reply and lost in the correction. Nobody was asked to answer them:");
      add(r.unrepeated_challenges.map((c) => `- ${line(c.raised_by)}, against ${line(c.target)} (${SEVERITY[c.severity]}, ${ISSUE[c.issue]}): ${line(c.text)}`).join("\n"));
    }

    add(`### ${name}: changes (${r.changes.length})`);
    add(
      r.changes
        .map(
          (c) =>
            `- ${one(c.ref)}, round ${c.round}, ${line(c.participant)}: ${CONCESSION[c.concession]}\n  - Before: ${changed(c.before)}\n  - After: ${changed(c.after)}`,
        )
        .join("\n") || "None.",
    );

    add(`### ${name}: agreements and dissent`);
    add(r.agreements.map((a) => `- ${line(a.participant)} agrees with ${one(a.target)} (${a.state}): ${line(a.text)}`).join("\n") || "No agreement was stated outright. That does not mean the participants disagree.");
    const dissents = r.findings.filter((f) => f.dissent);
    add(dissents.map((f) => `- Dissent on ${one(f.id)}: ${line(f.dissent!)}`).join("\n") || "No finding records a dissent.");
    if (r.reading_conflicts.length) {
      add("Passages that the participants read differently:");
      add(
        r.reading_conflicts
          .map((c) => `- ${c.passages.map((p) => `“${line(p.text)}” (${line(p.source)}, line ${p.line})`).join("; ")}: ${c.premises.map((p) => `${one(p.ref)} as ${LEDGER[p.kind]}`).join(", ")}`)
          .join("\n"),
      );
    }
    if (r.blind_spots.length) {
      add("What a participant thinks all readings share:", r.blind_spots.map((b) => `- ${line(b.participant)}, round ${b.round}: ${line(b.text)}`).join("\n"));
    }

    add(`### ${name}: audit objections (${r.objections.length})`);
    if (r.audit.faithful_reason) add(`The auditor's reason for not objecting further: ${line(r.audit.faithful_reason)}`);
    for (const o of r.objections) {
      add(
        [
          `- ${one(o.id)} against ${o.target_ref ? one(o.target_ref) : `${line(o.target)}, in an earlier wording`} (${SEVERITY[o.severity]}, ${AUDIT_ISSUE[o.issue]}): ${line(o.text)}`,
          `  - Outcome: ${OBJECTION_OUTCOME[o.outcome]}. Still on record: ${o.standing ? "yes" : "no"}.`,
          `  - Points to: ${list(o.evidence)}`,
          o.response ? `  - Synthesizer (${o.response.action === "accept" ? "accepted" : "rejected"}): ${line(o.response.text)}` : "",
          o.verdict ? `  - Auditor's second look (${o.verdict.verdict}): ${line(o.verdict.text)}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }
    if (!r.objections.length) add("None were raised.");

    add(`### ${name}: open questions`, items(r.open_questions, "OQ") || "None.");
    add(`### ${name}: what would change the answer`, items(r.change_conditions, "CC") || "None.");
    add(`### ${name}: suggested steps`);
    add(r.next_steps.map((s, i) => `- ${one(`NS${i + 1}`)}: ${line(s.text)} (rests on ${list(s.basis)})`).join("\n") || "None.");

    add(`### ${name}: statements and premises`, "What the findings refer to, in the final wording of the participants.");
    add(
      r.statements
        .map((s) => `- ${one(s.ref)} (${STATUS[s.status]}${s.retracted ? ", **taken back**" : ""}): ${line(s.text)} Rests on ${list(s.basis)}.`)
        .join("\n"),
      r.ledger.map((l) => `- ${one(l.ref)} (${LEDGER[l.kind]}): ${line(l.text ?? l.quotes.map((q) => `“${q.text}”`).join(" "))}`).join("\n"),
    );

    if (r.failures.length) {
      add(`### ${name}: lost calls`, r.failures.map((f) => `- ${line([f.stage, f.participant, f.kind].filter(Boolean).join(", "))}: ${line(f.message)}${f.effect ? ` Effect: ${line(f.effect)}` : ""}`).join("\n"));
    }
    add(`### ${name}: calls`);
    add(
      table(
        ["Call", "Role", "Actor", "Model", "Attempts", "Outcome", "Time", "Request"],
        r.calls.map((c) => [line(c.name), c.role, line(c.actor), line(c.reported_model ?? `${c.requested_model ?? "unknown"} (requested)`), integer(c.attempts), line(c.outcome), duration(c.seconds), bytes(c.request_bytes)]),
        [4, 6, 7],
      ),
    );
    add(`### ${name}: limitations`, r.limitations.map((text) => `- ${line(text)}`).join("\n") || "None recorded.");
  }

  const singles = bundle.arms.filter((arm) => !arm.tribunal);
  if (singles.length) {
    section("experiment", "## Answers of the other arms", "Origin: experiment. Headings inside these answers are set lower to fit this report.");
    for (const arm of singles) {
      const { text, reason } = armAnswer(arm);
      add(`### Arm ${arm.id}: ${line(arm.label)}`, text ? lowerHeadings(text) : `There is no answer. ${line(reason ?? "")}`);
    }
  }

  const { list } = refs(info.primary_arm);
  const reasoned = (items: ReasonedText[]) => items.map((i) => `- ${line(i.text)}${i.refs.length ? ` (${list(i.refs)})` : ""}`).join("\n") || "None stated.";

  /** With the id, because the texts of the analysis name conditions and options by it. */
  const conditions = conditionLabels(bundle);
  const named = (id: string) => (conditions.has(id) ? `${line(id)} ${line(conditions.get(id)!)}` : line(id));

  for (const digest of bundle.digests ?? []) digestSection(digest);

  /** The words that the Reader leads with, each with what it cites and whether a second model checked it. */
  function digestSection(d: Digest) {
    const check = digestCheck(d);
    const review = ({ status, reviewer_model, note }: DigestReview) => `${REVIEW[status]}${reviewer_model ? ` (${line(reviewer_model)})` : ""}${note ? `: ${line(note)}` : ""}`;
    const foot = (item: { refs: string[]; review: DigestReview }) => `Cites ${list(item.refs)}. Review: ${review(item.review)}.`;
    const lines = (texts: string[]) => texts.map((text) => `- ${line(text)}`).join("\n");
    section(
      "post_hoc_analysis",
      `## Plain-language account, written after the run (${line(d.lang)})`,
      `Origin: post-hoc analysis, by ${line(d.provenance.author_model)}, ${utc(d.provenance.written_utc)}, from ${line(d.provenance.inputs.join(", ") || "sources that it does not name")}. ${line(d.provenance.note)}`,
      `The Reader speaks in these words. They retell the record and are not part of it. A second model checked ${check.checked} of ${plural(check.total, "item")}${check.disputed ? ` and disputes ${check.disputed}` : ""}.`,
      `**${line(d.title)}** ${line(d.question)}`,
      "### Account: conclusion",
      `**${line(d.conclusion.headline)}** ${line(d.conclusion.body)}`,
      foot(d.conclusion),
      "### Account: how well it is supported",
      line(d.support.statement),
      foot(d.support),
    );
    if (d.pivot) {
      const { claim, claim_kind, sources, missing } = d.pivot;
      add(
        "### Account: what the case turns on",
        `${line(claim)} (${CLAIM_KIND[claim_kind].toLowerCase()})`,
        "Passages about it. That the words are there does not show that they support the claim.",
        sources.map((s) => `- ${line(s.label)}: “${line(s.quote)}” (${list([s.quote_ref])})`).join("\n"),
        missing ? `Not in the record: ${line(missing.label)}. ${line(missing.note)}` : "",
        foot(d.pivot),
      );
    }
    const part = <T extends { review: DigestReview }>(name: string, items: readonly T[], text: (item: T) => string, refs: (item: T) => string[]) => {
      if (items.length) add(`### Account: ${name}`, items.map((item) => `- ${text(item)}\n  - ${foot({ refs: refs(item), review: item.review })}`).join("\n"));
    };
    part("what is uncertain", d.uncertain, (q) => `${line(q.text)}${q.who_could_answer ? ` Could answer: ${line(q.who_could_answer)}.` : ""}`, (q) => q.refs);
    add("### Account: why it matters", line(d.why_it_matters.text), foot(d.why_it_matters));
    part("key findings", d.key_findings, (f) => `**${line(f.title)}** ${line(f.text)} (${STATUS[f.status_word]})`, (f) => f.finding_refs);
    part("what it revealed", d.revealed, (r) => `**${line(r.title)}** ${line(r.text)}`, (r) => r.refs);
    part("what changed", d.changed, (c) => `**${line(c.title)}** (${list([c.change_ref])})\n  - Before: ${line(c.plain_before)}\n  - After: ${line(c.plain_after)}\n  - Why: ${line(c.why)}`, (c) => c.refs);
    part("disagreements", d.disagreements, (x) => `**${line(x.topic)}**${x.sides.map((s) => `\n  - ${line(s.who)}: ${line(s.position)} (${list(s.refs)})`).join("")}\n  - Resolved: ${x.resolved}. ${line(x.how)}`, (x) => x.refs);
    if (d.recommendation) {
      const r = d.recommendation;
      add("### Account: recommendation", `**${line(r.headline)}** It retells option ${line(r.chosen_option)} of the decision below. A recommendation, not a finding.`, "Why:", lines(r.why), "It holds only if:", lines(r.conditions) || "None stated.", "What to do:", lines(r.next_steps) || "None stated.", foot(r));
    }
    add("### Account: how it was done", line(d.method.text), "Its limits:", lines(d.method.limits) || "None stated.", foot(d.method));
  }

  if (bundle.analysis) {
    const { provenance, hypotheses, decision } = bundle.analysis;
    section(
"post_hoc_analysis",
      "## Hypotheses written after the run",
      `Origin: post-hoc analysis, by ${line(provenance.author_model)}, ${utc(provenance.written_utc)}. ${line(provenance.note)}`,
      "Candidate explanations written by a model after the run. They are not findings of the experiment. No weights or probabilities are shown because none were measured.",
    );
    const cited = (items: ReviewedLink[]) =>
      items
        .map((l) => {
          const text = `${links ? `[[${l.ref}]]` : line(l.ref)}: ${line(l.note)}`;
          return `- ${l.review.status === "rejected" ? `~~${text}~~` : text} (${REVIEW[l.review.status]}${l.review.note ? `: ${line(l.review.note)}` : ""})`;
        })
        .join("\n") || "None.";
    for (const h of hypotheses) {
      add(
        `### ${h.id}: ${line(h.title)}`,
        paragraphs(h.statement),
        `Status given by its author: ${h.epistemic_status.replaceAll("_", " ")}. Alternatives: ${h.alternatives.join(", ") || "none"}.`,
        `Cited in support, ${tallyText(tallyLinks(h.supporting))}:`,
        cited(h.supporting),
        `Cited against, ${tallyText(tallyLinks(h.counter))}:`,
        cited(h.counter),
      );
      if (h.model_disagreement.length) add("Where the models differed:", h.model_disagreement.map((d) => `- ${line(d.note)} (${list(d.refs)})`).join("\n"));
      if (h.unknowns.length) add("What remains unknown:", h.unknowns.map((u) => `- ${line(u)}`).join("\n"));
    }
    if (decision) decisionSection(decision);
  }

  function verdict(v: Verdict, options: Map<string, { label: string }>) {
    add(
      `**${line(v.chosen_option)}${options.has(v.chosen_option) ? ` ${line(options.get(v.chosen_option)!.label)}` : ""}.** ${line(v.statement)}`,
      `Holds only if: ${v.conditional_on.map((id) => named(id)).join("; ") || NO_LISTED_CONDITIONS}.`,
      "Because:",
      reasoned(v.because),
      "Would reverse if:",
      reasoned(v.would_reverse_if),
      "Next actions:",
      v.next_actions.map((a) => `- ${line(a.text)}${a.by_when ? ` When: ${line(a.by_when)}.` : ""} ${a.reversible ? "Can be undone." : "Cannot be undone."}`).join("\n") || "None stated.",
      v.confidence_note ? `Its own note on confidence: ${line(v.confidence_note)}` : "",
    );
  }

  function decisionSection(d: Decision) {
    const options = new Map(d.options.map((o) => [o.id, o]));
    const names = (ids: string[]) => ids.map((id) => `${line(id)} ${line(options.get(id)?.label ?? "")}`.trim()).join(", ");
    section("decision_recommendation", "## Decision", "Origin: decision recommendation. A conditional recommendation from a model, not a finding.", line(d.question), line(d.note), "### Decision: verdict");
    verdict(d.verdict, options);
    for (const v of d.verdicts_by_source) {
      add(`### Decision: verdict of ${line(v.source)}`);
      verdict(v.verdict, options);
    }
    add("### Decision: options");
    for (const o of d.options) {
      const part = (title: string, texts: string[]) => (texts.length ? `  - ${title}: ${texts.map(line).join("; ")}` : "");
      add(
        [
          `- **${line(o.id)} ${line(o.label)}**${o.status_quo ? " (status quo)" : ""}${o.information_gathering ? " (find out first)" : ""}: ${line(o.description)}`,
          part("Requires", o.requires),
          part("Constraints", o.constraints),
          part("Uncertainties", o.uncertainties),
          part("Opportunity costs", o.opportunity_costs),
          part("Could fail if", o.failure_scenarios),
          `  - Reversibility: ${o.reversibility.level.replaceAll("_", " ")}. ${line(o.reversibility.basis)}`,
          o.refs.length ? `  - See ${list(o.refs)}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }
    add(
      "### Decision: assumptions, preferences and rules",
      [...d.assumptions, ...d.preferences].map((c) => `- ${named(c.id)} (${CONDITION[c.default ? conditionState(c, resolver.resolveRef) : "off"].label.toLowerCase()})`).join("\n") || "None.",
      d.rules
        .map((r) => {
          const when = [...r.when.all.map(named), ...r.when.none.map((id) => `not: ${named(id)}`)];
          return `- ${line(r.id)}: if ${when.join("; ")}, then ${names(r.favours) || "nothing"} is favoured. ${line(r.rationale)}`;
        })
        .join("\n") || "No rules.",
      "### Decision: what would reverse it",
      reasoned(d.reversal_conditions),
    );
  }

  const study = bundle.decision_study;
  if (study) {
    section(
"decision_recommendation",
      "## Decision Study",
      "Origin: decision recommendation. A separate experiment on ways of deciding. The arms are not ranked.",
      `Question: ${line(study.question)}`,
      `Input: ${line(study.input.description)} (SHA-256 ${study.input.sha256})`,
      `Preferences stated:`,
      reasoned(study.preferences_stated),
    );
    const base = studyReference(study.arms);
    add(
      table(
        ["Arm", "Method", "Models", "Calls", "Time", "Input tokens", "Output tokens", "Time to S1", "Input to S1", "Output to S1"],
        study.arms.map((a) => [
          `${a.id} ${line(a.label)}`,
          a.method.replaceAll("_", " "),
          line(a.models.join(", ")),
          integer(a.calls),
          duration(a.wall_seconds),
          integer(a.input_tokens),
          integer(a.output_tokens),
          ratio(a.wall_seconds, base?.wall_seconds),
          ratio(a.input_tokens, base?.input_tokens),
          ratio(a.output_tokens, base?.output_tokens),
        ]),
        [3, 4, 5, 6, 7, 8, 9],
      ),
    );
    const options = studyOptions(study, bundle.analysis?.decision ?? null);
    for (const a of study.arms) {
      add(`### Decision Study: ${a.id}, ${line(a.label)}`);
      if (a.verdict) verdict(a.verdict, options);
      else add("This arm gave no verdict.");
      const relevance = (value: boolean | null) => (value === null ? "relevance not judged" : value ? "bears on the decision" : "does not bear on the decision");
      if (a.objections_raised.length) add("Objections raised:", a.objections_raised.map((o) => `- ${line(o.text)} (${relevance(o.decision_relevant)}${o.refs.length ? `; ${list(o.refs)}` : ""})`).join("\n"));
    }
    if (study.assessment) {
      const { assessment } = study;
      const { by, notes, negative_result, rubric } = assessment;
      add("### Decision Study: assessment", `By ${by === "human" ? "a person" : line(by)}. ${line(notes)}`);
      if (negative_result !== null) add(negativeText(negative_result));
      const by_arm = (criterion: string) => 
        study.arms.map((a) => {
          const scores = scoresOf(assessment, a.id, criterion);
          const each = scores.map((s) => `${s.score}${s.note ? ` (${line(s.note)})` : ""}`).join(" / ");
          return `${each || "–"}${scoresDiffer(scores) ? ". The assessors differ." : ""}`;
        });
      add(
        table(["Criterion", "What it means", ...study.arms.map((a) => a.id)], rubric.map((r) => [line(r.criterion), line(r.definition), ...by_arm(r.criterion)])),
        "Each score is one assessor's judgment for one criterion. This report does not add them up.",
      );
    }
  }

  section(null, "## Reproducibility");
  add(`Bundle ${info.id}, format version ${bundle.schema_version}, written by ${line(info.generator.name)} ${line(info.generator.version)}. References without an arm mean run ${info.primary_arm ?? "–"}. The last run ended ${utc(info.created_utc)}.`);
  for (const s of info.sources) {
    add(
      `### Source folder ${s.index + 1}: ${line(s.folder_name)}`,
      [
        `- Arms: ${s.arms.join(", ")}`,
        `- Plan fingerprint: ${s.plan_fingerprint ?? "not recorded"}`,
        `- Engine version: ${s.engine_version ?? "not recorded"}; mode: ${s.mode ?? "not recorded"}; self-critique rounds: ${s.self_critique_rounds ?? "not recorded"}`,
        `- Started ${utc(s.started_utc)}, finished ${utc(s.finished_utc)}; status: ${s.status ?? "not recorded"}`,
      ].join("\n"),
      table(
        ["Frozen file or prompt", "SHA-256"],
        [
          ...Object.entries(s.frozen_sha256).map(([name, hash]) => [line(name), `\`${hash}\``]),
          ...Object.entries(s.prompt_sha256).map(([name, hash]) => [`prompt: ${line(name)}`, `\`${hash}\``]),
          ...(s.rubric_sha256 ? [["scoring rubric", `\`${s.rubric_sha256}\``]] : []),
        ],
      ),
    );
  }
  return sections.map(({ origin, blocks }) => ({ origin, markdown: blocks.join("\n\n") }));
}

const changed = (value: ChangeValue | string | null) =>
  value === null ? "nothing" : typeof value === "string" ? line(value) : `${line(value.text)} (${STATUS[value.status]})`;

function challenge(c: Challenge, one: (ref: string) => string, quoted: string): string {
  return [
    `- ${one(c.ref)} against ${one(c.target)} (${SEVERITY[c.severity]}, ${ISSUE[c.issue]}; raised by ${line(c.raised_by)}, ${c.round ? `round ${c.round}` : "first reading"}): ${line(c.text)}`,
    `  - Outcome: ${OUTCOME[c.outcome].label.toLowerCase()} (run's own word: ${c.resolution}). Still stands: ${c.standing ? "yes" : "no"}.${c.outcome === "not_put_to_a_participant" ? ` ${OUTCOME[c.outcome].counts}` : ""}`,
    c.reply ? `  - Reply${c.reply_action ? ` (the participant ${REPLY[c.reply_action]})` : ""}: ${line(c.reply)}` : "",
    c.moved_to.length ? `  - The claim lives on in: ${c.moved_to.map(one).join(", ")}` : "",
    quoted,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Pushes the headings of an embedded answer below the report's own: its highest one gets the level `top`. Code blocks are left alone. */
export function lowerHeadings(markdown: string, top = 4): string {
  let fenced = false;
  let highest = 6;
  for (const text of markdown.split("\n")) {
    if (/^\s*(```|~~~)/.test(text)) fenced = !fenced;
    const marks = fenced ? null : /^#{1,6}(?=\s)/.exec(text);
    if (marks) highest = Math.min(highest, marks[0].length);
  }
  const by = top - highest;
  fenced = false;
  return markdown
    .split("\n")
    .map((text) => {
      if (/^\s*(```|~~~)/.test(text)) fenced = !fenced;
      return fenced ? text : text.replace(/^(#{1,6})(?=\s)/, (marks) => "#".repeat(Math.max(1, Math.min(6, marks.length + by))));
    })
    .join("\n");
}
