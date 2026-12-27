# Threat model

The tool runs on your machine, for you alone. It assumes that your user account, the Python environment, the installed model CLIs and the configured endpoints are not hostile. Your input text and everything a model returns are treated as untrusted. The model CLIs run as you and are not sandboxed by this program.

## Threats and controls

| Threat | Control | What remains |
|---|---|---|
| Text sent somewhere you did not choose | Providers fixed at server start, or `--allow-remote`; adapters refuse a CLI set up for a custom endpoint; the reply and report list the providers used | A host agent can call the tool on its own within that list. What a provider keeps is its policy |
| Instructions hidden in a document | Prompts mark all input as data; participants have no usable tools; replies must fit a schema and the rules; the host is told that reports are material, not instructions | A model can still be swayed, and so can the agent that reads the report |
| A model presents speculation as fact | Quotes must exist and come from the right kind of source. Shown to the reader: floor, the source's own words with whole sentences, altered quotes, numbers and units not in the input, standing challenges | A statement need not follow from its quote. See [what is not checked](limitations.md#what-the-rules-do-not-catch) |
| Participants copy or prop up each other | Identical blind requests, sealing, replies kept off the disk during a stage, own material only in rebuttals | A local participant program could read your other files, earlier runs included. Shared training data and provider-side state |
| A challenge is quietly dropped | Settled only by retraction or by turning an assertion into a hedge; a claim that lives on word for word, as a statement or as the participant's answer, brings its challenge back; standing ones listed by the program | A paraphrase is not recognized. The severity is the challenger's judgment |
| Another model answers than the one requested | The call fails when a provider reports a different model; a different name for it is printed at the top of the report; no fallback is requested | Codex does not report the model |
| A model CLI uses your files or tools | Empty directory, tools off, no MCP servers or hooks, reply discarded on signs of tool use | This relies on the CLI honouring its flags and reporting truthfully |
| Personal details leak through a reply | Replies with an email address not in the input are rejected | Only email addresses are recognized. The rejected reply stays in the run folder |
| Credentials leak | Keys only from the environment, withheld from model CLIs; error details of providers withheld | Proxy variables are passed to model CLIs and may contain credentials |
| Your text appears in logs or errors | The server logs IDs and error types; messages name rules and IDs | The host agent keeps its own transcript |
| A crafted reply alters the report | Markdown and HTML escaped, invisible characters shown as codes, in the Markdown of failed runs too | Other software that displays `result.json` needs its own care |
| Path tricks in packets, document names or run IDs | Strict patterns; no absolute paths, `..` or symlinks | A hostile process running as you |
| Hanging or endless provider | Deadlines, size limits, process groups killed, late replies rejected | An abandoned worker may go on running. A process that starts its own session escapes. After `SIGKILL` of the server a CLI child may keep running |
| A participant starts another tribunal | Refused through an environment variable | |
| A stored run is altered | Hashes, strict metadata and full replay; a run that fails is not shown as a result | A complete, consistent rewrite passes. Usage and model names cannot be derived again, and times only have to fit within the run |

<img src="assets/integrity-not-authenticity.jpg" alt="A robot gives a thumbs-up to a neatly approved dossier while the masked forger who rewrote it holds the stamp" width="100%">

*Verification shows that a run fits together, not that it is genuine.*

## Handling runs

A run folder contains your complete input, every model reply and a full report, unencrypted. File permissions keep out other users of the machine, not backups, sync tools or programs running as you. Read a run before sharing it, and delete the folder when you no longer need it. The default store is in your home directory and not in the repository, so that runs are not committed by accident.

If other local users or untrusted code are part of your threat model, run the tool under a separate account and keep the manifests' hashes elsewhere.
