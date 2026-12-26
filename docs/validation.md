# Local validation record

Release: 0.1.0. Validation performed on macOS with native POSIX file permissions. No live API credentials or model calls were used. Hosted CI is configured but has not been run as part of local setup.

| Check | Result |
|---|---|
| Python 3.12.13 test suite | 84 passed |
| Python 3.13.9 test suite | 84 passed |
| Python 3.14.7 test suite | 84 passed |
| Ruff lint | Passed |
| Ruff formatting | Passed |
| Full offline demonstration and replay | Passed: 16 evidence entries, 20 calculations (counts asserted), fixture B/C choices, inconclusive final output |
| Example expected JSON and normalized Markdown | Matched |
| Wheel/source distribution build | Passed |
| Installed wheel, isolated environment | Packet validation, offline run and artifact verification passed |
| Public source hygiene | Passed heuristic scan and manual review; examples are synthetic |
| Wheel/source archive inventory | Inspected for local-only paths, symlinks, credential patterns and absolute home paths |

Tests verify invariants and failure behavior, not recommendation quality. Counts are not performance measurements or evidence that multi-model reasoning is more accurate. The source scanner is heuristic. Package/environment installation may require network access; the installed offline workflow itself does not.

Reproduction commands are in [the release review](release-review.md) and the root README. Random run IDs and timestamps intentionally vary. No real model responses or private input artifacts are included in expected outputs.
