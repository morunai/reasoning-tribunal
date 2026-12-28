# The protocol

What happens in a run, what each role sees, which rules the program enforces, and what is left on disk. The code is authoritative: `contracts.py` holds the shapes, `validation.py` the rules, `protocol.py` the stages.

Terms used throughout:

- **Participant**: a model that gives a first reading, reviews and answers challenges.
- **Premise**: something a participant found in your input, with an ID such as `claude.C4`, a kind such as `reported_event` or `stated_belief`, and quotes.
- **Ledger**: all premises side by side, put together by the program after the first readings are sealed.
- **Statement**, **challenge**, **finding**: `S2`, `X1` and `F3`; claims of a participant, objections, and claims of the synthesis.
- **Synthesizer**: the model that consolidates the record.
- **Auditor**: the model that compares the synthesis with the record.

Earlier builds of 0.2 had one more role, a clerk: a model that read the input first and wrote a ledger for everybody. It was removed, because one model's reading could steer all the others.

## Stages

| Stage | Who | What is produced |
|---|---|---|
| Freeze | program | Input stored byte for byte; calculations evaluated |
| Assess | every participant | A blind first reading of the raw input: premises, statements, challenges to your premises and framing, other readings, an answer or a reason for none |
| Seal | program | First readings stored and hashed. At least two are required |
| Ledger | program | The union of all premises, and where they overlap or conflict |
| Review | every participant | Challenges to the other readings, the premises and the framing, and explicit agreements with claims of others |
| Rebut | every participant whose own words were challenged | A reply to each serious challenge, revisions, retractions, the answer as it now stands |
| Synthesize | synthesizer, 1 call | Findings, an answer or a reason for none, open questions, next steps |
| Audit | auditor, 1 call | Objections to the synthesis, or a reason for having none |
| Correct and audit again | synthesizer and auditor, 1 call each | Only after a serious objection, and only once |
| Close | program | Digest, trace, result, report, hash manifest |

Review and rebuttal repeat for each round: 0 to 3, one by default. With `p` participants and `r` rounds a run plans `p + 2pr + 2` calls, and at most two more for the correction and the second audit. For two participants that is 4 (at most 6) without review, 8 (at most 10) with one round and 12 (at most 14) with two. Retries and rejected replies come on top, up to four attempts per call.

Participants in one stage run in parallel. Calls are numbered in participant order, not order of arrival, so a run replays.

## What each role sees

A request is a system prompt, one JSON message and the schema of the reply. It carries no history and no file paths. Every request contains your whole question, context and documents, and the calculation results.

| Role | Receives in addition |
|---|---|
| First reading | Nothing a model wrote. A ledger only if you supplied one, as packets do. The request is byte for byte the same for everybody and names no participant |
| Review | Every first reading in its current state, premises included; the passages that were read differently; earlier challenges with their outcome; agreements so far; which reading is its own. The requests of one round differ only in that |
| Rebuttal | The same as review, plus the challenges aimed at you |
| Synthesis | The same as review, plus lists the program computed: which references are unusable, disputed, or able to support an inference |
| Audit | The same as review, plus the synthesis, everything that was withdrawn or hedged in its old wording, the standing serious challenges and the final positions |
| Correction | What the synthesizer had, plus its synthesis and the objections |
| Second audit | What the auditor had, with the new synthesis, plus the first one, the serious objections and the responses |

**From the review on, each provider also receives what the other providers' models wrote about your material.**

No request that shows one reading to somebody else is built before all first readings are sealed. A participant whose first reading is rejected sees only its own reply again. This isolates requests within the application. It does not make the models statistically independent.

## The ledger

After the seal the program writes `ledger.json`. It holds every premise exactly as its author wrote it, and groups premises of different authors whose quotes cover a common stretch of the same source. If the kinds within a group differ, the passage was **read differently**: one participant classed it as an event, say, and another as a belief.

