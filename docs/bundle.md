# The result bundle

A bundle is one JSON file that holds the results of one case: the input, every arm of the benchmark, and optionally what a model wrote about them afterwards. The dashboard, the Reader Report and the Research Report all read this file, so they cannot tell different stories.

`scripts/export_bundle.py` builds it from finished benchmark folders. It calls no model, needs only Python 3.12, and gives the same bytes for the same inputs. The exact format is [`dashboard/schema/bundle.schema.json`](../dashboard/schema/bundle.schema.json) (JSON Schema 2020-12). The TypeScript types in `dashboard/src/lib/bundle-types.ts` are generated from it with `python3 scripts/bundle_types.py`; a test fails when they are out of step.

## Making one

```sh
python3 scripts/export_bundle.py --title "My case" --out ~/results/bundle.json ~/tribunal-result
```

| Option | Meaning |
|---|---|
| `RUN_DIR ...` | One or more output folders of `tribunal benchmark run`. They may hold different arms, but the frozen input must be identical byte for byte |
| `--synthetic` | The case is invented and the bundle may be public. Without it the bundle is marked private |
| `--analysis FILE` | An analysis written by a model after the run |
| `--decision-study FILE` | The results of a decision study |
| `--digest FILE` | The investigation in plain language, written by a model after the run; may be repeated, once per language |
| `--reader FILE` | A reader report in Markdown; may be repeated. `--reader-lang`, `--reader-edition`, `--reader-author` and `--reader-written` after it describe that report |

A reader report can name its author itself, in front matter with `author_model`, `written_utc`, `lang` and `edition`. Options win over front matter. Defaults are `en` and `standard`; an author nobody named is `null`.

The exporter writes nothing and exits with 1 if

