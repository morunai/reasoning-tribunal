# Reasoning Tribunal

**SIMULATED OFFLINE OUTPUT - scripted text, not model reasoning. It says nothing about the question.**

Synthetic input: the case is invented.

Not independent: the synthesizer uses the same provider as mock\_a (mock; different reported model); mock\_b (mock; different reported model).

Not independent: the auditor uses the same provider as mock\_a (mock; different reported model); mock\_b (mock; different reported model).

## Question

> Should the fictional SaaS retain its legacy background-job system, migrate to a managed queue, or build a replacement in-house?
>
> Alternatives the user listed:
>
> \- A: Retain and maintain the legacy background-job system.
>
> \- B: Migrate to a managed queue with invented pricing and unmeasured reliability.
>
> \- C: Build and operate a replacement in-house; scope and delivery are uncertain.

## What the participants hold

Taken from the record by the program, in the participants' own words. The synthesizer had no part in it.

### Where each participant ended

- **mock\_a** (unchanged throughout; low confidence, stated with the first reading): SIMULATED: a scripted lean in favour of what the question proposes.
- **mock\_b** (unchanged throughout; low confidence, stated with the first reading): SIMULATED: a scripted lean against what the question proposes.

### What each participant took back or changed

Computed by comparing before and after.

- **mock\_b** turned into a hedge S2 (round 1, inference to speculation)
  - Before: SIMULATED: a scripted step from the input (against).
  - Now: SIMULATED: the inference, conceded to be a guess.
- **mock\_b** took back S3 (round 1)
  - Before: SIMULATED: a scripted guess with nothing behind it.

### Explicit agreements

Only what a participant said outright. Nothing is inferred from similar wording or from silence, and agreement is not confirmation.

- **mock\_a** agrees with mock\_b.S1 (round 1): SIMULATED: a scripted agreement with a quotation.
- **mock\_b** agrees with mock\_a.S1 (round 1): SIMULATED: a scripted agreement with a quotation.

### Open disagreements

Standing serious challenges of one participant to what another one said, or to how it read the input: defended, partly conceded or never answered.

- **mock\_b.r1.X1**, mock\_b against mock\_a.S2 (significant, status inflation): SIMULATED: a scripted objection to a statement held as inference.
  - Last reply (defend): SIMULATED: a scripted reply (defend).
  - Outcome: answered, not conceded

## Answer

**Inconclusive.**

> SIMULATED: scripted text cannot support an answer, whether or not the scripts agree.

Audit of this synthesis by another model call: No serious objection of the auditor stands. The auditor is a fallible model too; its verdict is recorded, not proof.

Written by a model and not checked by the program. It cannot tell whether a statement follows from its quote, even when the quote drops a negation; that is why whole sentences are shown.

- Standing serious challenges in the whole record: 3 (mock\_a.X1, mock\_b.X1, mock\_b.r1.X1)

## Findings

The label is **assigned by a model**. The program checked that quotes occur in the input and that references exist, not that a finding is true or follows from its quote. An inference may rest on nothing firmer than a belief: the weakest thing underneath, which is computed, says so.

**F1**

> SIMULATED: a passage found in the input.

- Label (by a model): **quotes a supplied document** | Weakest thing underneath (computed): **a quote from a supplied document (mock\_a.S1)**
- "\# SYNTHETIC operations memo Every number and statement in this file is invented for demonstration; no real company is described." (the model quoted only: "Every number and statement in this file is invented for demonstration; no real company is described.") (sources-operations.md, line 2)
- In what it rests on (computed): quotes that leave out part of a sentence: 1
- Standing serious challenges anywhere underneath: 0

**F2**

> SIMULATED: what the scripted readings inferred.

- Label (by a model): **inference** | Weakest thing underneath (computed): **speculation (mock\_b.S2)**
- In what it rests on (computed): quotes that leave out part of a sentence: 1
- Contested. Dissent, in the synthesizer's words: SIMULATED: a scripted challenge to this still stands.
- Standing serious challenges anywhere underneath: 3 (mock\_a.X1, mock\_b.X1, mock\_b.r1.X1)
  - **mock\_a.X1**, mock\_a against ledger.C4 (significant, hidden assumption): SIMULATED: a scripted challenge to a premise.
    - Outcome: no participant can answer it; it is for you to weigh
  - **mock\_b.X1**, mock\_b against ledger.C4 (significant, hidden assumption): SIMULATED: a scripted challenge to a premise.
    - Outcome: no participant can answer it; it is for you to weigh
  - **mock\_b.r1.X1**, mock\_b against mock\_a.S2 (significant, status inflation): SIMULATED: a scripted objection to a statement held as inference.
    - Last reply (defend): SIMULATED: a scripted reply (defend).
    - Outcome: answered, not conceded

