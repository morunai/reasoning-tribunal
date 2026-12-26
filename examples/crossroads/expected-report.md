# Reasoning Tribunal

**SIMULATED OFFLINE OUTPUT - scripted text, not model reasoning. It says nothing about the question.**

Synthetic input: the case is invented.

Not independent: the clerk uses the same provider as mock\_a (mock; different reported model); mock\_b (mock; different reported model).

Not independent: the synthesizer uses the same provider as mock\_a (mock; different reported model); mock\_b (mock; different reported model).

## Question

> (Synthetic example: every person, place and event below is invented.)
>
> Should I turn down the Port Vellum job and stay in Harrowmere, or is staying just me being afraid? I already know Bramwell will leave me if I go, so maybe the honest question is whether the job is worth losing him.

## Answer

**Inconclusive.**

> SIMULATED: scripted text cannot support an answer, whether or not the scripts agree.

Written by a model and not checked by the program. It cannot tell whether a statement follows from its quote, even when the quote drops a negation; that is why whole sentences are shown.

- Standing serious challenges in the whole record: 3 (mock\_a.X1, mock\_b.X1, mock\_b.r1.X1)

Where each participant ended (computed):

- mock\_a: SIMULATED: a scripted lean in favour of what the question proposes.
- mock\_b: SIMULATED: a scripted lean against what the question proposes.

## Findings

The label is **assigned by a model**. The program checked that quotes occur in the input and that references exist, not that a finding is true or follows from its quote. An inference may rest on nothing firmer than a belief: the weakest thing underneath, which is computed, says so.

**F1**

> SIMULATED: a passage found in the input.

- Label (by a model): **quotes a supplied document** | Weakest thing underneath (computed): **a quote from a supplied document (mock\_a.S1)**
- Quote: "SYNTHETIC DOCUMENT." (offer-letter.md, line 1)
- Standing serious challenges anywhere underneath: 0

**F2**

> SIMULATED: what the scripted readings inferred.

- Label (by a model): **inference** | Weakest thing underneath (computed): **speculation (mock\_b.S2)**
- Contested. Dissent, in the synthesizer's words: SIMULATED: a scripted challenge to this still stands.
- Standing serious challenges anywhere underneath: 3 (mock\_a.X1, mock\_b.X1, mock\_b.r1.X1)

**F3**

> SIMULATED: the choice depends on priorities.

- Label (by a model): **value judgment** | Weakest thing underneath (computed): **only the way the question is posed**
- Standing serious challenges anywhere underneath: 0

## Disagreements

Written by the synthesizer about the participants. Not checked against what they said, and not a vote count.

- SIMULATED: the scripted readings lean different ways. (interpretive)
  - mock\_a: SIMULATED: a scripted lean in favour of what the question proposes.
  - mock\_b: SIMULATED: a scripted lean against what the question proposes.

## Standing challenges

Selected by the program, whether or not the synthesizer mentioned them. The wording is the participants'.

### Against your premises and framing

- **mock\_a.X1** against C2 (significant, hidden assumption): SIMULATED: a scripted challenge to a premise.
- **mock\_b.X1** against C2 (significant, hidden assumption): SIMULATED: a scripted challenge to a premise.

### Between participants

- **mock\_b.r1.X1** against mock\_a.S2 (significant, status inflation - answered, not conceded): SIMULATED: a scripted objection to a statement held as inference.

3 minor standing challenge(s) are listed in the appendix.

## What each participant changed

Computed by comparing before and after.

- **mock\_a**: nothing.
- **mock\_b**:
  - S2 revised (inference to speculation, round 1): SIMULATED: the inference, conceded to be a guess.
  - S3 retracted (round 1)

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

A model, the clerk, extracted it. The program checked only that the quotes occur. The computed "weakest thing underneath" lines depend on this classification, so check it: an interpretation listed as an event would be a mistake.

Question as understood: SIMULATED: the question was not interpreted.

- **C1** (reported event) SIMULATED: a passage of the context, picked by position.
  - Quote: "SYNTHETIC NARRATIVE." (context, line 1)
- **C2** (stated belief) SIMULATED: a passage of the question, picked by position.
  - Quote: "(Synthetic example: every person, place and event below is invented.)" (question, line 1)
- **C3** (document statement) SIMULATED: a passage of a document, picked by position.
  - Quote: "SYNTHETIC DOCUMENT." (offer-letter.md, line 1)
- **C4** (implied assumption) SIMULATED: a placeholder for something the question takes for granted.

Ambiguities:

- SIMULATED: no ambiguity was looked for.

## A2. Everything underneath each finding

