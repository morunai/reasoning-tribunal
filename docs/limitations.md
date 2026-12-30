# Limitations

## What has not been shown

- **It is not established that this reasons better than one model.** The [benchmark harness](benchmark.md) exists to compare them. The [one comparison so far](../README.md#did-it-actually-work) covered one case with one run per method, and its AI reviewer was not blind. It couldn't establish a benefit, and it describes one case, not the tool in general.
- **Nobody has shown that more scrutiny leads to better decisions.** A [pilot study](decision-study.md) with two cases and one run per method was negative for the multi-agent method. All its models, the assessors included, were of one family, and blinding was imperfect. It establishes nothing general.
- All published runs used invented material. What was run on private material is not published, so nobody else can check it.
- The Gemini adapter has never met the real CLI, and the HTTP adapters have never met a real API.

## What no rule checks

> **Whether a statement follows from its quote is never checked.** In an acceptance test, an answer that contradicted its only source was accepted as documented, because the model quoted from after the negation. The rules would still accept it today. The report prints the whole sentence next to such a quote, and under the answer it counts clipped and altered quotes in everything the answer rests on. The auditor may notice the contradiction; only you can be sure.

- **Truth.** A source can be wrong. The program does not know.
- **A withdrawn claim in other words.** The program recognizes a claim that comes back only if the whole text is the same, apart from case, spacing and punctuation. This holds for challenges, which stay settled if the claim lives on in new words, and for the synthesis. A paraphrase, or the same sentence inside a longer text, is left to the auditor.
- **The auditor's judgment.** The auditor is a fallible model, and by default it is the same provider and model as the second participant. It may overlook a problem, share the synthesizer's blind spot, spare its own participant's claims or object without reason. `audited` means that no serious objection of this model stands. It does not mean that the synthesis is faithful.
- **A hedge in name only.** A participant can settle a serious challenge by changing a statement's label from `inference` to `speculation` and leaving its words as they were. The report shows the change, and the floor sinks with the label.
- **A misread input.** A participant can list a belief of yours as an event. The program notices only if a peer quotes the same passage and classes it differently. If nobody else quotes it, or all make the same mistake, the floor of everything built on it looks firmer than it is. Check section A1 of the report.
- **One broad premise lowers many floors.** The weaker reading counts wherever quotes overlap. If one participant quotes a long passage as a belief, every claim that quotes any part of it gets a floor of `belief` or lower, plain reports of events included.
- **Free prose.** Findings, dissents, the answer and the suggestions are the synthesizer's own words. It is told not to say who agrees with what, but nothing prevents it. Compare its text with "What the participants hold", which the program takes from the record.
- **Severity.** Only `significant` and `critical` count as serious. The participant or auditor who raises a point chooses the severity, so calling a serious problem a note avoids a required reply, a contested mark or a correction.
- **Weak or irrelevant support.** An inference may rest on nothing but a belief or an assumption. The floor shows this; the label does not. Whether what it cites is relevant is not checked.
- **Invented numbers.** They are listed next to the text, not removed. The list can also contain harmless items, such as a version number or "24/7". Numbers written as words ("ninety percent") are not detected; challenges, replies and objections are not scanned; and a number from the input can be attached to the wrong thing. "Room 5" in the input is enough for "5 MW" to count as present, except next to a finding that claims to quote it.

**A point can be lost with a rejected reply.** If a review or an audit is rejected for a formal error, its valid serious challenges and its valid objections are kept even if the next attempt leaves them out. A point that is itself invalid, for example because its quote or reference does not exist, is lost unless the next attempt repeats it correctly. It can then be read only in the raw reply in `calls/`.

## Independence

- **Each reviewer knows which reading is its own.** It needs to, in order to examine the others, but it may go easier on itself or harder on them. Nobody has measured whether telling it makes the challenges better. A self-directed challenge is marked, not prevented.
- **The models are not statistically independent.** Requests are isolated: no participant is shown another's reading before all are sealed. Models can still share training data and blind spots, so agreement is not confirmation.
- The synthesizer and the auditor use the providers of two participants. Each weighs a reading that came from its own model. Naming the same provider and model twice makes the auditor check its own text; the report says so.
- **Model CLIs are not isolated from your files.** They run as you, and this program does not sandbox them. A stage's replies are kept off the disk until it is over, so a peer's current reply cannot be read there. Everything else you can read, earlier runs included, a CLI could read too. It is trusted not to.

## Running it

- **Your text goes to every participating provider, many times.** Each call carries your whole input. From the review on, each provider also receives what the other providers' models wrote about it.
- A run takes minutes. With two participants and one review round it makes 8 model calls, 10 if the synthesis is corrected, and more if replies are rejected. With the CLIs this counts against your plan.
- **Reports are long.** In a live run a 3 KB input led to a report of about 170,000 characters.
- The limit is about 600 KB of text per request, replies of earlier stages included. It is counted in bytes, not in tokens, so a model with a small context window can refuse text that passes here.
- Unfinished runs are not resumed. They are cancelled when the agent closes the server.
- A provider that ignores its deadline is abandoned. You get your answer or failure in time, but the provider itself may go on running in the background, where it could read what the run writes to the disk.
- A retried call may have been processed by the provider the first time.
- Killing the server or a benchmark with `SIGKILL` can leave a model CLI running, as can a CLI that starts a process in a session of its own.
- The benchmark checks once, at the start, that its folders are outside a Git work tree. Running `git init` around them later is not noticed.
- Model CLIs change. An update can remove a flag the adapter needs, and the provider is then reported as unavailable.
- Tests were run on macOS. File permissions and process handling on Windows are untested.

## Dashboard and result bundle

- **A reference that opens proves only that its target exists**, not that the target supports the claim. The links of a hypothesis carry a review, but the reviewer can be a model too, and links of a decision carry none.
- Hypotheses, decisions and reader reports are written by models after the run. The [dashboard](dashboard.md) marks them as such; it cannot tell whether they are right.
- `pnpm check:public` cannot read text in pictures or recognise a name that is not on its list. The hosted workflow runs it without a list.
- A bundle holds your full input, unencrypted. The page keeps it in memory only, but other software under your account can read the file.
- The dashboard was tested in Chromium on macOS. No test with a screen reader is recorded.

## Verification

- It shows consistency, not authenticity. See [the protocol](protocol.md#verification).
- It uses the installed code, so an upgrade can stop older runs from replaying. There is no versioned replay, and 0.1 runs are not readable.
- Token counts and model names are recorded, not re-derived. Times are only checked to fit within the run.
- Runs are neither signed nor encrypted.

## Calculations

They are available through packets and the Python interface only. They check arithmetic and units, not estimates, missing costs or the same cost under two names. A participant has to copy a result exactly; a rounded value is rejected.
