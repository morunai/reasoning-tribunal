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

- **Challenge settlement**, defeated in three ways. Settlement now depends on moving from asserted to hedged. A retracted claim that returns as another statement keeps its challenge, a withdrawn answer that returns does too, and unchallenged statements can no longer be reworded freely.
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

> **PENDING, to be filled in by the maintainer:** the verdict on the fixed build, the state of the ten requirements, and new findings.

## Open points

- The three inherent limits above.
- A retracted claim that returns in other words does not bring its challenge back; only a word-for-word return does, as a statement or as the answer. See [the protocol](protocol.md#when-a-challenge-is-settled).
- The remaining gaps are in [limitations.md](limitations.md).

## Privacy and publication

Examples, tests and documentation use invented material only. `scripts/audit_release.py` searches the public files for home directories, email addresses, key-shaped strings and examples that are not marked synthetic. It is a heuristic and does not replace reading the changes. Runs, environment files and private material are ignored by Git.

The changes for 0.2.0 were left uncommitted in the working tree for the owner to inspect. No AI committed, pushed or published anything.
