# Release review: 0.2.0

A record of what independent review found in this version. Test results and live runs are in [validation.md](validation.md).

## What changed since 0.1

0.1 needed a hand-written evidence packet, sent it to two assessors, a reviewer and a synthesizer, and expected a choice between listed alternatives. 0.2 takes a plain question and text over MCP, builds the ledger itself, lets all participants review and answer each other, and computes what each finding rests on. Packets remain as an input format. The old engine, its configuration file and the `--online`, `--config` and `--runs` options are gone, and runs made with 0.1 cannot be read.

## First adversarial review

Reviewers who did not write the code tried to get speculation past the rules and to break the engine. They found serious problems, which were fixed with regression tests. Some rules were revised again after the later reviews; the table gives the current behaviour.

| Problem | What the code does now |
|---|---|
| The final answer was not validated | It must cite findings. What it rests on, and numbers that are not in the input, are printed under it |
| Quoting your belief was enough to pass it off as a reported event | The quoted belief becomes part of the trace, and the floor names it |
| A cosmetic revision made a challenge disappear | A serious challenge is settled only by retraction or by turning an assertion into a hedge |
| An inference could hide its lack of support behind several steps | The whole chain is followed down |
| Participants citing each other in a circle crashed the engine | Rebuttals cite only their author's own material; circles are rejected |
| The parser of CLI output could miss that a tool had been used | An unreadable line fails the call, and signs of tool use discard the reply |

## Second adversarial review

Most of the fixes held. The review defeated two of them and found three rules that rejected honest replies. All were addressed in a third round of fixes, with regression tests.

- **Challenge settlement**, defeated in three ways. Settlement now depends on moving from asserted to hedged. A retracted claim that returns as another statement keeps its challenge, and a withdrawn answer that returns does too. A further rule, that only challenged statements may be reworded, was removed in the fourth round because it rejected honest corrections.
- **The number rule.** An invented statistic reached the answer under a note claiming that numbers had been checked. Numbers no longer cause rejection. Those not in the input are listed next to the text, and the false note is gone.
- **Honest replies rejected**: inferences about beliefs, ordinary prose with numbers, and package versions mistaken for email addresses.

## Independent acceptance test by Codex

Codex (gpt-6.3-astra) tested an isolated copy against the full brief by executing it: 100 scripted inquiries, plus harnesses for the MCP server, the command line and the adapters. This was done before the third round of fixes.

**Verdict: do not accept against the full brief.** Of ten requirements, three were met, six partly met and one not met. The one not met was faithful, traceable synthesis.

| Finding | State now |
|---|---|
| The clerk could attribute a document's sentence to the user | Fixed: the kind must match the source of the quote |
| A participant's program, running as the same user, could read a peer's raw reply before the seal | Fixed for that route: replies stay in memory until the stage ends. The program is still not sandboxed |
| `verify` accepted contradictory metadata, and a complete run relabelled as failed | Fixed: strict shapes, and outcome, failure and last event must agree |
| A failure said "nothing was sent" when earlier stages had been | Fixed: it names the stage withheld and where earlier ones went |
| A degraded run was not marked as such everywhere | Fixed on the command line, in summaries and in lists |
| The original packet was not kept | Fixed: kept, and its conversion replayed |
| Help texts contradicted each other | Fixed |
| An answer contradicted its only source by quoting past a negation, and was accepted as documented | **Not prevented.** The whole sentence is shown next to a clipped quote |
| Invented numbers survived consolidation | **Not prevented.** They are listed next to the text |
| Claims that "the majority agreed" survived consolidation | **Not prevented.** Each participant's final position and the standing challenges are printed under the answer |

Three limits are inherent in the design. The program cannot tell whether a statement follows from its quote. The clerk can still mistake a belief of the user's for an event. Free prose can still assert a consensus that does not exist.

## Second Codex acceptance pass

Codex tested the build again after the third round of fixes.

**Verdict: again, do not accept against the full brief.** The requirements stood as before: three met, six partly met, one not met (faithful synthesis).

Of the ten findings of its first pass, as Codex judged them:

- **Three fixed**: the misleading size message, the missing original packet, the conflicting descriptions.
- **Six mitigated, but not sufficiently.**
- **One unchanged**: a provider that ignores its deadline keeps running after the engine abandons it. This is still so.