Computed from the references.

- **F1** cites mock\_a.S1
  - Everything underneath: mock\_a.S1 \[documented\]
- **F2** cites mock\_a.S2, mock\_b.S2
  - Everything underneath: C2 \[stated belief\]; mock\_a.S2 \[inference\]; mock\_a.S1 \[documented\]; mock\_b.S2 \[speculation\]; mock\_b.S1 \[documented\]
  - Standing challenges underneath: mock\_a.X1 against C2 (significant); mock\_b.X1 against C2 (significant); mock\_b.r1.X1 against mock\_a.S2 (significant)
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
  - Quote: "SYNTHETIC DOCUMENT." (offer-letter.md, line 1)
- **S2** (inference) SIMULATED: a scripted step from the input (for). (cites S1, C2)
- **S3** (speculation) SIMULATED: a scripted guess with nothing behind it.
- **S4** (value judgment) SIMULATED: the choice depends on priorities. (cites framing)

Other readings it took seriously:

- SIMULATED: the opposite reading was not examined.

### mock\_b

- mock; model requested: mock-against; model reported: mock-against
- Confidence it stated: low
- Position: SIMULATED: a scripted lean against what the question proposes.
- **S1** (quotes a supplied document) SIMULATED: a passage found in the input.
  - Quote: "SYNTHETIC DOCUMENT." (offer-letter.md, line 1)
- **S2** (speculation) SIMULATED: the inference, conceded to be a guess. (cites S1, C2)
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

- **mock\_a.X1** against C2 (significant, hidden assumption): SIMULATED: a scripted challenge to a premise.
  - Outcome: standing; no participant can answer it; it is for you to weigh
- **mock\_a.X2** against framing (note, scope or framing): SIMULATED: the question may leave out options.
  - Outcome: standing; no participant can answer it; it is for you to weigh
- **mock\_b.X1** against C2 (significant, hidden assumption): SIMULATED: a scripted challenge to a premise.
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

## A5. Calls, and where your input went

- Your input was sent nowhere. No provider outside this machine was called.

8 calls, 8 attempts, 0.0 s of model time. Tokens in, cached ones included: not reported; out: not reported. Attempts that reported no usage: 8.

- 001-ledger-clerk: accepted, 1 attempt(s), 0.0 s, model reported: mock
- 002-assessment-mock\_a: accepted, 1 attempt(s), 0.0 s, model reported: mock-for
- 003-assessment-mock\_b: accepted, 1 attempt(s), 0.0 s, model reported: mock-against
- 004-review-mock\_a-r1: accepted, 1 attempt(s), 0.0 s, model reported: mock-for
- 005-review-mock\_b-r1: accepted, 1 attempt(s), 0.0 s, model reported: mock-against
- 006-rebuttal-mock\_a-r1: accepted, 1 attempt(s), 0.0 s, model reported: mock-for
- 007-rebuttal-mock\_b-r1: accepted, 1 attempt(s), 0.0 s, model reported: mock-against
- 008-synthesis-synthesizer: accepted, 1 attempt(s), 0.0 s, model reported: mock

## A6. Limitations

- Labels are assigned by models. The program checked that quotes occur in the input and that references exist, not that any statement is true or follows from its quote.
- The program cannot tell whether a statement follows from its quote, not even when the quote drops a negation. That is why the whole sentence is shown whenever a quote leaves part of it out.
- What counts as an event, a belief or an assumption in your input was decided by the clerk, which is a model unless the ledger was supplied. A wrong classification there makes everything computed from it wrong.
- Numbers are not a reason to reject a reply. The program lists numbers written in digits that it could not find in the input. It does not detect numbers written as words ("ninety percent") or in other numeral systems, does not check challenges and replies, and cannot tell whether a number that does occur is attached to the right thing.
- Requests were isolated in this process. Shared training data, provider-side state and prompt injection remain possible; agreement between participants is not confirmation.
- The synthesizer is a fallible model. The answer, the dissents, the disagreements and the suggestions are its own prose.
- Participant programs on this machine run as you, and the engine does not sandbox them. Replies of a stage are written only when all of its calls have ended, but a local program is trusted not to read other files, such as earlier runs.
- Artifacts are access-controlled local files. They are not encrypted or signed.

## A7. Audit

Run ID: run-SYNTHETIC-EXAMPLE

Every request, raw reply (rejected ones included), hash and event is kept in the run folder. Verification replays the protocol from them without calling a model. It detects files that do not fit together. It does not detect a rewrite of the whole folder that does fit together, and it does not prove which model, if any, wrote a reply.
