# The protocol

What happens in a run, what each role sees, which rules the program enforces, and what is left on disk. The code is authoritative: `contracts.py` holds the shapes, `validation.py` the rules, `protocol.py` the stages.

Terms used throughout:

- **Participant**: a model that gives a first reading, reviews and answers challenges.
- **Clerk**: the model that lists what the input contains.
- **Ledger**: the clerk's list. Each item has an ID such as `C4` and a kind such as `reported_event`.
- **Statement**, **challenge**, **finding**: `S2`, `X1` and `F3`; claims of a participant, objections, and claims of the synthesis.
- **Synthesizer**: the model that consolidates the record.

## Stages

| Stage | Who | What is produced |
|---|---|---|
| Freeze | program | Input stored byte for byte; calculations evaluated |
| Ledger | clerk, 1 call | The ledger. Skipped when the case brings its own, as packets do |
| Assess | every participant | A blind first reading: statements, challenges to the user's premises, other readings, an answer or a reason for none |
| Seal | program | First readings stored and hashed. At least two are required |
| Review | every participant | Challenges to anything on the record |
| Rebut | every participant that was challenged | A reply to each serious challenge, revisions, retractions, the answer as it now stands |
| Synthesize | synthesizer, 1 call | Findings, an answer or a reason for none, disagreements, open questions, next steps |
| Close | program | Trace, result, report, hash manifest |

Review and rebuttal repeat for each round: 0 to 3, one by default. With `p` participants and `r` rounds a run makes at most `2 + p + 2pr` calls, before retries. That is 8 for two participants and one round.

Participants in one stage run in parallel. Calls are numbered in participant order, not order of arrival, so a run replays.

## What each role sees

A request is a system prompt, one JSON message and the schema of the reply. It carries no history and no file paths.

| Role | Receives |
|---|---|
| Clerk | The question, context and documents |
| First reading | The same, plus the ledger and calculation results. The request is byte for byte the same for everybody and names no participant |
| Review | The same, plus every first reading in its current state and earlier challenges with their outcome |
| Rebuttal | The same, plus who you are and the challenges aimed at you |
| Synthesis | The same as review, plus lists the program computed: which references are retracted, disputed, or able to support an inference |

No request that shows one reading to somebody else is built before all first readings are sealed. This isolates requests within the application. It does not make the models statistically independent.

## Rules

A reply that breaks a rule is rejected. The same participant is shown the rule it broke and asked again, twice at most by default. Every attempt is kept.

**No rule checks whether a statement follows from its quote, or whether it is true.** A statement that contradicts its source by quoting past a "not" passes all of them.

### Shape

The reply must be one JSON object, optionally inside a single Markdown code fence. Every key is required, unknown and duplicate keys are rejected, and either an answer or a reason for having none is given, never both. A reply is also rejected if it contains an email address that is not in the input. The raw rejected reply stays in `calls/`.

### V1: quotes

Every quote, including those on challenges, must occur in the question, the context or a document. To find it, the program ignores case, runs of whitespace and typographic variants of quotes and dashes. A quote needs at least three words and six letters or digits, in one passage. A complete sentence or line of the source may be quoted at any length, even a single word. A quote may not start or end inside a word or number. Scripts written without spaces are counted by character.

The label has to match the source:

- `documented` needs a quote from a document.
- `user_reported` needs a quote from the question or context, and may not quote anything found only in a document.
- In the ledger, `document_statement` may only quote documents. Every other kind may only quote the user's own text, except `implied_assumption`.

**What the reader sees is the source, not the model's copy.** The report and `result.json` give each quote in the source's own words. What the model typed appears only where it differs, marked as altered. In practice that means capitals, or a variant form of a character such as a ligature: a quote with other accents or other punctuation inside it is not found and gets the reply rejected. So a source that says "5 mW" cannot be shown as saying "5 MW".

- If the quote leaves out part of its sentence, the whole sentence comes first. A dropped question mark counts as leaving something out.
- If the words occur in several places, each place is shown with its own sentence, up to a limit; beyond that the report gives the number of further places.
- Clipped and altered quotes are counted. A quote offered as the user's words is judged only by the user's text, and one offered as a document's only by the documents. The same words standing whole in the other kind of source do not repair it.

Clipped and altered quotes are shown and counted. Neither gets a reply rejected.