It also reported new findings. All but the last were then fixed mechanically in a fourth round:

| New finding | State after round four |
|---|---|
| **Critical:** a false quote was shown as a source quote. The source said "5 mW", the synthesizer "5 MW"; it matched regardless of case, was printed in the model's words, labelled documented, without a warning, and verified | Fixed: quotes are printed in the source's words, the difference is marked, and units are part of a number |
| The same words in a second source hid an "I think" in the first | Fixed: every place is shown with its own sentence, and a quote is judged by the kind of source it is offered as |
| A challenged claim survived by moving between a statement and the answer | Fixed for the same words, in both directions. Reworded copies are not recognized |
| `verify` accepted a deleted packet file, duplicate keys and impossible call times | Fixed |
| Warning counts in the summary covered only the answer's own text | Fixed: they cover everything the answer rests on |
| Honest corrections and one-word quotes of a whole document were rejected | Fixed |
| A reported model name that differed from the requested one was not shown in summaries | Fixed: shown at the top of the report and in summaries |
| Control characters appeared raw in the Markdown of failed runs | Fixed: shown as codes |
| A participant's program can read unrelated files of the same user | **Remains.** Peer replies of the current run can no longer be read before the seal, but this program provides no file-system isolation for local CLIs |

What remains by design:

- Local CLIs are inside the trust boundary. See the [threat model](threat-model.md).
- Free prose can still claim agreement or certainty. The computed positions, floors and standing challenges are printed beside it.
- The program cannot tell whether a statement follows from its quote.

## Third Codex pass (focused re-test of its own findings)

Verdict: **do not accept against the full brief**, for the third time. The requirement verdicts did not move: 3 met (cross-review and replies, general prose with optional calculation, the MCP surface), 6 partly met, 1 not met (faithful, traceable synthesis).

Of the ten findings of its second pass, Codex judged 1 fixed (control characters in failed-run Markdown), 7 mitigated and 2 unchanged (local programs can read the user's files and can cooperate outside the engine; a provider that ignores its deadline keeps running, and its retry can overlap it).

What it showed on this build, each with an executed reproduction:

- **A dropped operator.** The source says `<5 mW is permitted.` Both participants read it correctly; the synthesizer answered `5 mW is permitted.` and quoted the sentence without `<`. Documented, no clipped or altered quote, no number warning, verified. *Fixed after this pass:* comparison, approximation, percent, currency and sign symbols now count when the program decides whether a quote covers its sentence, so this quote is shown with its whole source sentence and counted as clipped. No fourth Codex pass was run to confirm it.
- **A challenged sentence inside a longer answer.** A retracted sentence returning as the whole answer brings its challenge back; "Yes." in front of the same sentence does not. Not fixed.
- **A bare number matching any unit.** "We are in room 5" makes "5 MW" count as occurring in the input for the summary, although the finding still flags it against its own quotes. An invented "voted 2 to 0" passes when 2 and 0 occur anywhere. Not fixed.
- **Verification.** Ten of its twelve earlier mutations are now refused. A wall time of 9,999,999 s, call start times in an impossible order, and an invented extra attempt on a failed run still pass. Not fixed.
- **Corrections of case, sign, decimal or inequality** in a rebuttal are still rejected as unchanged, because those differences are ignored when the program compares wordings. Not fixed.

Three passes each found new variants of the same thing: a synthesizer that writes something other than what its sources and participants say. The mechanical checks narrow that and make more of it visible; they do not close it.

## Open points

- The inherent limits: a statement need not follow from its quote, the clerk can mistake a belief for an event, and free prose can claim agreement or certainty.
- Local model CLIs are not isolated from the user's files, and a provider that ignores its deadline can go on running.
- A retracted or hedged claim that lives on in other words does not keep its challenge; only the same words do, as a statement or as the answer. See [the protocol](protocol.md#when-a-challenge-is-settled).
- The remaining gaps are in [limitations.md](limitations.md).

## Privacy and publication

Examples, tests and documentation use invented material only. `scripts/audit_release.py` searches the public files for home directories, email addresses, key-shaped strings and examples that are not marked synthetic. It is a heuristic and does not replace reading the changes. Runs, environment files and private material are ignored by Git.

The changes for 0.2.0 were left uncommitted in the working tree for the owner to inspect. No AI committed, pushed or published anything.