**F3**

> SIMULATED: the choice depends on priorities.

- Label (by a model): **value judgment** | Weakest thing underneath (computed): **only the way the question is posed**
- Standing serious challenges anywhere underneath: 0

## Standing challenges

Selected by the program, whether or not the synthesizer mentioned them. The wording is the participants'.

### Against your premises and framing

- **mock\_a.X1** against ledger.C4 (significant, hidden assumption): SIMULATED: a scripted challenge to a premise.
- **mock\_b.X1** against ledger.C4 (significant, hidden assumption): SIMULATED: a scripted challenge to a premise.

1 between participants, printed above under What the participants hold (mock\_b.r1.X1).

3 minor standing challenge(s) are listed in the appendix.

## Open questions

Written by the synthesizer and not checked by the program.

- SIMULATED: the question itself remains open.

## What would change this

Written by the synthesizer and not checked by the program.

- SIMULATED: a run with real participants.

## Possible next steps

Suggestions written by the synthesizer.

- SIMULATED: run it with real participants. (from F1)

---

# Appendix

## A1. How the input was read

Each participant classified the input by itself, before it saw anybody else's reading. Nothing was merged or reworded. The program checked only that the quotes occur. The computed "weakest thing underneath" lines depend on these classifications, so check them: an interpretation listed as an event would be a mistake.

### Classified differently

Quotes that cover a common stretch of the input. The weaker reading counts wherever the passage is relied on.

- No passage that more than one reader quoted was classed differently.

### The ledger supplied with the case

Question as understood: Should the fictional SaaS retain its legacy background-job system, migrate to a managed queue, or build a replacement in-house?

- **ledger.C1** (document statement) E\_jobs (source fact): The fictional SaaS processes 4,000,000 background jobs per month.
  - Quote: "The fictional SaaS processes 4,000,000 background jobs per month." (sources-operations.md, line 3)
- **ledger.C2** (document statement) E\_legacy\_host (source fact): Legacy hosting costs 900 USD per month.
  - Quote: "Legacy hosting costs 900 USD per month." (sources-operations.md, line 4)
- **ledger.C3** (document statement) E\_legacy\_hours (supplied claim): Legacy operations require 18 engineer-hours per month.
  - Quote: "Legacy operations require 18 engineer-hours per month." (sources-operations.md, line 5)
- **ledger.C4** (implied assumption) E\_rate (assumption): An engineer-hour is valued at an assumed 75 USD, not an observed cash expense.
  - Quote: "An engineer-hour is valued at an assumed 75 USD, not an observed cash expense." (sources-operations.md, line 6)
- **ledger.C5** (implied assumption) E\_managed\_host (assumption): The managed queue quote is an invented 650 USD per month.
  - Quote: "The managed queue quote is an invented 650 USD per month." (sources-operations.md, line 7)
- **ledger.C6** (implied assumption) E\_managed\_hours (assumption): Managed operations are estimated at 6 engineer-hours per month.
  - Quote: "Managed operations are estimated at 6 engineer-hours per month." (sources-operations.md, line 8)
- **ledger.C7** (implied assumption) E\_build\_host (assumption): The proposed replacement would cost 500 USD per month to host.
  - Quote: "The proposed replacement would cost 500 USD per month to host." (sources-operations.md, line 9)
- **ledger.C8** (implied assumption) E\_build\_hours (assumption): Replacement operations are estimated at 10 engineer-hours per month.
  - Quote: "Replacement operations are estimated at 10 engineer-hours per month." (sources-operations.md, line 10)
- **ledger.C9** (implied assumption) E\_managed\_migration (assumption): Migration to managed queue is estimated at 160 engineer-hours.
  - Quote: "Migration to managed queue is estimated at 160 engineer-hours." (sources-operations.md, line 11)
- **ledger.C10** (implied assumption) E\_build\_effort (assumption): In-house replacement is estimated at 600 engineer-hours.
  - Quote: "In-house replacement is estimated at 600 engineer-hours." (sources-operations.md, line 12)