### V2: numbers

A number is never a reason to reject a reply. The program computes which numbers written in digits do not occur in the input, calculations and packet quantities included, and the report prints them next to the text:

- directly under the answer, or under the reason for having none
- under each finding and each ledger item; for `documented` and `user_reported` findings, and for quoted ledger items, also numbers that are in the input but not in the item's own quotes
- with dissents, disagreements, open questions, change conditions and next steps

A unit is part of the number, and symbols keep their case: "5 MW" is not in an input that says "5 mW". A number without a unit matches one with any unit, except that `5%` and `5 million` are never the number 5. `5m` is taken as it stands and never read as five million. Currency codes are recognized, so `INR987` is the number 987.

One or two digits attached to letters are taken as part of a name and skipped, as in x86, GPT-4 or HTTP/2. Longer ones (RTX4090, ISO9001), lowercase `gpt-4`, versions such as "Python 3.12", `24/7` and `50/50` are listed when the input does not contain them. Numbers written as words are not detected. Challenges and replies are not scanned.

### V3: references

Every reference must resolve to something already on the record. In a first reading and in a rebuttal, statements and answers may cite only ledger items, calculations, the framing of the question and the author's own statements. That keeps participants from holding each other's claims up. In a first reading, challenges may target only ledger items and the framing.

### V4: inferences

An `inference` must lead, through everything it cites, to something other than the models' own speculation: a ledger item of any kind, the framing of the question, a calculation, a quote, or a `documented` or `user_reported` statement. Otherwise it has to be called speculation. Circular citations are rejected.

Reasoning about a belief is an inference: "nothing reported supports the certainty that he will leave" cites that belief. The rule therefore does not stop an inference from resting on a belief or an assumption. The computed floor next to the label says that it does, for example "what the clerk classed as your belief".

### V5: calculation results

A result that a first reading reports as relied on must match the computed value and unit exactly.

### V6: rebuttals

