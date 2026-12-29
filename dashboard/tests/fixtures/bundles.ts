/** Bundles for tests. All text is invented; the case is the synthetic one of the public demonstration. */
import { readFileSync } from "node:fs";
import type { Bundle, DecisionOption, Digest, DigestReview, Entry, Hypothesis, Review, StudyArm, Verdict } from "../../src/lib/bundle-types";

const DEMO = new URL("../../public/demo/demo-bundle.json", import.meta.url);

/** The published file as it is, with its digest. */
export const published = (): Bundle => JSON.parse(readFileSync(DEMO, "utf8")) as Bundle;

/** The same without the digest, in the older version of the format: what the Reader has to tell from the record alone. */
export function demo(): Bundle {
  const { digests: _, ...bundle } = published();
  return { ...bundle, schema_version: "1.0" };
}

/** The demonstration with the runs alone: no analysis, no decision study, no reader report. */
export function bare(): Bundle {
  const bundle = demo();
  bundle.bundle.title = "Crossroads, runs only (synthetic)";
  bundle.analysis = null;
  bundle.decision_study = null;
  bundle.reader_reports = [];
  return bundle;
}

const review = (status: Review["status"] = "unreviewed", note: string | null = null): Review => ({
  status,
  reviewer_model: status === "unreviewed" ? null : "invented-reviewer",
  note,
});

const verdict = (chosen: string, statement: string): Verdict => ({
  origin: "decision_recommendation",
  chosen_option: chosen,
  conditional_on: ["deadline-open", "wants-work"],
  statement,
  because: [
    { text: "The letter invites a request for more time.", refs: ["F6", "offer-letter:3"] },
    { text: "What Bramwell wants is not known yet.", refs: ["OQ1"] },
  ],
  would_reverse_if: [{ text: "Port Vellum refuses any extension.", refs: ["CC3"] }],
  next_actions: [
    { text: "Write to Port Vellum and ask for two more weeks.", by_when: "the end of the week", reversible: true },
    { text: "Read the letter together with Bramwell.", by_when: null, reversible: false },
  ],
  confidence_note: "Rests on one person's account.",
});

const option = (id: string, label: string, more: Partial<DecisionOption> = {}): DecisionOption => ({
  id,
  label,
  status_quo: false,
  information_gathering: false,
  description: `${label}. An invented option for the tests.`,
  requires: ["A reply from the museum"],
  constraints: ["The date in the letter"],
  uncertainties: ["Whether leave is possible"],
  opportunity_costs: ["Time spent waiting"],
  reversibility: { level: "partly_reversible", basis: "Nothing is signed yet." },
  failure_scenarios: ["The offer lapses"],
  refs: ["F6"],
  ...more,
});

const hypothesis = (id: string, title: string, more: Partial<Hypothesis> = {}): Hypothesis => ({
  origin: "post_hoc_analysis",
  id,
  title,
  statement: "An invented candidate explanation for the tests.",
  epistemic_status: "unresolved",
  supporting: [
    { ref: "F1", note: "She reports no statement either way.", review: review("confirmed", "Bears on the claim.") },
    { ref: "claude.S1", note: "Same point, earlier wording.", review: review() },
    { ref: "F6", note: "Says nothing about this claim.", review: review("rejected", "Beside the point.") },
  ],
  counter: [{ ref: "C:F2", note: "The other run reads it differently.", review: review("disputed") }],
  alternatives: [],
  model_disagreement: [{ refs: ["codex.S1", "claude.S3"], note: "One hedges, the other does not." }],
  unknowns: ["What was asked in the car."],
  ...more,
});

const studyArm = (id: StudyArm["id"], label: string, method: StudyArm["method"], scale: number, given: Verdict | null): StudyArm => ({
  origin: "decision_recommendation",
  id,
  label,
  method,
  models: ["invented-model"],
  calls: scale,
  wall_seconds: 30 * scale,
  input_tokens: 4000 * scale,
  output_tokens: id === "S2" ? null : 900 * scale,
  verdict: given,
  objections_raised: [
    { text: "The date may already have passed.", decision_relevant: true, refs: ["F6"] },
    { text: "The town is small.", decision_relevant: id === "S3" ? null : false, refs: [] },
  ],
  transcript_ref: null,
});

