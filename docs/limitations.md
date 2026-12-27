# Limitations

## What has not been shown

- No benchmark or study shows that this leads to better decisions or fewer errors than asking one model.
- It has not been used on a real personal case during development. Live runs used invented material.
- The Gemini adapter has never met the real CLI, and the HTTP adapters have never met a real API.

## What the rules do not catch

> **Whether a statement follows from its quote is never checked.** In an acceptance test, an answer that contradicted its only source was accepted as documented, because the model quoted from after the negation. This is still accepted today. The report prints the whole sentence next to such a quote, and under the answer it counts clipped and altered quotes in everything the answer rests on. Only a reader can notice the contradiction.

- **Truth.** A source can be wrong. The program does not know.
- **A misread input.** If the clerk lists a belief of yours as an event, the floor of everything built on it looks firmer than it is. The program only makes sure that a document's words are not listed as yours, or yours as a document's. Check section A1 of the report.
- **Weak or irrelevant support.** An inference may rest on nothing but a belief or an assumption. The floor shows this; the label does not. Whether what it cites is relevant is not checked.
- **Claims about consensus.** The answer, disagreements, dissents and suggestions are the synthesizer's own prose. It can write that "the majority agreed" when nobody did, or sound certain without reason. Compare it with the final positions, the weakest support and the standing challenges under the answer, which are computed.
- **Invented numbers.** They are listed next to the text, not removed. The list can also contain harmless items, such as a version number or "24/7". Numbers written as words ("ninety percent") are not detected, challenges and replies are not scanned, and a number from the input can be attached to the wrong thing.
- **A retracted claim in other words.** A claim that was retracted or hedged but stands elsewhere word for word, as another statement or as the participant's answer, keeps its challenge. If the participant says the same thing in new words, the challenge stays settled: the program compares wording, not meaning.
- **Severity.** Only `significant` and `critical` challenges force a reply or a contested mark. A participant that calls a serious problem a note avoids both.

## Independence

- First readings are isolated in this program. Models can still share training data and blind spots, so agreement is not confirmation.
- The clerk and synthesizer use the providers of two participants. The synthesizer weighs a reading that came from the same model.
- **Model CLIs are not isolated from your files.** They run as you, and this program does not sandbox them. A stage's replies are kept off the disk until it is over, so a peer's current reply cannot be read there. Everything else you can read, earlier runs included, a CLI could read too. It is trusted not to.
- Everyone works from one ledger, so a slip by the clerk can influence all of them.

## Running it

- A run takes minutes and makes at least 8 model calls with one review round, each carrying your whole input. With the CLIs this counts against your plan.
- The limit is about 600 KB of text per request. It is counted in bytes, not in tokens, so a model with a small context window can refuse text that passes here.
- Unfinished runs are not resumed. They are cancelled when the agent closes the server.
- A provider that ignores its deadline is abandoned. You get your answer or failure in time, but the provider itself may go on running in the background.
- A retried call may have been processed by the provider the first time.
- Killing the server with `SIGKILL` can leave a model CLI running, as can a CLI that starts a process in a session of its own.
- Model CLIs change. An update can remove a flag the adapter needs, and the provider is then reported as unavailable.
- Tests were run on macOS. File permissions and process handling on Windows are untested.

## Verification

- It shows consistency, not authenticity. See [the protocol](protocol.md#verification).
- It uses the installed code, so an upgrade can stop older runs from replaying. There is no versioned replay, and 0.1 runs are not readable.
- Token counts and model names are recorded, not re-derived. Times are only checked to fit within the run.
- Runs are neither signed nor encrypted.

## Calculations

They are available through packets and the Python interface only. They check arithmetic and units, not estimates, missing costs or the same cost under two names. A participant has to copy a result exactly; a rounded value is rejected.
