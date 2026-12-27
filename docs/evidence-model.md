# Evidence model

How the tribunal keeps track of where a claim comes from: the ledger of your input, the status of each statement, quotes, and the computed trace. The second half covers the optional packets and calculations. You need none of this to use the tool; it helps when reading a report closely.

## The ledger

The clerk lists what your input contains and sorts each passage into a kind. The kind decides how firm a conclusion resting on it can look.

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

The program rejects a document's sentence listed as your own report. It cannot detect other mistakes, above all a belief listed as an event, and everything computed later inherits the mistake. Participants see your raw text next to the ledger and are told that the text wins. The report prints the ledger in section A1 so you can check it.

## Statuses

Every statement and finding has one status, chosen by the model that wrote it. The first two are only accepted with a matching quote.

| Status | Meaning |
|---|---|
| `documented` | Quotes a supplied document |
| `user_reported` | Quotes your question or context |
| `inference` | Reasoned from something cited in the input, the ledger, the framing or a calculation. It may be about a belief |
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

A quote that overlaps a passage listed as a belief brings that belief into the trace. A calculation is as weak as its weakest input.

The floor is a warning, not a score. A sound finding that cites one guess among five solid items still has the floor `speculation`. The report names the item, so you can judge whether it matters.

## Evidence packets

A packet is a JSON, YAML or Markdown file (with YAML front matter) in which you classify the evidence yourself. `tribunal run` accepts a packet file or a directory containing one. It is the only command-line route to the calculation engine; `ask` and the MCP tools have no argument for calculations. The canonical example is [`examples/queue-migration/packet.json`](../examples/queue-migration/packet.json).

The original packet file is kept in the run, and verification repeats its conversion. A packet becomes an ordinary inquiry: sources become documents, evidence becomes the ledger (so there is no clerk call), numeric evidence becomes calculation inputs, and the alternatives are appended to the question. Participants are not limited to those alternatives.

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