- **ledger.C11** (open question) E\_reliability (unknown): No representative load test has measured latency or delivery reliability for either replacement.
  - "Sources: - sources-operations.md: Synthetic operations memo - sources-review.md: Synthetic review memo Statements by the author of the packet: - E\_reliability: No representative load test has measured latency or delivery reliability for either replacement." (the model quoted only: "E\_reliability: No representative load test has measured latency or delivery reliability for either replacement.") (context, line 11)
- **ledger.C12** (stated value) E\_preferences (preference): The fictional team values operational simplicity but also wants portable job semantics.
  - Quote: "E\_preferences: The fictional team values operational simplicity but also wants portable job semantics." (context, line 12)
- **ledger.C13** (document statement) E\_burden (supplied claim): The existing system works, but its operational attention is a reported burden in this fictional memo.
  - Quote: "The existing system works, but its operational attention is a reported burden in this fictional memo." (sources-operations.md, line 15)
- **ledger.C14** (implied assumption) E\_horizon (assumption): The planning horizon is 12 months; no discounting or inflation is modeled.
  - Quote: "The planning horizon is 12 months; no discounting or inflation is modeled." (sources-review.md, line 5)
- **ledger.C15** (implied assumption) E\_stress (assumption): Synthetic stress multiplier, not a probability.
  - Quote: "E\_stress: Synthetic stress multiplier, not a probability." (context, line 13)
- **ledger.C16** (constraint) E\_deadline (constraint): No hard migration deadline is imposed in this fictional case.
  - Quote: "E\_deadline: No hard migration deadline is imposed in this fictional case." (context, line 14)

Ambiguities:

- The listed alternatives may not be the only ones.

### mock\_a

Question as understood: SIMULATED: the question was not interpreted.

- No premises of its own.

Ambiguities:

- SIMULATED: no ambiguity was looked for.

### mock\_b

Question as understood: SIMULATED: the question was not interpreted.

- No premises of its own.

Ambiguities:

- SIMULATED: no ambiguity was looked for.

### Calculations

The arithmetic was done by a program. Its inputs are not verified.

- K\_legacy\_labor: 1350 USD\*month^-1; inputs: E\_legacy\_hours (supplied), E\_rate (assumption)
- K\_managed\_labor: 450 USD\*month^-1; inputs: E\_managed\_hours (assumption), E\_rate (assumption)
- K\_build\_labor: 750 USD\*month^-1; inputs: E\_build\_hours (assumption), E\_rate (assumption)
- K\_managed\_transition: 12000 USD; inputs: E\_managed\_migration (assumption), E\_rate (assumption)
- K\_build\_transition: 45000 USD; inputs: E\_build\_effort (assumption), E\_rate (assumption)
- K\_legacy\_annual\_hours: 216 hour; inputs: E\_horizon (assumption), E\_legacy\_hours (supplied)
- K\_managed\_annual\_hours: 72 hour; inputs: E\_horizon (assumption), E\_managed\_hours (assumption)
- K\_legacy\_monthly: 2250 USD\*month^-1; inputs: E\_legacy\_host (quoted), E\_legacy\_hours (supplied), E\_rate (assumption)
- K\_managed\_monthly: 1100 USD\*month^-1; inputs: E\_managed\_host (assumption), E\_managed\_hours (assumption), E\_rate (assumption)
- K\_build\_monthly: 1250 USD\*month^-1; inputs: E\_build\_host (assumption), E\_build\_hours (assumption), E\_rate (assumption)
- K\_managed\_stress\_transition: 24000 USD; inputs: E\_managed\_migration (assumption), E\_rate (assumption), E\_stress (assumption)
- K\_operations\_hours\_released: 144 hour; inputs: E\_horizon (assumption), E\_legacy\_hours (supplied), E\_managed\_hours (assumption)
- K\_legacy\_annual: 27000 USD; inputs: E\_horizon (assumption), E\_legacy\_host (quoted), E\_legacy\_hours (supplied), E\_rate (assumption)
- K\_managed\_annual: 13200 USD; inputs: E\_horizon (assumption), E\_managed\_host (assumption), E\_managed\_hours (assumption), E\_rate (assumption)
- K\_build\_annual: 15000 USD; inputs: E\_build\_host (assumption), E\_build\_hours (assumption), E\_horizon (assumption), E\_rate (assumption)
- K\_managed\_monthly\_saving: 1150 USD\*month^-1; inputs: E\_legacy\_host (quoted), E\_legacy\_hours (supplied), E\_managed\_host (assumption), E\_managed\_hours (assumption), E\_rate (assumption)
- K\_managed\_first\_year: 25200 USD; inputs: E\_horizon (assumption), E\_managed\_host (assumption), E\_managed\_hours (assumption), E\_managed\_migration (assumption), E\_rate (assumption)
- K\_build\_first\_year: 60000 USD; inputs: E\_build\_effort (assumption), E\_build\_host (assumption), E\_build\_hours (assumption), E\_horizon (assumption), E\_rate (assumption)
- K\_managed\_stress\_year: 37200 USD; inputs: E\_horizon (assumption), E\_managed\_host (assumption), E\_managed\_hours (assumption), E\_managed\_migration (assumption), E\_rate (assumption), E\_stress (assumption)
- K\_managed\_break\_even: 10.43478260869565217391304348 month; inputs: E\_legacy\_host (quoted), E\_legacy\_hours (supplied), E\_managed\_host (assumption), E\_managed\_hours (assumption), E\_managed\_migration (assumption), E\_rate (assumption)