- a frozen file does not match its recorded hash, two folders have different input, or a benchmark is still running
- a label of the run is not in the tables below
- the result does not match the schema
- a reference leads nowhere; all of them are listed
- a model-written part states a percentage or a probability that is not in the run
- a digest does not agree with the record, or the claim of its pivot is too long: see [The digest](#the-digest)
- the bundle is private and `--out` lies inside a Git work tree
- `--synthetic` is given and the question and context never say "synthetic", or the bundle contains something shaped like an e-mail address, a home path or a credential

A private bundle is written so that only your account can read it. The last check finds patterns, not people: it cannot see a name. What may be public is decided by the list in `dashboard/public-allowlist.json`, which holds the `path` (relative to `dashboard/`), the `sha256` and a `reviewed` note for each file.

## Shape

```
schema_version   "1.1"
bundle           id, title, created_utc, synthetic, primary_arm, generator, sources[]
case             question, context, documents[], entries[]
arms[]           one per way of asking; tribunal arms have `tribunal`, the others `output_markdown`
analysis         null, or hypotheses[] and a decision
decision_study   null, or a separate experiment on decision methods
digests[]        the investigation in plain language, at most once per language
reader_reports[] Markdown
```

Every key is always there. `null` or `[]` means that there is nothing. No key may be added without a new schema. One key can be missing: `self_directed` of a challenge, when the run was made before the engine recorded it. Then it is unknown, not `false`.

Version 1.1 added `digests` and changed nothing else. The exporter writes 1.1. A bundle of version 1.0, which has no `digests`, is still valid, and the dashboard reads both.

- `bundle.id` depends on the case and the arms only. Adding an analysis does not change it.
- `bundle.created_utc` is when the last run ended, not when the exporter ran.

### Three layers

Every object that can be shown carries an `origin`. The exporter sets it; a file that claims another one is refused.

| `origin` | What it is |
|---|---|
| `experiment` | Recorded by the run: input, findings, challenges, objections, quotes |
| `post_hoc_analysis` | Written by a model after the run: hypotheses and the digests |
| `decision_recommendation` | `analysis.decision` and its verdicts, and everything in `decision_study` |

Plain lists of sentences, such as `open_questions`, belong to the layer of the object that holds them.

### Entries

The input is cut into `case.entries`, so that a quote can point at something. The question and the context are cut up too, because most quotes come from them; `source_kind` is `question`, `context` or `document`. **Count only the kinds you mean** when you report the size of the evidence.

A file with header lines of this form gives one entry per header:

```
[E0123] sent 2020-03-01 18:05 | thread garden | edited
The text, up to the next header.
```

`sent` is kept as local time without a zone. It says when something was sent, not when anything happened. Fields that are not understood, impossible dates included, are kept as `flags`. Text before the first header becomes ordinary entries.

Any other text gives one entry per paragraph, with an id made of the file name without its ending and the first line: `offer-letter:3`. Two files with the same stem keep their endings. An id in a header that occurs twice, or that could be mistaken for a finding (`F12`), is replaced in the same way; the original stays in `header_id`.

Lines count from 1.

### Arms

`id` is the arm's name in the benchmark. If two folders have the same arm, for example a failed D and a later one, the second becomes `D.2`; `base_id` keeps the original and `source` says which folder. No arm is dropped:

| `status` | Meaning |
|---|---|
| `complete` | Finished |
| `partial` | A self-critique arm that failed after a full revision, which is kept |
| `failed` | See `error`; `tribunal` is `null` |
| `not_run` | Planned, but the benchmark was interrupted first |

Tokens and costs have a `sum`, `null` if nobody reported any, and say how many attempts it covers (`reported` of `of`). `calls` counts requests, `attempts` also repetitions. Request sizes are the sizes of the stored request files, which include the reply schema and JSON quoting. Input tokens include cached ones.

`output_markdown` is the neutral copy that was made for scoring, in which model names are replaced (`output_source: "eval"`). Judge scores are not carried over.

### A tribunal run

`arms[].tribunal` holds the answer, participants, findings, statements, ledger, challenges, changes, agreements, objections, open questions, calls and a graph. What the words mean is explained in [the evidence model](evidence-model.md) and [the protocol](protocol.md). Points that are easy to get wrong:

- `answer.text` is `null` when the run reached none; then `inconclusive_reason` is set.
- A statement appears in its last wording. Earlier ones are in `changes`. A `retracted` statement is still listed.
- `floor` is the weakest thing beneath a finding. It is a warning, not a score.
- A quote is `ambiguous` when its words occur in several places. The run does not know which was meant, so `places` and `entry_ids` have all of them. When it is `clipped`, show the whole `sentence` of the place.
- After a corrected synthesis, `F3` may be another finding than the `F3` an objection was about. `target_ref` is `null` when the words objected to are gone; `target_text` still has them. `earlier_synthesis` is the version before the correction and not a result.
- `unrepeated_challenges` were lost to a formal correction. Nobody answered them.
- A challenge with `self_directed` true was raised in a review against the raiser's own reading. Do not count it as a disagreement between participants.

What became of a challenge is given in the run's word (`resolution`) and as a group (`outcome`):

| `outcome` | `resolution` | Stands |
|---|---|---|
| `answered_by_revision` | `revised` | no |
| `answered_by_revision` | `revised, not re-examined` | **yes**: nobody checked whether the new wording meets the point |
| `answered_by_withdrawal` | `retracted`, `target withdrawn` | no |
| `challenge_withdrawn` | `withdrawn` | no |
| `defended`, `qualified`, `reinstated` | the same | yes |
| `unanswered` | `unanswered` | yes: the participant never replied |
| `not_put_to_a_participant` | `open` | yes: it is aimed at a premise of the input or at the question, so nobody was asked to reply |

That a challenge stands does not mean that it is right.

### Epistemic class

Findings, statements and ledger items get an `epistemic_class` from a fixed table. It repeats the label that a model chose; it is not a judgment by the program.

| Label of a finding or statement | Class |
|---|---|
| `documented` | `direct_evidence` |
| `user_reported` | `self_report` |
| `inference` | `inference` |
| `speculation` | `hypothesis` |
| `value_judgment` | `normative` |
| `unresolved` | `unresolved` |

| Kind of a ledger item | Class |
|---|---|
| `document_statement` | `direct_evidence` |
| `reported_event` | `self_report` |
| `constraint` | `self_report` |
| `stated_belief` | `hypothesis` |
| `implied_assumption` | `hypothesis` |
| `stated_value` | `normative` |
| `open_question` | `unresolved` |

`direct_evidence` means that the quoted words are in a supplied document. It does not mean that they are true, or that the statement follows from them. A `stated_belief` is the person's own interpretation. The engine ranks it below an inference, so it is not shown as an observation.

### Graph

`graph` contains recorded links only. Nothing is read out of the wording, and **no edge means that one thing caused another**.

| `relation` | From | To |
|---|---|---|
| `cites` | finding, statement, ledger item, challenge | entry it quotes |
| `derived_from` | finding | what it names as its source, usually statements |
| `rests_on` | statement, participant's answer, next step | what it names as its basis |
| `challenges` | challenge | its target |
| `answered_by_revision`, `answered_by_withdrawal` | challenge | the statement or answer that was changed in reply |
| `objects_to` | objection | finding, answer, next step or the synthesis, if the target still reads the same |
| `in_answer` | finding | the answer |
| `agrees_with` | participant | what it agreed with outright |

Node ids are the type and the reference, as in `finding:F3`; `ref` is the reference alone. An entry has a node only if something quotes it. Open questions have no edges, because the run records none. `attributes` holds the outcome and standing of a challenge, the state of an agreement, and whether a citation is ambiguous.

## References

| Form | Refers to |
|---|---|
| `F3` | finding |
| `claude.S2`, `claude.C4` | statement, ledger item |
| `claude.X1`, `claude.r1.X1` | challenge from the first reading, from review round 1 |
| `claude.answer`, `answer` | a participant's answer, the answer |
| `audit1.O2` | objection |
| `OQ1`, `CC1`, `NS1` | first item of `open_questions`, `change_conditions`, `next_steps` |
| `framing` | the way the question is posed |
| `E0123`, `offer-letter:3` | entry |

Inside `arms[].tribunal` a reference belongs to that run. In an analysis, a decision study, a digest or a reader report, `F3` means the run in `bundle.primary_arm`: D if it has a result, otherwise C. Put the arm in front for another one: `C:F3`. Reader reports write `[[F3]]`. They and the digest may also name a hypothesis, `H1`.

**That a reference resolves proves only that its target exists**, not that the target supports the claim. So every `supporting` and `counter` link of a hypothesis has a `review` with a `status`: `unreviewed` (the default), `confirmed`, `disputed` or `rejected`. Leave rejected links out of counts.

## Written by models

The input files for `--analysis`, `--decision-study` and `--digest` have the shape of `Analysis`, `DecisionStudy` and `Digest` in the schema. These may be left out, and are filled in: every `origin`, every `review` or part of one, `verdicts_by_source`, `all` or `none` of a rule, `decision`, and in a study `options`, `assessment`, `verdict`, `transcript_ref`, `decision_relevant` and the `id` of a preference, and in a digest `pivot` and its `missing`, `who_could_answer`, `recommendation` and `status_word`. Everything else must be there.

- **Hypotheses** are candidate explanations, not findings.
- **A decision** has options, switchable assumptions and preferences, rules, and a `verdict`: the option to choose under named conditions, why, what would reverse it, and what to do next. A rule fires when everything in `all` is on and nothing in `none` is.
- **`verdicts_by_source`** holds the verdicts of several methods, if there are several. A source called `S1` to `S9` must be an arm of the study.
- **A decision study** compares ways of deciding from the same frozen findings: `standalone` (S1), `self_critique` (S2) and `chamber` (S3). It is separate from the benchmark. Its measurements are per arm; the scores of an assessment are per criterion and are never added up. A verdict may name options of the study or, where `options` is `null`, of `analysis.decision`.

There is no field for a probability or a weight, because nothing measured one. The exporter also searches the prose for percentages and probabilities and refuses those that do not occur in the run. That search knows common English and Vietnamese wordings only; a number in words gets past it.

### The digest

A digest retells the investigation for someone who has not seen the data. It is written from the bundle alone and adds nothing to it. `digests` holds one per language, in the order given to the exporter; a reader whose language is missing is shown the first. Without any, a reader can still be shown the run's own answer, findings and changes.

| Field | Content |
|---|---|
| `provenance`, `lang`, `title`, `question` | Who wrote it, and the question in one sentence |
| `conclusion` | `headline`, `body` |
| `support` | `statement`: how well the conclusion is supported, in words |
| `pivot` | `null`, or the statement the case turns on: `claim`, `claim_kind` (`prediction`, `assumption`, `report`, `interpretation`, `question`), `sources[]` (one to four passages about it, for or against) of `label`, `quote_ref`, `quote`; `missing`: `null`, or `label` and `note` |
| `uncertain[]` | `text`, `who_could_answer` (`null` unless the record says who or what could settle it) |
| `why_it_matters` | `text` |
| `key_findings[]` | `title`, `text`, `finding_refs`, `status_word` |
| `revealed[]` | `title`, `text` |
| `changed[]` | `title`, `change_ref`, `plain_before`, `plain_after`, `why` |
| `disagreements[]` | `topic`, `sides[]` of `who`, `position`, `refs`; `resolved` (`yes`, `no`, `partly`), `how` |
| `recommendation` | `null`, or `chosen_option`, `headline`, `why[]`, `conditions[]`, `next_steps[]` |
| `method` | `text`, `limits[]` |

Every item from `conclusion` down also has an `origin`, `refs` (`key_findings` have `finding_refs` instead) and a `review` with a `status`: `unreviewed` (the default), `confirmed` or `disputed`. Only `method` may have empty `refs`. `title` and `question` have no review of their own.

The exporter checks what can be checked without understanding the text:

- No two digests have the same `lang`. Capital letters make no difference; `en` and `en-GB` do.
- The `claim` of the pivot has at most 120 characters. The Reader sets it inside a figure, so it has to be one short sentence. The schema does not know this limit: a bundle from before the rule still loads, and its claim is shortened in the figure only.
- `conclusion.body`, `support.statement` and `why_it_matters.text` may have any length. The first screen has room for about 220, 270 and 200 characters, with a first sentence of at most 110 for the last two, which it sets large. The exporter names what is longer and exports it all the same; the Reader then shows the first whole sentences and "More".
- Every `quote` of the pivot stands character for character in the text of the entry that `quote_ref` names. That shows the words are there, not that they support the claim, and there is no field for which side a passage is on. `missing` names support that the record does not contain, such as the other person's own words; the exporter cannot check that it is missing.
- `finding_refs` name findings, and `change_ref` names something in `changes`, such as `claude.S3`. If that was changed in several rounds, all of them are meant.
- `status_word` is the recorded status of the findings; of several, the weakest in the order of `Floor`. Left out, it is filled in. It does not say whether a finding is contested; the finding does.
- `recommendation` exists only if the bundle has a decision, and `chosen_option` is the option its verdict chose. Its `origin` is that of the retelling. What it retells is a recommendation and must be shown as one.
- A number in digits occurs in the bundle: in a text, as a measurement of an arm (also rounded), or as a plain count such as the number of findings. This does not show that it is the right number for the sentence. Numbers in words, and small numbers that occur everywhere, get past it.

Whether the plain words mean what the record means is a judgment. That is what `review` is for. One rule for the author: a headline that rests on what somebody reports has to say whose report it is. "By her own account, he has not said so" is on record; "he has never said so" is not.
