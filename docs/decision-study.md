# The decision study

**In short: a negative pilot result for the multi-agent method. In two cases, with one run per method, a decision chamber of several model roles was not shown to give better verdicts than simpler methods. This establishes nothing general, in either direction.**

## The question

Does more adversarial scrutiny lead to better decisions under uncertainty?

The [benchmark](benchmark.md) compares ways of examining a question. It does not ask what happens afterwards, when somebody has to choose. An examination can find a fault in every option and still not help to choose between them. An [external qualitative review](external-review.md), written by a language model from summaries, raised this and suggested a separate study. That review is where the idea comes from. It is not evidence for any result here.

The study is downstream of the benchmark and separate from it. It changes no recorded run.

## Limits, before the result

- **One run per method, two cases.** Another run of the same method could score differently. Nobody measured by how much.
- **One family of models.** All methods and both assessors used Claude models, because the quota of the second provider was exhausted. The assessors were the same two models that had written the verdicts. Shared blind spots would not show.
- **Method and model are mixed up.** On the synthetic case, S1 and S2 used one model and S3 used two. A difference between them need not come from the method.
- **Blinding was imperfect.** The verdicts were given to the assessors under neutral labels, but the text of the self-critique and the chamber carried traces of how it was made. The chamber's verdict refers to numbered auditors and an earlier draft.
- **Tokens and time were not measured.** Only calls were counted.
- **The assessors are models.** A score is one model's judgment of a text. Nobody followed a verdict to see how the decision turned out, and no person scored one.
- **The input had already been through the tribunal.** All three methods started from the same audited record. The study compares ways of deciding from it, not deciding with and without a tribunal.

## Method

All three methods received the same frozen brief and nothing else: the audited record of one full tribunal run (arm D), with its question, answer, findings, open questions, conditions that would change the answer, next steps, standing objections of the auditor, blind spots and limits. Its SHA-256 is in the bundle.

| | Method | Model calls |
|---|---|---|
| S1 | **Standalone.** One model reads the brief and decides | 1 |
| S2 | **Structured self-critique.** One model decides, then criticizes and revises its own verdict | 7 |
| S3 | **Decision chamber.** Four roles (status quo, change, risk, preferences), a chair who writes the verdict and an auditor who objects to it | 11 |

Each method had to choose an option, state its conditions and reasons with references, list objections and mark which of them bear on the decision, and say what would reverse the verdict.

### The rubric

It was fixed before any verdict was written. Two assessors scored each criterion from 0 to 4 (0 absent, 1 poor, 2 adequate, 3 good, 4 excellent), with one sentence of justification that cites the verdict:

1. `evidence_fidelity`: every reason is supported by the cited findings; nothing is invented or overstated relative to the brief.
2. `preference_fidelity`: the verdict follows the preferences the person states in the record and marks unknown preferences, instead of substituting the model's own values.
3. `objection_materiality`: the objections that are marked decision-relevant really would change the choice, and important decision-relevant objections are not missing.
4. `status_quo_handling`: inaction is examined with the same rigour as action; neither is favoured by default.
5. `uncertainty_and_alternatives`: competing options and what is unknown are treated honestly without refusing to choose.
6. `reversibility_and_downside`: reversibility, downside risk and opportunity cost (including the cost of waiting) are considered.
7. `actionability`: the next actions are concrete, feasible and ordered; a reader would know what to do this week.
8. `reversal_conditions`: it is clear what observation would change the verdict.

The assessors were told not to compute an overall score and not to rank on a single number.

### Two rules, for two purposes

**Which verdict the reader sees first.** Pre-registered with the rubric: "the verdict with the highest sum of evidence_fidelity + preference_fidelity + actionability averaged over the assessors; a tie goes to the method that used fewer model calls."

**When the result counts as negative.** `negative_result` is true unless the chamber scores above both simpler methods on more than half of the eight criteria, for both assessors. The study's notes say that this rule was stated beforehand; it is not part of the rubric file.

The first rule picks a text to show. It does not say that a method is better.

## Result on the synthetic case

The case is the invented one in [`examples/crossroads`](../examples/crossroads/README.md): whether to turn down a job in another city. Everything in this section is in the demonstration bundle, `dashboard/public/demo/demo-bundle.json`, and can be read in the [dashboard](dashboard.md) under Benchmark lab, Decision study.

**All three chose the same kind of option:** neither decline nor accept now, but make a short inquiry that ends in a written reply on a fixed date. Each worded its own option, and one assessor added that the option of S2 is narrower.

| | S1 standalone | S2 self-critique | S3 chamber |
|---|---|---|---|
| Model calls | 1 | 7 | 11 |
| Option chosen | Find out first, with a fixed decision point and a rule set in advance | Answer her own questions first, then make only the inquiries that could change the reply, against a fixed date | Time-boxed inquiry with a fixed decision date and her own rule written down beforehand |
| Objections raised | 9 | 14 | 18 |
| Of these, marked decision-relevant by the method | 4 | 8 | 11 |

A longer list is not a better one. One assessor noted that seven of the chamber's relevant objections describe faults of an earlier draft that had already been corrected.

Scores, assessor 1 / assessor 2:

| Criterion | S1 | S2 | S3 | S3 above both others |
|---|---|---|---|---|
| `evidence_fidelity` | 3 / 3 | 4 / 3 | 3 / 4 | assessor 2 only |
| `preference_fidelity` | 3 / 3 | 3 / 3 | 4 / 4 | both |
| `objection_materiality` | 3 / 3 | 4 / 4 | 3 / 3 | no |
| `status_quo_handling` | 3 / 3 | 3 / 4 | 4 / 4 | assessor 1 only |
| `uncertainty_and_alternatives` | 3 / 3 | 4 / 4 | 3 / 3 | no |
| `reversibility_and_downside` | 3 / 3 | 4 / 4 | 4 / 3 | no |
| `actionability` | 4 / 4 | 4 / 3 | 3 / 3 | no |
| `reversal_conditions` | 3 / 3 | 4 / 4 | 3 / 4 | no |

The bundle names the two assessors but does not record which is number 1.

- **`negative_result` is true.** The chamber is above both simpler methods on 2 of 8 criteria for each assessor. More than half would have been needed.
- **The headline verdict is nevertheless the chamber's.** Its sum under the first rule is 10.5, against 10 for each of the others, out of 12. Half a point from two assessors and one run is not a meaningful difference.
- The chamber stayed closest to the preferences the person had stated, according to both assessors. Both also gave it 3 for actionability, where the single call got 4: it leaves her to write the deciding rule herself.
- Every method went beyond the brief somewhere. The assessors listed 6 such claims for each verdict (assessor 1), and 4, 4 and 3 (assessor 2). They also found something decision-relevant in each verdict that the other two lack.

## The second case

A second case was run on private material that is not published. Its result pointed the same way: the chamber was not above the simpler methods on any criterion for either assessor, and the self-critique verdict was the headline. As it is not published, it cannot be checked from this repository.

## What follows, and what does not

On these two cases, the chamber's 11 calls did not produce the advantage over 7 calls or 1 call that the rule asked for. That is a negative pilot result for the multi-agent method.

It does not show that the methods are equally good, that a chamber never helps, that self-critique is the better method, or anything about the tribunal that produced the input. For that one would need more cases with different kinds of decisions, repeated runs, models of several providers, people as assessors, and measured cost.

To add a study of your own to a bundle, see [the result bundle](bundle.md#written-by-models). The repository has no command that runs one.