## A2. Everything underneath each finding

Computed from the references.

- **F1** cites mock\_a.S1
  - Everything underneath: mock\_a.S1 \[documented\]
- **F2** cites mock\_a.S2, mock\_b.S2
  - Everything underneath: ledger.C4 \[implied assumption\]; mock\_a.S2 \[inference\]; mock\_a.S1 \[documented\]; mock\_b.S2 \[speculation\]; mock\_b.S1 \[documented\]
  - Standing challenges underneath: mock\_a.X1 against ledger.C4 (significant); mock\_b.X1 against ledger.C4 (significant); mock\_b.r1.X1 against mock\_a.S2 (significant)
- **F3** cites mock\_a.S4
  - Everything underneath: mock\_a.S4 \[value judgment\]; framing
  - Standing challenges underneath: mock\_a.X2 against framing (note); mock\_b.X2 against framing (note)

## A3. The participants' readings

Each wrote its first reading from the same request, without seeing the others. Shown as they stand after the last round.

### mock\_a

- mock; model requested: mock-for; model reported: mock-for
- Confidence it stated: low
- Position: SIMULATED: a scripted lean in favour of what the question proposes.
- **S1** (quotes a supplied document) SIMULATED: a passage found in the input.
  - "\# SYNTHETIC operations memo Every number and statement in this file is invented for demonstration; no real company is described." (the model quoted only: "Every number and statement in this file is invented for demonstration; no real company is described.") (sources-operations.md, line 2)
- **S2** (inference) SIMULATED: a scripted step from the input (for). (cites S1, ledger.C4)
- **S3** (speculation) SIMULATED: a scripted guess with nothing behind it.
- **S4** (value judgment) SIMULATED: the choice depends on priorities. (cites framing)

Other readings it took seriously:

- SIMULATED: the opposite reading was not examined.

### mock\_b

- mock; model requested: mock-against; model reported: mock-against
- Confidence it stated: low
- Position: SIMULATED: a scripted lean against what the question proposes.
- **S1** (quotes a supplied document) SIMULATED: a passage found in the input.
  - "\# SYNTHETIC operations memo Every number and statement in this file is invented for demonstration; no real company is described." (the model quoted only: "Every number and statement in this file is invented for demonstration; no real company is described.") (sources-operations.md, line 2)
- **S2** (speculation) SIMULATED: the inference, conceded to be a guess. (cites mock\_b.S1, ledger.C4)
- **S3** (speculation, retracted) SIMULATED: a scripted guess with nothing behind it.
- **S4** (value judgment) SIMULATED: the choice depends on priorities. (cites framing)
- Before round 1, S2 (inference): SIMULATED: a scripted step from the input (against).
- Before round 1, S3 (speculation): SIMULATED: a scripted guess with nothing behind it.

Other readings it took seriously:

- SIMULATED: the opposite reading was not examined.

### Blind spots the reviewers say everyone shared

- SIMULATED: every scripted reading used the same input. (mock\_a, round 1)
- SIMULATED: every scripted reading used the same input. (mock\_b, round 1)

## A4. Every challenge and reply

- **mock\_a.X1** against ledger.C4 (significant, hidden assumption): SIMULATED: a scripted challenge to a premise.
  - Outcome: standing; no participant can answer it; it is for you to weigh
- **mock\_a.X2** against framing (note, scope or framing): SIMULATED: the question may leave out options.
  - Outcome: standing; no participant can answer it; it is for you to weigh
- **mock\_b.X1** against ledger.C4 (significant, hidden assumption): SIMULATED: a scripted challenge to a premise.
  - Outcome: standing; no participant can answer it; it is for you to weigh