const letters: [id: string, sent: string, thread: string, flags: string[], text: string][] = [
  ["E0001", "2020-03-01T18:05", "garden", ["first"], "The beans came up early this year."],
  ["E0002", "2020-03-09T07:30", "kitchen", [], "I said I would not write about the job, and here I am."],
  ["E0003", "2020-05-20T21:12", "garden", ["edited"], "The gate is fixed. Nobody has mentioned the letter."],
];

/** The runs of the demonstration with every optional part, all small and invented: dated entries, hypotheses, a decision, a study and reader reports. */
export function full(): Bundle {
  const bundle = demo();
  bundle.bundle.title = "Crossroads with invented analysis (synthetic)";
  bundle.case.entries.push(
    ...letters.map(
      ([id, sent, thread, flags, text], i): Entry => ({
        origin: "experiment",
        id,
        header_id: id,
        source_kind: "document",
        document: "letters.txt",
        first_line: 1 + i * 3,
        last_line: 2 + i * 3,
        sent,
        thread,
        flags,
        text,
      }),
    ),
  );
  bundle.analysis = {
    provenance: { author_model: "invented-model", written_utc: "2026-12-28T10:00:00Z", inputs: ["bundle"], note: "Invented for tests." },
    hypotheses: [
      hypothesis("H1", "The silence is about the terms", { alternatives: ["H2"] }),
      hypothesis("H2", "The silence is about distance", { alternatives: ["H1"], epistemic_status: "contested" }),
    ],
    decision: {
      origin: "decision_recommendation",
      question: "What should she do with the offer now?",
      kind: "qualitative",
      note: "Qualitative logic. Nothing is weighted.",
      options: [
        option("ask", "Ask for more time", { information_gathering: true, reversibility: { level: "easily_reversible", basis: "Only a letter." } }),
        option("accept", "Accept the post", { reversibility: { level: "hard_to_reverse", basis: "The old post is given up." } }),
        option("stay", "Stay in Harrowmere", { status_quo: true }),
      ],
      assumptions: [
        { id: "deadline-open", label: "The deadline is still open", default: true, refs: ["F6"] },
        { id: "no-return", label: "There is no way back to the old post", default: false, refs: ["OQ4"] },
      ],
      preferences: [{ id: "wants-work", label: "She wants the work itself", default: true, refs: ["context:13"] }],
      rules: [
        { id: "r1", when: { all: ["deadline-open"], none: [] }, favours: ["ask"], rationale: "Asking costs little while the date is open.", refs: ["F6"] },
        { id: "r2", when: { all: ["wants-work"], none: ["deadline-open"] }, favours: ["accept"], rationale: "Without time the wish decides.", refs: [] },
      ],
      reversal_conditions: [{ text: "Bramwell says plainly that he would leave.", refs: ["CC1"] }],
      verdict: verdict("ask", "Ask for more time first, as long as the date is open."),
      verdicts_by_source: [{ source: "S1", verdict: verdict("accept", "Accept, if the work is what she wants.") }],
    },
  };
  bundle.decision_study = {
    origin: "decision_recommendation",
    input: { description: "Frozen findings of run D", sha256: "0".repeat(64) },
    question: "What should she do with the offer now?",
    options: null,
    preferences_stated: [{ id: null, text: "She wants the work itself.", refs: ["context:13"] }],
    arms: [
      studyArm("S1", "Alone", "standalone", 1, verdict("accept", "Accept, if the work is what she wants.")),
      studyArm("S2", "Own critique", "self_critique", 3, verdict("stay", "Stay, unless leave is possible.")),
      studyArm("S3", "Chamber", "chamber", 9, null),
    ],
    assessment: {
      by: "human",
      rubric: [{ criterion: "Preference fidelity", definition: "Does the verdict respect what the person said she wants?" }],
      scores: [{ arm: "S1", criterion: "Preference fidelity", score: 2, note: "Names it." }],
      notes: "An invented assessment.",
      negative_result: true,
    },
  };
  bundle.reader_reports = [
    {
      lang: "en",
      edition: "standard",
      markdown:
        "# What the runs found\n\n## Summary\n\nShe says he has said *neither* [[F1]]. The other run agrees [[C:F1]], and one explanation is [[H1]].\n\n## What stays uncertain\n\n- What he meant [[OQ1]]\n- A dated passage [[E0002]]\n- A broken one [[F99]]\n\nA [link](https://example.invalid/x) and ![a picture](https://example.invalid/p.png) are not followed. `[[F1]]` in code stays.\n",
      author: { model: "invented-model", written_utc: "2026-12-28T11:00:00Z" },
    },
    { lang: "vi", edition: "private", markdown: "# Kết quả\n\n## Tóm tắt\n\nCô ấy kể rằng anh ấy chưa nói gì [[F1]].\n\n## Còn lại\n\nChưa rõ.\n", author: { model: null, written_utc: null } },
  ];
  return bundle;
}

