# Evidence model

How the tribunal keeps track of where a claim comes from: the premises found in your input, the status of each statement, quotes, and the computed trace. The second half covers the optional packets and calculations. You need none of this to use the tool; it helps when reading a report closely.

## Premises and the ledger

Each participant lists by itself, in its blind first reading, what your input contains, and sorts each passage into a kind. These entries are its **premises**, named `claude.C1`, `codex.C1` and so on. After the first readings are sealed the program puts all of them side by side in the **ledger**. No model writes or edits it.

The kind decides how firm a conclusion resting on a passage can look.

| Kind | Meaning | Must quote | Counts as (floor) |
|---|---|---|---|
| `document_statement` | A statement in a supplied document | a document | `documented` |
| `reported_event` | You say something happened or is the case | your own text | `user_reported` |
| `constraint` | A limit you say applies | your own text | `user_reported` |
| `stated_value` | A preference, priority, fear or wish | your own text | `value_judgment` |
| `stated_belief` | Your own interpretation, including what others think or intend | your own text | `belief` |
| `implied_assumption` | Something your reasoning needs but never says | nothing | `assumption` |
| `open_question` | Something you say you do not know | nothing; a quote, if given, must be your own text | `unresolved` |

"He went out to fix the gate" is an event. "He resents me" is a belief, and stays one however often it is quoted.

The program rejects a document's sentence listed as your own report. It cannot tell an event from a belief.

### When readers disagree

If two participants quote a common stretch of the same source and class it differently, the report lists the passage under "Passages they read differently" and in section A1. **The weaker reading counts** wherever the passage is relied on, also in claims by the participant who read it more firmly. Suppose claude lists "he left early because he is tired of me" as an event and codex lists it as a belief. Then every claim that quotes the passage has a floor of `belief` or lower.

This check has three holes:

- If only one participant quotes a passage, nobody contradicts its reading. The same goes if all of them read it too firmly.
- Only quotes are compared. Premises that quote different sentences are not connected, however similar they are.
- One premise that quotes a long passage as a belief lowers everything that quotes any part of it, reports of events included.

So check section A1 of the report. It prints every premise with its quotes.

### Who raised a challenge

In the review each participant is told which reading is its own and asked to examine the others. If it challenges its own reading all the same, the challenge is marked `self_directed`. That is self-criticism, not an objection by somebody else, so do not count it as one. It still stands against the claim until it is settled.

## Statuses

Every statement and finding has one status, chosen by the model that wrote it. The first two are only accepted with a matching quote.

| Status | Meaning |
|---|---|
| `documented` | Quotes a supplied document |
| `user_reported` | Quotes your question or context |
| `inference` | Reasoned from something cited: the input, a premise, the framing or a calculation. It may be about a belief |
| `speculation` | Possible, without adequate support |
| `value_judgment` | Depends on what someone wants |
| `unresolved` | Cannot be settled from the input |

**`documented` means that the quoted words are in the document, and nothing more.** The document may be wrong, and the statement may not follow from the quote. It can even say the opposite: the program accepts "the system is safe" with a quote cut out of "It is not the case that the system is safe".

## Quotes

The program finds each quote in the frozen input and records the source and line. Matching ignores case, whitespace and typographic quotes and dashes, but the report prints the source's own words, at every place they occur. If the model typed something different, such as "5 MW" for "5 mW", both versions are shown and the quote is marked as altered. When the quote is only part of a sentence, the report prints the whole sentence first and then the part the model quoted, so a dropped "not" is visible to a reader who looks. The exact conditions are in [the protocol](protocol.md#v1-quotes).

## Trace and floor

A finding's **trace** is everything it rests on, followed down through every reference. Its **floor** is the weakest thing in the trace. From strongest to weakest:

1. `documented`
2. `user_reported`
3. `inference`
4. `argument`: an answer or challenge cited as if it were support
5. `value_judgment`
6. `belief`
7. `assumption`, including the way the question is posed
8. `speculation`
9. `unresolved`

A quote that overlaps a passage that any participant classed as something weaker brings that premise into the trace. A calculation is as weak as its weakest input.

The floor is a warning, not a score. A sound finding that cites one guess among five solid items still has the floor `speculation`. The report names the item and whose reading it is, so you can judge whether it matters.

## Evidence packets

A packet is a JSON, YAML or Markdown file (with YAML front matter) in which you classify the evidence yourself. `tribunal run` accepts a packet file or a directory containing one. It is the only command-line route to the calculation engine; `ask` and the MCP tools have no argument for calculations. The canonical example is [`examples/queue-migration/packet.json`](../examples/queue-migration/packet.json).

The original packet file is kept in the run, and verification repeats its conversion. A packet becomes an ordinary inquiry: sources become documents, evidence becomes a supplied ledger that every participant sees in its first reading, numeric evidence becomes calculation inputs, and the alternatives are appended to the question. Participants are not limited to those alternatives, and may add premises that your classification lacks or gets wrong; the weaker reading counts here too.

| Packet kind | Becomes | May hold a number |
|---|---|---|
| `source_fact` | `document_statement` | yes; the value must appear in a cited excerpt |
| `supplied_claim` | `document_statement` with a locator, else `stated_belief` | yes |
| `assumption` | `implied_assumption` | yes |
| `unknown` | `open_question` | no |
| `preference` | `stated_value` | no |
| `constraint` | `constraint` | yes |

A `source_fact` needs a locator: source, line range and an excerpt found in those lines. Changing `900` to `9000` while the excerpt still says 900 fails:

<img src="assets/source-fact-mismatch.jpg" alt="Terminal: a packet value is changed from 900 to 9000 and tribunal validate reports that the source-fact value for E_legacy_host is not found in its excerpts, exit code 1" width="100%">

IDs must be unique, source lineage may not form a cycle, source paths must stay inside the packet's directory, and symlinks are refused. A file may take 1 MB and all files together 8 MB, though the 600 KB limit on a request is usually reached first. A packet that becomes a ledger can hold at most 80 evidence entries.

## Calculations

A calculation names an operation (`add`, `subtract`, `multiply`, `divide`), its inputs and the expected unit:

```json
{
  "id": "K_managed_transition",
  "description": "Synthetic migration labor cost",
  "operation": "multiply",
  "inputs": ["E_managed_migration", "E_rate"],
  "unit": "USD"
}
```

With the invented inputs `160 hour` and `75 USD*hour^-1` the result is `12000 USD`. That the multiplication is right says nothing about whether the migration takes 160 hours.

- Arithmetic uses decimals with 28 significant digits. Nothing is evaluated as code.
- Units are symbols with whole powers, such as `USD*month^-1`, or `1` for none. Adding different units fails. Nothing is converted.
- Unknown inputs, cycles, division by zero and a wrong expected unit fail.
- `additive: true` on an addition rejects a component counted twice, including inside a subtotal. It does not notice the same cost under two IDs.
- Results go to every participant with the kinds of their inputs.

Arithmetic by code makes it cheap to test an assumption: change a number and validate again. In the invented example the managed queue costs less in the first year only while migration stays under 184 hours:

<img src="assets/migration-sensitivity.jpg" alt="Chart with Vietnamese labels: first-year cost of the managed queue rises with assumed migration hours and crosses the legacy system's 27,000 USD at 184 hours" width="100%">
