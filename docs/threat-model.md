# Threat model

The tool runs on your machine, for you alone. It assumes that your user account, the Python environment, the installed model CLIs and the configured endpoints are not hostile. Your input text and everything a model returns are treated as untrusted. The model CLIs run as you and are not sandboxed by this program. They send your text to their vendors: running the program locally does not make the inference local.

## Threats and controls

| Threat | Control | What remains |
|---|---|---|
| Text sent somewhere you did not choose | Providers fixed at server start, or `--allow-remote`; adapters refuse a CLI set up for a custom endpoint; the reply and report list the providers used; the benchmark needs an approval that matches the exact plan | A host agent can call the tool on its own within that list. From the review on, each provider also gets what the others' models wrote about your text. What a provider keeps is its policy |
| Instructions hidden in a document | Prompts mark all input as data; participants have no usable tools; replies must fit a schema and the rules; the host is told that reports are material, not instructions | A model can still be swayed, and so can the agent that reads the report |
| One model's reading of your input steers all the others | Every participant reads the raw input itself; no request holds another model's interpretation before the seal; differing readings are kept side by side and the weaker one counts | Models can share the same bias. A difference is noticed only where participants quote the same passage |
| A model presents speculation as fact | Quotes must exist and come from the right kind of source. Shown to the reader: floor, the source's own words with whole sentences, altered quotes, numbers and units not in the input, standing challenges | A statement need not follow from its quote. See [what is not checked](limitations.md#what-no-rule-checks) |
| Participants copy or prop up each other | Identical blind requests, sealing, replies kept off the disk during a stage, own material only in rebuttals | A local participant program could read your other files, earlier runs included. Shared training data and provider-side state |
| The synthesis misrepresents the participants | Positions, agreements and disagreements are taken from the record and printed first; a second model audits the text; its standing objections are printed under the answer | The auditor is a model, by default from a participant's provider. It can miss things or object wrongly. Findings and dissents are free prose |
| A challenge or an objection is quietly dropped | Settled only by retraction or by turning an assertion into a hedge; a claim that lives on word for word, as a statement or as the participant's answer, brings its challenge back; standing ones listed by the program; valid points in rejected replies of reviewers and the auditor are kept | A paraphrase is not recognized by the program, only perhaps by the auditor. Changing a label to a hedge is enough to settle. An invalid point in a rejected reply is lost if it is not repeated. The severity is the challenger's or auditor's judgment |
| Another model answers than the one requested | The call fails when a provider reports a different model; a different name for it is printed at the top of the report; no fallback is requested | Codex does not report the model |
| A model CLI uses your files or tools | Empty directory, tools off, no MCP servers or hooks, reply discarded on signs of tool use | This relies on the CLI honouring its flags and reporting truthfully |
| Personal details leak through a reply | Replies with an email address not in the input are rejected | Only email addresses are recognized. The rejected reply stays in the run folder |
| Credentials leak | Keys only from the environment, withheld from model CLIs; error details of providers withheld | Proxy variables are passed to model CLIs and may contain credentials |
| Your text appears in logs or errors | The server logs IDs and error types; messages name rules and IDs | The host agent keeps its own transcript |
| A crafted reply alters the report | Markdown and HTML escaped, invisible characters shown as codes, in the Markdown of failed runs too | Other software that displays `result.json` needs its own care |
| Path tricks in packets, document names or run IDs | Strict patterns; no absolute paths, `..` or symlinks | A hostile process running as you |
| Hanging or endless provider | Deadlines, size limits, process groups killed, late replies rejected | An abandoned worker may go on running and could still read the disk, where later stages of the run are being written. A process that starts its own session escapes. After `SIGKILL` of the server a CLI child may keep running |
| A participant starts another tribunal | Refused through an environment variable | |
| Private benchmark material ends up in a repository or goes out unseen | Case and output folders are refused inside a Git work tree; `--freeze-only` shows what would be sent; names can be replaced first; files are readable by you only | The Git check is made once, at the start. The search for leftover names is incomplete. See [the benchmark's notes on privacy](benchmark.md#privacy-and-consent) |
| A stored run is altered | Hashes, strict metadata and full replay; a run that fails is not shown as a result | A complete, consistent rewrite passes. Usage and model names cannot be derived again, and times only have to fit within the run |

<img src="assets/integrity-not-authenticity.jpg" alt="A robot gives a thumbs-up to a neatly approved dossier while the masked forger who rewrote it holds the stamp" width="100%">

*Verification shows that a run fits together, not that it is genuine.*

## Handling runs

A run folder contains your complete input, every model reply and a full report, unencrypted. File permissions keep out other users of the machine, not backups, sync tools or programs running as you. Read a run before sharing it, and delete the folder when you no longer need it. The default store is in your home directory and not in the repository, so that runs are not committed by accident.

If other local users or untrusted code are part of your threat model, run the tool under a separate account and keep the manifests' hashes elsewhere.
