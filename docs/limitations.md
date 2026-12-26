# Limitations

## What has not been shown

- No benchmark or study shows that this leads to better decisions or fewer errors than asking one model.
- It has not been used on a real personal case during development. Live runs used invented material.
- The Gemini adapter has never met the real CLI, and the HTTP adapters have never met a real API.

## What the rules do not catch

- **Truth and meaning.** A quote proves that words occur. Whether the statement follows from them is not checked.
- **A misread input.** If the clerk lists a belief as an event, it can support inferences, and the floor will look firmer than it is. This is the most consequential mistake to look for. It is visible in section A1 of the report.
- **A mislabelled finding below evidence level.** The program requires an inference to be grounded somewhere. It does not check that the grounding is relevant.
- **Numbers in inferences.** Digits in a finding labelled inference or weaker are not checked, and the answer may repeat them. Such a number may occur nowhere in the input, even though the report says the answer's numbers do.
- **Numbers in the wrong place.** A number from the input can be attached to the wrong thing. Numbers written as words are not checked at all.
- **A one-sided summary.** Disagreements, dissents and suggestions are the synthesizer's own words. The list of standing challenges is computed; compare the two.
- **Severity.** Only `significant` and `critical` challenges force a reply or a contested mark. A participant that calls a serious problem a note avoids both.

## Independence

- First readings are isolated in this program. Models can still share training data and blind spots, so agreement is not confirmation.
- The clerk and synthesizer use the providers of two participants. The synthesizer weighs a reading that came from the same model.
- Everyone works from one ledger, so a slip by the clerk can influence all of them.

## Running it

- A run takes minutes and makes at least 8 model calls with one review round, each carrying your whole input. With the CLIs this counts against your plan.
- The limit is about 600 KB of text per request. It is counted in bytes, not in tokens, so a model with a small context window can refuse text that passes here.
- Unfinished runs are not resumed. They are cancelled when the agent closes the server.
- A retried call may have been processed by the provider the first time.
- Killing the server with `SIGKILL` can leave a model CLI running, as can a CLI that starts a process in a session of its own.
- Model CLIs change. An update can remove a flag the adapter needs, and the provider is then reported as unavailable.
- Tests were run on macOS. File permissions and process handling on Windows are untested.

## Verification

- It shows consistency, not authenticity. See [the protocol](protocol.md#verification).
- It uses the installed code, so an upgrade can stop older runs from replaying. There is no versioned replay, and 0.1 runs are not readable.
- Runs are neither signed nor encrypted.

## Calculations

They are available through packets and the Python interface only. They check arithmetic and units, not estimates, missing costs or the same cost under two names. A participant has to copy a result exactly; a rounded value is rejected.