- Every `significant` or `critical` challenge aimed at a participant in the round needs a reply: `defend`, `qualify`, `revise` or `retract`.
- A reply that says revise or retract must come with that change. Changes of case, spacing, punctuation or order do not count.
- A revision may not move a statement from hedged to asserted (see [below](#when-a-challenge-is-settled)).
- A participant may revise any of its own statements, challenged or not.
- The answer may not rest on anything retracted.

### V7: synthesis

- Every finding cites something on the record. Nothing beneath it, at any depth, may be retracted.
- An `inference` is held to V4. A bare answer or challenge does not support one unless something beneath it, or a quote in the challenge, does.
- A finding must be marked contested, with the dissent stated, when a serious challenge stands against a statement or answer it cites. The same holds for what lies directly under an answer or finding it cites. Disputes deeper down, and those against ledger items, are counted in the report but do not force the mark.
- The answer and next steps cite existing findings. Disagreements name actual participants, each once.

## When a challenge is settled

Statuses fall into two tiers. **Asserted** are `documented`, `user_reported` and `inference`. **Hedged** are `speculation`, `value_judgment` and `unresolved`. `note` is the lowest severity of a challenge; the other two, `significant` and `critical`, are called serious.

| What happened | Outcome of a serious challenge |
|---|---|
| Target retracted, or an answer withdrawn altogether | settled |
| Statement moved from asserted to hedged | settled |
| Statement or answer reworded in any other way | **stands**, as "revised, not re-examined" |
| Defended, qualified or never answered | **stands** |
| The claim was retracted, but the same words stand in another statement or in the participant's answer | **stands** again, as "reinstated" |
| The claim was hedged, but the same words are still asserted in another statement or given as the answer | **stands** again, as "reinstated" |
| A withdrawn answer returns, as the answer or as a statement | **stands** again, as "reinstated" |
| Aimed at a ledger item or the framing | **stands**; no participant can answer for the user |
| Raiser retracts the challenge after it was itself challenged | withdrawn |

A `note` is also settled by any real revision.

**Gap:** a claim that lives on elsewhere is recognized only by its words, ignoring case and punctuation. A paraphrase is not recognized, and its challenge stays settled.

## What is computed, not asked

After the synthesis the program derives:

- **The trace** of each finding: every ledger item, calculation, statement and challenge underneath it.
- **The floor** of each finding and of the answer: the weakest thing in that trace. See [the order](evidence-model.md#trace-and-floor).
- **The standing challenges**, listed whether or not the synthesizer mentioned them. The serious ones are counted under the answer, both beneath it and in the whole record.
- **Warnings**: numbers that do not occur in the input (V2), clipped quotes and altered quotes (V1). Under the answer they cover everything it rests on, not only its own text. Under a finding they are given for the finding and for what lies beneath it.
- **Model names** that differ from the requested ones, printed at the top of the report. Whether they are aliases is not decided.
- **Where each participant ended**, printed under the answer.
- **What each participant changed**, by comparing before and after.

The report prints a finding's label and its floor together. The program does not lower the label to match.

## When something fails

- A call that times out or fails in transit is retried once if the failure looks temporary.
- Login problems, refusals, model mismatches and usage limits reported by a CLI are not retried.
- A participant without a valid first reading is dropped and named at the top of the report. With fewer than two left, the run fails.
- A lost review is recorded. A lost rebuttal leaves its challenges unanswered, so they stand.
- A failed ledger or synthesis fails the run.
- A provider that ignores its deadline is abandoned after about two seconds, and a late reply is rejected. This bounds how long you wait. The abandoned worker may go on running.
- A call may take 600 seconds and a run 3,600. The command line and MCP tools do not change these; the Python `Settings` can.
- If a request outgrows the size limit, the run fails. The message says which stage was not sent and which providers earlier stages had gone to.
- A failed or cancelled run keeps its files and has no report. Runs are never resumed.
- No other provider or model is used in place of one that failed.

A run with any such loss that still completes is marked **degraded**.

## Files of a run

```
run-<32 hex digits>/
  run.json                      ID, versions, start time, hashes of the source code
  inputs/question.txt  inputs/context.txt  inputs/documents/<name>
  inputs/packet.<json|yaml|yml|md>   the original packet, if there was one
  case.json  settings.json  calculations.json
  ledger.json
  calls/<nnn>-<role>-<id>[-r<round>][-a<attempt>].request.json
  calls/....response.txt        the raw reply, rejected ones included
  calls/....meta.json           model, usage, timing, outcome, rule broken
  sealed/<id>.assessment.json
  rounds/<n>/<id>.review.json   rounds/<n>/<id>.rebuttal.json
  synthesis.json  trace.json  result.json  report.md
  events/<nnn>.json             order of the stages
  manifest.json                 outcome and SHA-256 of every file above
```

Files are written once and then made read-only, and folders are accessible to their owner only. A failed run has the files it got to, plus a manifest. The store also has a `.alive` folder with lock files that show which runs are in progress.

When several participants work at the same time, their requests and replies stay in memory until the stage is over, and first readings until they are sealed. Until then the folder holds a `progress.json` with the state of each call and nothing about its content. It is removed when the run ends. This keeps a participant's program from reading a peer's reply off the disk. Such a program still runs as you, and nothing here stops it from reading your other files.

## Verification

`tribunal verify` checks the hashes, then runs the protocol again with the stored replies in place of the models. Every request, validated reply, trace, event and the report must come out byte for byte the same. For a packet, the conversion is repeated from the stored original; the first event records its hash, so a missing packet file is noticed. It calls no model.

It also requires that:

- `run.json` and the manifest have exactly their expected keys and types, without duplicate keys, and agree with each other
- every replayed call started within the run and did not last longer than it, with a few seconds of tolerance
- the run ID equals the folder's name
- the outcome, the recorded failure and the last event tell the same story, so a completed run cannot be passed off as failed or the reverse
- the folder holds no links, special files, empty directories or files the protocol does not produce

A failed run is replayed as far as it got, and its partial record must follow from the raw replies. The failure must name the stage the replay reaches. Leftover files of a call that was cut short must belong to a call the protocol had planned; beyond that only their hashes are checked. The result is `failed-run-artifacts-intact`, not `verified`.

**What it cannot show.** A complete rewrite in which every file fits passes, and nothing proves which model wrote a reply, so it always reports `authenticity_proven: false`. Times, token counts and the models' names are recorded facts of the live call; beyond the limits above they cannot be checked or derived again. For protection against someone who can write to the folder, keep the manifest's hash somewhere else.

Verification uses the installed code. After an upgrade that changes prompts, rules or the report, older runs may no longer replay. `same_code` says whether the code is the same.