- **mock\_b.X2** against framing (note, scope or framing): SIMULATED: the question may leave out options.
  - Outcome: standing; no participant can answer it; it is for you to weigh
- **mock\_a.r1.X1** against mock\_b.S2 (significant, status inflation): SIMULATED: a scripted objection to a statement held as inference.
  - Outcome: settled; conceded by turning an assertion into a hedge
  - Reply (revise): SIMULATED: a scripted reply (revise).
- **mock\_a.r1.X2** against mock\_b.S3 (note, unsupported premise): SIMULATED: a scripted objection to a statement held as speculation.
  - Outcome: settled; conceded by retraction
  - Reply (retract): SIMULATED: a scripted reply (retract).
- **mock\_b.r1.X1** against mock\_a.S2 (significant, status inflation): SIMULATED: a scripted objection to a statement held as inference.
  - Outcome: standing; answered, not conceded
  - Reply (defend): SIMULATED: a scripted reply (defend).
- **mock\_b.r1.X2** against mock\_a.S3 (note, unsupported premise): SIMULATED: a scripted objection to a statement held as speculation.
  - Outcome: standing; answered, not conceded
  - Reply (defend): SIMULATED: a scripted reply (defend).

## A5. The audit of the synthesis

Every objection ever raised, with what became of it. audit1 is about the first synthesis, audit2 about the repaired one. At most one repair is made.

- None.

The auditor's reason for calling it faithful: SIMULATED: a scripted audit; nothing was compared with the record.

## A6. Calls, and where your input went

- Your input was sent nowhere. No provider outside this machine was called.

8 calls, 8 attempts, 0.0 s of model time. Tokens in, cached ones included: not reported; out: not reported. Attempts that reported no usage: 8.

- 001-assessment-mock\_a: accepted, 1 attempt(s), 0.0 s, model reported: mock-for
- 002-assessment-mock\_b: accepted, 1 attempt(s), 0.0 s, model reported: mock-against
- 003-review-mock\_a-r1: accepted, 1 attempt(s), 0.0 s, model reported: mock-for
- 004-review-mock\_b-r1: accepted, 1 attempt(s), 0.0 s, model reported: mock-against
- 005-rebuttal-mock\_a-r1: accepted, 1 attempt(s), 0.0 s, model reported: mock-for
- 006-rebuttal-mock\_b-r1: accepted, 1 attempt(s), 0.0 s, model reported: mock-against
- 007-synthesis-synthesizer: accepted, 1 attempt(s), 0.0 s, model reported: mock
- 008-audit-auditor: accepted, 1 attempt(s), 0.0 s, model reported: mock-auditor

## A7. Limitations

- Labels are assigned by models. The program checked that quotes occur in the input and that references exist, not that any statement is true or follows from its quote.
- The program cannot tell whether a statement follows from its quote, not even when the quote drops a negation. That is why the whole sentence is shown whenever a quote leaves part of it out.
- What counts as an event, a belief or an assumption in your input was decided by the participants, which are models, unless a ledger was supplied. Where two of them quoted the same passage the weaker reading counts; a passage that all of them read too firmly, or that only one of them quoted, has no such check.
- Agreement is reported only where a participant said so outright. Where nobody objected, nothing is reported; it does not mean that they agree.
- Numbers are not a reason to reject a reply. The program lists numbers written in digits that it could not find in the input. It does not detect numbers written as words ("ninety percent") or in other numeral systems, does not check challenges and replies, and cannot tell whether a number that does occur is attached to the right thing.
- Requests were isolated in this process. Shared training data, provider-side state and prompt injection remain possible; agreement between participants is not confirmation.
- The synthesizer is a fallible model. The answer, the findings, the dissents and the suggestions are its own prose.
- The auditor is another fallible model. It can miss a claim that was taken back and returns in other words, and it can object wrongly. That it raised nothing is its opinion, not proof that the synthesis is faithful.
- Participant programs on this machine run as you, and the engine does not sandbox them. Replies of a stage are written only when all of its calls have ended, but a local program is trusted not to read other files, such as earlier runs.
- Artifacts are access-controlled local files. They are not encrypted or signed.

## A8. Checking this record

Run ID: run-SYNTHETIC-EXAMPLE

Every request, raw reply (rejected ones included), hash and event is kept in the run folder. Verification replays the protocol from them without calling a model. It detects files that do not fit together. It does not detect a rewrite of the whole folder that does fit together, and it does not prove which model, if any, wrote a reply.