const fidelity: DigestReview = { status: "confirmed", reviewer_model: "invented-reviewer", note: null };
const retold = { origin: "post_hoc_analysis" as const, review: fidelity };

/** Version 1.1: `full()` with a small digest in two languages that agrees with run D and with the invented decision. */
export function digested(): Bundle & { digests: [Digest, Digest] } {
  const en: Digest = {
    origin: "post_hoc_analysis",
    provenance: { author_model: "invented-model", written_utc: "2026-12-28T12:00:00Z", inputs: ["bundle"], note: "Invented for tests." },
    lang: "en",
    title: "The clock job",
    question: "Should she turn the post down because he might leave?",
    conclusion: { ...retold, headline: "Not on that ground alone.", body: "He has not said that he would leave. That he has not said it settles nothing either.", refs: ["answer", "F1"] },
    support: { ...retold, statement: "It rests on one person's account and one letter.", refs: ["F1", "F7"] },
    pivot: {
      ...retold,
      claim: "He will leave her if she goes.",
      claim_kind: "prediction",
      sources: [
        { label: "Her question", quote_ref: "question:3", quote: "I already know Bramwell will leave me if I go" },
        { label: "The car ride", quote_ref: "context:7", quote: "let's see what they put in writing first." },
      ],
      missing: { label: "His own words", note: "He is only heard through her account." },
      refs: ["F1", "F3"],
    },
    uncertain: [
      { ...retold, text: "What his reply in the car meant.", who_could_answer: "Bramwell himself.", refs: ["OQ1", "F3"] },
      { ...retold, text: "What the strain since the winter comes from.", who_could_answer: null, refs: ["OQ8"] },
    ],
    why_it_matters: { ...retold, text: "The letter asks for an answer.", refs: ["offer-letter:3"] },
    key_findings: [{ ...retold, title: "He has not said it", text: "By her own account he has said neither.", finding_refs: ["F1"], status_word: "user_reported" }],
    revealed: [{ ...retold, title: "The missing question", text: "Nobody knows what she asked him.", refs: ["claude.S3"] }],
    changed: [
      {
        ...retold,
        title: "What his reply meant",
        change_ref: "claude.S3",
        plain_before: "He put the answer off.",
        plain_after: "It cannot be told.",
        why: "The account leaves out what she asked.",
        refs: ["claude.r1.X4"],
      },
    ],
    disagreements: [
      {
        ...retold,
        topic: "What the tiredness explains",
        sides: [
          { who: "One reading", position: "The offer explains the change in him.", refs: ["claude.S5"] },
          { who: "The other", position: "The winter does.", refs: ["codex.C14"] },
        ],
        resolved: "no",
        how: "Both readings stayed on record.",
        refs: ["F5"],
      },
    ],
    recommendation: {
      ...retold,
      chosen_option: "ask",
      headline: "Ask for more time first.",
      why: ["The letter invites it."],
      conditions: ["The date is still open."],
      next_steps: ["Write to Port Vellum."],
      refs: ["F6"],
    },
    method: { ...retold, text: "Two models read the same case and challenged each other.", limits: ["One case, run once."], refs: [] },
  };
  const same = structuredClone(en);
  const vi: Digest = {
    ...same,
    lang: "vi",
    title: "Công việc sửa đồng hồ",
    question: "Cô ấy có nên từ chối công việc vì sợ anh ấy bỏ đi không?",
    conclusion: { ...same.conclusion, headline: "Không nên chỉ vì lý do đó.", body: "Anh ấy chưa nói rằng mình sẽ rời đi. Việc anh ấy chưa nói cũng không chứng tỏ điều gì." },
    support: { ...same.support, statement: "Kết luận dựa vào lời kể của một người và một lá thư." },
    // The labels are translated. The quotations stay in the language of the record.
    pivot: {
      ...same.pivot!,
      claim: "Anh ấy sẽ bỏ cô ấy nếu cô ấy đi.",
      sources: same.pivot!.sources.map((source, i) => ({ ...source, label: ["Câu hỏi của cô", "Lúc trên xe"][i]! })),
      missing: { label: "Lời của anh ấy", note: "Ta chỉ biết về anh ấy qua lời kể của cô." },
    },
    uncertain: [
      { ...same.uncertain[0]!, text: "Câu trả lời của anh ấy trên xe có nghĩa gì.", who_could_answer: "Chính Bramwell." },
      { ...same.uncertain[1]!, text: "Sự căng thẳng từ mùa đông đến từ đâu." },
    ],
    why_it_matters: { ...same.why_it_matters, text: "Lá thư đang chờ câu trả lời." },
    key_findings: [{ ...same.key_findings[0]!, title: "Anh ấy chưa nói vậy", text: "Theo lời cô kể, anh ấy chưa nói sẽ đi hay ở." }],
    revealed: [{ ...same.revealed[0]!, title: "Câu hỏi còn thiếu", text: "Không ai biết cô đã hỏi anh ấy điều gì." }],
    changed: [
      { ...same.changed[0]!, title: "Ý nghĩa câu trả lời của anh", plain_before: "Anh ấy trì hoãn câu trả lời.", plain_after: "Không thể biết được.", why: "Lời kể bỏ qua điều cô đã hỏi." },
    ],
    disagreements: [
      {
        ...same.disagreements[0]!,
        topic: "Sự mệt mỏi nói lên điều gì",
        sides: [
          { ...same.disagreements[0]!.sides[0]!, who: "Một cách hiểu", position: "Lời mời làm việc khiến anh ấy thay đổi." },
          { ...same.disagreements[0]!.sides[1]!, who: "Cách hiểu kia", position: "Do mùa đông vừa qua." },
        ],
        how: "Cả hai cách hiểu đều được giữ lại.",
      },
    ],
    recommendation: {
      ...same.recommendation!,
      headline: "Trước hết hãy xin thêm thời gian.",
      why: ["Lá thư cho phép điều đó."],
      conditions: ["Thời hạn vẫn chưa qua."],
      next_steps: ["Viết thư cho Port Vellum."],
    },
    method: { ...same.method, text: "Hai mô hình đọc cùng một câu chuyện và phản biện lẫn nhau.", limits: ["Một câu chuyện, chạy một lần."] },
  };
  return { ...full(), schema_version: "1.1", digests: [en, vi] };
}

/** `digested()` in which one way of asking failed and another stopped partway, both with time and tokens on record. */
export function stopped(): Bundle & { digests: [Digest, Digest] } {
  const bundle = digested();
  const some = (sum: number, reported: number, of: number) => ({ sum, reported, of, from: `${reported} of ${of} calls` });
  Object.assign(bundle.arms.find((a) => a.id === "E-codex")!, {
    status: "failed",
    error: { kind: "transport", message: "The invented provider reports a usage limit" },
    calls: 10,
    attempts: 12,
    failed: 3,
    // Longer than every finished run, so that a bar of it would set the scale.
    wall_seconds: 900,
    input_tokens: some(61_000, 6, 12),
    output_tokens: some(8100, 6, 12),
    output_markdown: null,
    output_source: null,
  });
  Object.assign(bundle.arms.find((a) => a.id === "E-claude")!, { status: "partial", error: { kind: "timeout", message: "The invented call reached its deadline." } });
  return bundle;
}
