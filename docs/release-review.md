# Release review: 0.2.0

A record of what independent review found in this version. Test results and live runs are in [validation.md](validation.md).

## What changed since 0.1

0.1 needed a hand-written evidence packet, sent it to two assessors, a reviewer and a synthesizer, and expected a choice between listed alternatives. 0.2 takes a plain question and text over MCP, builds the ledger itself, lets all participants review and answer each other, and computes what each finding rests on. Packets remain as an input format. The old engine, its configuration file and the `--online`, `--config` and `--runs` options are gone, and runs made with 0.1 cannot be read.

## First adversarial review

Reviewers who did not write the code tried to get speculation past the rules and to break the engine. They found serious problems. Each was fixed and has a regression test.

| Problem | What the code does now |
|---|---|
| The final answer was not validated | It must cite findings, and its numbers are checked ([with a gap](protocol.md#v2-numbers)) |
| Quoting your belief was enough to pass it off as a reported event | A quote inside a passage listed as a belief grounds nothing |
| A cosmetic revision made a challenge disappear | A serious challenge is settled only by retraction or a weaker status |
| An inference could hide its lack of support behind several steps | The whole chain is followed down |
| Participants citing each other in a circle crashed the engine | Rebuttals cite only their author's own material; circles are rejected |
| The parser of CLI output could miss that a tool had been used | An unreadable event fails the call, and any tool use discards the reply |

## Second adversarial review

> **Pending. To be filled in by the maintainer:** who reviewed, what was tried, what was found, what was changed, and what was left open.

## Open points

- A number invented in an inference can reach the answer. Details are in [the protocol](protocol.md#v2-numbers).
- The clerk's classification cannot be verified by the program.
- The remaining gaps are in [limitations.md](limitations.md).

## Privacy and publication

Examples, tests and documentation use invented material only. `scripts/audit_release.py` searches the public files for home directories, email addresses, key-shaped strings and examples that are not marked synthetic. It is a heuristic and does not replace reading the changes. Runs, environment files and private material are ignored by Git.

The changes for 0.2.0 were left uncommitted in the working tree for the owner to inspect. No AI committed, pushed or published anything.