- Nothing is merged, reworded or decided.
- Only quotes are compared. Two premises about the same thing are not grouped if they quote different passages or nothing.
- Where the readings differ, the weaker one counts for the [floor](evidence-model.md#trace-and-floor) of anything that relies on the passage.
- Anybody may challenge anybody's premise in review. Premises cannot be changed afterwards.
- A ledger you supply takes part under the name `ledger`. Participants then add only premises that are missing or wrongly classed.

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
- Among premises, `document_statement` may only quote documents. Every other kind may only quote the user's own text, except `implied_assumption`.

**What the reader sees is the source, not the model's copy.** The report and `result.json` give each quote in the source's own words. What the model typed appears only where it differs, marked as altered. In practice that means capitals, or a variant form of a character such as a ligature: a quote with other accents or other punctuation inside it is not found and gets the reply rejected. So a source that says "5 mW" cannot be shown as saying "5 MW".

- If the quote leaves out part of its sentence, the whole sentence comes first. A dropped question mark counts as leaving something out.
- If the words occur in several places, each place is shown with its own sentence, up to a limit; beyond that the report gives the number of further places.
- Clipped and altered quotes are counted. A quote offered as the user's words is judged only by the user's text, and one offered as a document's only by the documents. The same words standing whole in the other kind of source do not repair it.

Clipped and altered quotes are shown and counted. Neither gets a reply rejected.

### V2: numbers

A number is never a reason to reject a reply. The program computes which numbers written in digits do not occur in the input, calculations and packet quantities included, and the report prints them next to the text:

- directly under the answer, or under the reason for having none
- under each finding, statement and premise; for `documented` and `user_reported` ones, and for quoted premises, also numbers that are in the input but not in the item's own quotes
- with dissents, open questions, change conditions and next steps

A unit is part of the number, and symbols keep their case: "5 MW" is not in an input that says "5 mW". A number without a unit matches one with any unit, except that `5%` and `5 million` are never the number 5. `5m` is taken as it stands and never read as five million. Currency codes are recognized, so `INR987` is the number 987.

One or two digits attached to letters are taken as part of a name and skipped, as in x86, GPT-4 or HTTP/2. Longer ones (RTX4090, ISO9001), lowercase `gpt-4`, versions such as "Python 3.12", `24/7` and `50/50` are listed when the input does not contain them. Numbers written as words are not detected. Challenges, replies and the auditor's objections are not scanned.

### V3: references

Every reference must resolve to something already on the record. In a first reading and in a rebuttal, statements and answers may cite only the author's own premises and statements, calculations, the framing of the question and a ledger you supplied. That keeps participants from holding each other's claims up. In a first reading, challenges may target only the author's own premises, items of a supplied ledger and the framing. In a review they may target anything on the record.

### V4: inferences

An `inference` must lead, through everything it cites, to something other than the models' own speculation or values: a premise of any kind, the framing of the question, a calculation, a quote, or a `documented` or `user_reported` statement. Otherwise it has to be called speculation. Circular citations are rejected.

Reasoning about a belief is an inference: "nothing reported supports the certainty that he will leave" cites that belief. The rule therefore does not stop an inference from resting on a belief or an assumption. The computed floor next to the label says that it does, for example "what codex classed as your belief (codex.C2)".

### V5: calculation results

A result that a first reading reports as relied on must match the computed value and unit exactly.

### V6: rebuttals

- Every `significant` or `critical` challenge aimed at a participant's statements, answer or challenges in the round needs a reply: `defend`, `qualify`, `revise` or `retract`. Challenges to premises need none.
- A reply that says revise or retract must come with that change. Changes of case, spacing, punctuation or order do not count.
- A revision may not move a statement from hedged to asserted (see [below](#when-a-challenge-is-settled)).
- A participant may revise any of its own statements, challenged or not.
- The answer may not rest on anything retracted.

### V7: synthesis

- Every finding cites something on the record. Nothing beneath it, at any depth, may be retracted.
- An `inference` is held to V4. A bare answer or challenge does not support one unless something beneath it, or a quote in the challenge, does.
- A finding must be marked contested, with the dissent stated, when a serious challenge stands against a statement or answer it cites. The same holds for what lies directly under an answer or finding it cites. Disputes deeper down, and those against premises, are counted in the report but do not force the mark.
- The answer and next steps cite existing findings.
- **A claim that was taken back may not return word for word**, as a finding, the answer, a next step, an open question or a change condition. It may be repeated from a cited source that still says it. A claim under a standing serious challenge may return in a finding only if that finding is contested, and in the answer or a next step only on top of such a finding. Only the whole text is compared, ignoring case, spacing and punctuation.

### Agreements

An agreement in a review names a statement or answer of another participant. It is rejected if the claim has been retracted or is seriously challenged in the same review.

An agreement with one's own statement or answer says nothing. The program takes it out and keeps the rest of the reply. How many were removed is in the call's `meta.json`; which ones is in `result.json`, under `digest.own_agreements_removed`. The report mentions them if there were any.

### Self-directed challenges

A participant is asked to examine the other readings, but may challenge its own in a review. Such a challenge follows the same rules as any other and needs a reply in the rebuttal. In `result.json` it has `self_directed: true`, and the report says "self-directed" next to it. It is not counted as a disagreement between participants. Challenges in a first reading never carry the mark: there a participant can name your premises only by its own IDs.

### Audit

- An objection names a finding, the answer, a next step or the synthesis as a whole, and cites at least one thing that is, or once was, on the record.
- An audit gives objections or a reason for having none, never both.
- A correction responds once to every serious objection, and the corrected synthesis has to obey V7. It must differ from the first if any objection is accepted.
- The second audit gives one verdict, `resolved` or `stands`, for every serious objection.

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
| Aimed at a premise or the framing | **stands**; no participant can answer for the user |
| Raiser retracts the challenge after it was itself challenged | withdrawn: it no longer stands, and neither does a challenge aimed at it |

A `note` is also settled by any real revision.

**Gap:** a claim that lives on elsewhere is recognized only by its words, ignoring case and punctuation. A paraphrase is not recognized, and its challenge stays settled. The auditor is asked to look for such returns, and may miss them.

**Gap:** a participant can settle a challenge by changing only the label of a statement from asserted to hedged. The words may stay the same.

## Who holds what: the record digest

The synthesizer has no field for positions, agreements or disagreements. The program takes them from the record and the report prints them ahead of the answer, in the participants' own words:

- **Where each participant ended**, and whether that changed since its first reading
- **What each took back or changed**, by comparing before and after
- **Explicit agreements**, only those stated outright, with a note if the claim has since been reworded, taken back or seriously challenged by the same participant
- **Open disagreements**: standing serious challenges of one participant to what another said, or to how it read the input. Self-directed ones are left out
- **Conceded and reworded, not re-examined**: the author took the point up but still asserts something in new words
- **Raised in a rejected reply and not repeated**: serious challenges in a review that was rejected for an error elsewhere in it, and that the corrected review left out. Nobody was asked to answer them
- **Passages they read differently**

Nothing is inferred from similar wording or from silence. The findings, dissents and the answer are still the synthesizer's prose, and could make claims about the participants that the digest does not support.

## The audit of the synthesis

A second model compares the synthesis with the record. By default it is the second participant's provider and model, so a claim it audits may be its own. **It is a fallible model, not a referee.** It can miss a misrepresentation, and it can object wrongly.

1. The first audit raises objections, each a `note`, `significant` or `critical`, or says why there are none.
2. If any is serious, the synthesizer accepts or rejects each and writes a corrected synthesis.
3. The auditor gives a verdict on each and may raise new objections. That is the end; there is no third pass.

| `synthesis_status` | Meaning |
|---|---|
| `audited` | An audit covers the published text, and no serious objection stands. Minor ones may |
| `contested` | At least one serious objection stands |
| `unaudited` | No usable audit covers the published text. Earlier objections are still shown |

Objections that stand are printed directly under the answer, the resolved ones in section A5. If a **critical** one stands against the answer, against a finding the answer cites or against the synthesis as a whole, `answer_contested` is true and the heading reads "Contested answer".

**A formal error does not silence the auditor.** If a reply of the auditor is rejected, every objection in it that broke no rule itself is kept. If no later attempt repeats it, it stands as "not repeated". If a verdict changes from "stands" to "resolved" only after such a rejection, the objection stands too. An objection that is itself invalid is not carried over; it can be read only in the raw reply in `calls/`.

If all serious objections come from rejected attempts, no correction is asked for, and the synthesis is simply contested.

## What else is computed, not asked

After the synthesis the program derives:

- **The trace** of each finding: every premise, calculation, statement and challenge underneath it.
- **The floor** of each finding and of the answer: the weakest thing in that trace. See [the order](evidence-model.md#trace-and-floor).
- **The standing challenges**, listed whether or not the synthesizer mentioned them. The serious ones are counted under the answer, both beneath it and in the whole record. Under a contested finding they are printed next to the dissent.
- **Warnings**: numbers that do not occur in the input (V2), clipped quotes and altered quotes (V1). Under the answer they cover everything it rests on, not only its own text. Under a finding they are given for the finding and for what lies beneath it.
- **Model names** that differ from the requested ones, printed at the top of the report. Whether they are aliases is not decided.

The report prints a finding's label and its floor together. The program does not lower the label to match.

## When something fails

- A call that times out or fails in transit is retried once if the failure looks temporary.
- Login problems, refusals, model mismatches and usage limits reported by a CLI are not retried.
- A participant without a valid first reading is dropped and named at the top of the report. With fewer than two left, the run fails.
- A lost review is recorded. A lost rebuttal leaves its challenges unanswered, so they stand.
- A failed synthesis fails the run.
- **A limit reached during the audit does not.** If an audit call fails, is too large or meets the run's deadline, the run completes and is marked degraded:
  - first audit lost: the synthesis is published as unaudited
  - correction lost: the first synthesis is published with every objection standing
  - second audit lost: the corrected synthesis is published as unaudited. If the request was too large to send, the first synthesis is published instead
  - cancelling during the audit still fails the run
- A provider that ignores its deadline is abandoned after about two seconds, and a late reply is rejected. This bounds how long you wait. The abandoned worker may go on running.
- A call may take 600 seconds and a run 3,600. The command line and MCP tools do not change these; the Python `Settings` can.
- If a request before the audit outgrows the size limit, the run fails. The message says which stage was not sent and which providers earlier stages had gone to.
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
  calls/<nnn>-<role>-<id>[-r<round>][-a<attempt>].request.json
  calls/....response.txt        the raw reply, rejected ones included
  calls/....meta.json           model, usage, timing, outcome, rule broken
  sealed/<id>.assessment.json
  ledger.json                   built from all premises after the seal
  rounds/<n>/<id>.review.json   rounds/<n>/<id>.rebuttal.json
  audit/1.synthesis.json        the synthesis as first written
  audit/1.audit.json            the first audit
  audit/2.repair.json           responses and corrected synthesis, if there was a correction
  audit/2.audit.json            the second audit
  audit/deadline.json           only if the run's deadline cut the audit short
  synthesis.json                the synthesis that was published
  trace.json  result.json  report.md
  events/<nnn>.json             order of the stages
  manifest.json                 outcome and SHA-256 of every file above
```

Files are written once and then made read-only, and folders are accessible to their owner only. A failed run has the files it got to, plus a manifest. The store also has a `.alive` folder with lock files that show which runs are in progress.

When several participants work at the same time, their requests and replies stay in memory until the stage is over, and first readings until they are sealed. Until then the folder holds a `progress.json` with the state of each call and nothing about its content. It is removed when the run ends. This keeps a participant's program from reading a peer's reply off the disk. Such a program still runs as you, and nothing here stops it from reading your other files.

## Verification

`tribunal verify` checks the hashes, then runs the protocol again with the stored replies in place of the models. Every request, validated reply, ledger, audit outcome, trace, event and the report must come out byte for byte the same. For a packet, the conversion is repeated from the stored original; the first event records its hash, so a missing packet file is noticed. It calls no model.

It also requires that:

- `run.json` and the manifest have exactly their expected keys and types, without duplicate keys, and agree with each other
- every replayed call started within the run and did not last longer than it, with a few seconds of tolerance
- the run ID equals the folder's name
- the outcome, the recorded failure and the last event tell the same story, so a completed run cannot be passed off as failed or the reverse
- the folder holds no links, special files, empty directories or files the protocol does not produce

A failed run is replayed as far as it got, and its partial record must follow from the raw replies. The failure must name the stage the replay reaches. Leftover files of a call that was cut short must belong to a call the protocol had planned; beyond that only their hashes are checked. The result is `failed-run-artifacts-intact`, not `verified`.

**What it cannot show.** A complete rewrite in which every file fits passes, and nothing proves which model wrote a reply, so it always reports `authenticity_proven: false`. Times, token counts and the models' names are recorded facts of the live call; beyond the limits above they cannot be checked or derived again. For protection against someone who can write to the folder, keep the manifest's hash somewhere else.

Verification uses the installed code. After an upgrade that changes prompts, rules or the report, older runs may no longer replay. `same_code` says whether the code is the same.
