# Benchmark: does the tribunal add anything?

`tribunal benchmark` puts one case to a language model in several ways and collects the results for you to score. It exists to answer one question: does the full tribunal reason better than simpler uses of the same models, or does it only write a longer report?

The program runs the comparison, keeps the competitors apart and records what each one cost. **It never says which one is better.** That is your judgment, made with a rubric that was fixed before any result existed.

## What is compared

Each way of asking is called an arm. With the default participants, Claude and Codex:

| Arm | What happens | Model calls |
|---|---|---|
| **A** | Claude alone, asked once | 1 |
| **B** | Codex alone, asked once | 1 |
| **E-claude**, **E-codex** | One model alone, criticizing and revising its own draft three times | 7 each |
| **C** | The tribunal without review: both models read the case independently, one of them consolidates, the other audits the consolidation | 4, at most 6 |
| **D** | The full tribunal: independent readings, one round of mutual challenge and reply, then consolidation and audit | 8, at most 10 |

In C and D the first participant's model also consolidates (the synthesizer) and the second's also audits. The higher numbers apply when the audit objects and the consolidation is corrected once.

What the pairs can tell you:

- **D against A and B**: is the tribunal better than simply asking?
- **D against C**: does the mutual challenge add anything to independent readings?
- **D against E**: does a second model add anything, or would the same effort by one model do? Without E, "more models" and "more computation" could not be told apart.

To keep the comparison fair:

- The input is frozen once. Every arm reads that copy, and its hash is checked before each arm.
- No arm receives another arm's output. Arms run one after another, all single-model arms first, so none of them runs while a tribunal report exists on disk. C and D each get a new server process and run through the same MCP tools an agent would use.
- A, B and the first draft of E get the same instructions, which state the tribunal's task in prose: separate reports from interpretation, challenge the premises, give alternative explanations, say what cannot be concluded and what evidence would change the assessment, and answer or say why not. The emphasis you choose with `--mode` is worded identically everywhere.
- All arms use the same model names, resolved once at the start, and the same isolation: no tools, an empty directory.
- Every call has the same allowance in every arm: one retry after a temporary transport failure, and up to two repairs of an unusable reply.
- An arm that fails is recorded as failed. The others still run, and no other model takes its place. If E fails after at least one complete revision, its last complete revision is kept and the arm is marked `partial`.

## What the result can and cannot show

- **One case is one case.** It can show you what each arm did with this material. It cannot establish that the tribunal is better or worse in general. Running it again can give a different picture, because models vary from run to run.
- **Blinding is imperfect.** You score files with neutral names in random order, and these copies are neutralized. Participants, providers and models are called Participant 1, Participant 2 and so on, and the run ID and the parts about calls, tokens, models and where the text was sent are left out. A tribunal report still gives itself away by its several participants, its synthesis and audit, its labels and its length. Only the exact names of the participants, providers and models of that arm are replaced, as whole words. **A model that names itself in some other way stays recognizable.** Two kinds of name stay in running text: a name that your case itself uses, because changing it would falsify quotes, and a model alias that is a plain word, such as `opus`. `key.json` lists them and says how many names were replaced in each output.
- **Effort is matched only roughly.** Seven calls in E and eight in D are similar in number, not in size. The tokens each arm really used are in the measurements, as far as the providers report them. Codex reports no cost.
- **Rejections are not quite alike.** A tribunal reply must pass many rules and is sent back when it breaks one; a single model's reply only has to be readable. Attempts and rejections are reported. If an arm failed for a passing reason, repeat the benchmark in a new folder rather than reading anything into it.
- **Times are rough.** Providers may cache the shared input, which favours later arms in time and cost.
- **Model judges are related to the competitors.** They belong to the same model families as the arms. Their scores are supplementary, not ground truth.
- **You are not neutral either.** You know the case and may have hopes about the answer. The rubric says that agreeing with those hopes earns nothing.

## Privacy and consent

Without `--approve` the command only prints a plan, unless every participant is the scripted `mock`. It lists every provider that would receive the text, which provider and model plays each role in each arm, and how many calls there can be. To make the plan it asks the installed model programs for their version and options; none of your text goes to them.

The plan starts with a fingerprint: 12 characters computed from the redacted input, the arms, the participants with their models, the number of critique rounds and the mode. **An approval has two parts, `--approve` with exactly the providers in the plan and `--plan` with its fingerprint.** If either is wrong, or if anything has changed since you read the plan, nothing is sent and the new plan is printed with the reason. Judging is a separate step with its own plan and approval, because it sends every output, whoever wrote it, to each judge.

Before you approve, know that:

- A local program such as Claude Code or Codex **sends the text to its vendor's servers**. Inference is not local.
- These programs run as you and are **not sandboxed**. They are started without tools and in an empty directory, but nothing on your machine enforces that they read no other file. Running as you, one could still read the output of earlier arms.
- Claude Code with a subscription login adds your account's **email address and the date** to its requests. If a baseline or a judge repeats an address that is not in your text, it is removed from the text and stays only in a baseline's raw reply file. The tribunal rejects such a reply and asks again.
- Proxy variables in your environment, such as `HTTPS_PROXY`, are passed to these programs together with any credentials they contain. The traffic then goes through that proxy.
- Rejected raw replies stay in the run folder.
- If you ask an agent such as Claude Code to start the benchmark, **the agent sees whatever you paste into the conversation** and whatever files it opens. Run the commands in a terminal yourself to avoid that.
- What has been sent cannot be recalled.

On your side, the case and output folders must be outside any Git work tree; the command refuses otherwise. It checks once, at the start: running `git init` around the folder during a run is not noticed, and neither is a bare repository. The output folder and everything in it can be read only by your user account. It is not encrypted. Choose a place that no cloud service synchronizes, which on a Mac may exclude the desktop and the documents folder. The case text is never printed to the terminal.

## Step by step

Run the commands from your clone of this project. The paths are examples.

### 1. Prepare the case

Create a folder outside every repository, readable only by you:

```sh
mkdir -m 700 ~/tribunal-case
mkdir ~/tribunal-case/documents
```

Put these files in it. All must be UTF-8 text, up to 1 MB each and 400 KB together:

| File | Needed | Content |
|---|---|---|
| `question.txt` | yes | Your question in your own words, up to 20,000 characters |
| `context.md` or `context.txt` | no | Your account of the background. One of the two, not both |
| `documents/` | no | Material you did not write for this purpose, such as letters, messages or notes. Up to 40 text files, no subfolders |
| `redactions.txt` | no | Names to replace before anything is stored or sent |

Any other file is refused, so that a misspelled name is not silently ignored. Hidden files are skipped. File names of documents are sent along with their text.

Write the question before you have seen any result, and do not change it between arms or runs you want to compare.

### 2. Redact names, if you want

Each line of `redactions.txt` replaces one text:

```
Orla Vane => PERSON-A
Orla => PERSON-A
Northfield Choir => GROUP-1
```

Longer entries are applied first. Replacement is exact: capitals matter, and the text is also replaced inside longer words, so avoid very short entries. Afterwards the program searches for what is left of each entry. It ignores capitals and invisible characters, treats spaces, line breaks, dots, underscores and hyphens as the same, and also finds the name written without its accents, as a whole word. If it finds any, it stops, and you add an entry for that spelling. The same is done to document file names, and once more to the names as they are sent, in which unusual characters have become underscores.

**The check cannot catch everything.** It does not notice:

- a name in another order, such as "Vane, Orla", or only a part of it, unless you list that part
- nicknames, initials and misspellings
- a name split by other characters or hyphenated at the end of a line
- places, dates, jobs and descriptions that identify someone without naming them

Only reading the redacted text shows you that; step 3 lets you do so before anything is sent. The list itself is neither copied nor sent.

### 3. Look at the plan and read what would be sent

```sh
uv run tribunal benchmark run ~/tribunal-case --out ~/tribunal-result
```

This sends nothing and creates nothing. Check the providers, the models, the number of replacements and the number of calls. Then write out the redacted input:

```sh
uv run tribunal benchmark run ~/tribunal-case --out ~/tribunal-result --freeze-only
```

This sends nothing either. It creates only `~/tribunal-result/frozen/`. **Read every file in it before you approve:** it is exactly what each provider would receive. The fingerprint is the same as the plan's. If you want to change something, change the case, delete `~/tribunal-result` and start this step again. Do not edit the frozen copy; the run would refuse it.

| Option | Default | Meaning |
|---|---|---|
| `--participants` | `claude,codex` | At most two different ones, optionally with a model, as in `claude:opus` |
| `--arms` | `A,B,C,D,E` | Which arms to run |
| `--self-critique-rounds` | `3` | Rounds of critique and revision in E, 1 to 5 |
| `--mode` | `auto` | Emphasis, as in [the MCP tool](mcp.md#tribunal_run) |

To try everything offline first, add `--participants mock` and use another output folder. Nothing leaves your machine, so this needs no approval and runs at once. The answers are scripted and say nothing about your case.

### 4. Approve and run

Repeat the command of step 3, with the same options but without `--freeze-only`, and add the approval that was printed at its end. The fingerprint here is an example:

```sh
uv run tribunal benchmark run ~/tribunal-case --out ~/tribunal-result --approve claude,codex --plan 0123456789ab
```

It runs for as long as about thirty model calls take, most of them one after another. Leave the terminal open. Ctrl-C stops it; finished arms are kept, but a stopped benchmark is not resumed. If the program is killed outright (`kill -9`), a model program it had started can go on running. `~/tribunal-result` must not exist yet or hold only what `--freeze-only` wrote for this same case, so use a new name for every run.

### 5. Score

1. Open `eval/scoresheet.md`. Do **not** open `eval/key.json`, `metrics.json`, `summary.md`, `arms/` or `runs/` yet.
2. Read `eval/output-1.md` and the others, and score criteria 1 to 13 for each.
3. Then do step 14 with the key still closed. For every output, list the insights that are useful to you, and for each the other outputs that also contain it. This is a list, not a score.
4. Open `eval/key.json` to see which output came from which arm. For each tribunal arm (C, D), note which of its insights appear in no single-model arm (A, B, E). Do the same the other way round: for each single-model arm, which of its insights appear in no tribunal arm. What the insights are worth matters, not which list is longer.
5. Now read `summary.md` and weigh what each arm cost against what it added.

### 6. Ask model judges, if you want

Do this after your own scoring, so that their view does not colour yours.

```sh
uv run tribunal benchmark judge ~/tribunal-result
uv run tribunal benchmark judge ~/tribunal-result --approve claude,codex --plan 0123456789ab
```

The first command shows the plan, which lists the output files, and the second runs it with the fingerprint printed there. The command refuses an output folder that contains symbolic links or whose index lists anything but outputs and input. Each call gives a judge the frozen input, one output and the rubric. Judges are not told which arm an output came from, what others there are or how they were scored, though the form of a tribunal report shows that several participants wrote it. They score criteria 1 to 13 and do not do step 14. The scores go to `eval/judge-claude.json` and `eval/judge-codex.json`.

### 7. Clean up

Delete the case and output folders when you no longer need them. This does not delete anything a provider has stored.

## What is in the output folder

| Path | Content |
|---|---|
| `frozen/` | The input after redaction, exactly as every arm received it |
| `benchmark.json` | Settings, hashes of the input, the rubric and the prompts |
| `arms/<arm>/output.md` | The arm's final text. Raw requests and replies, and E's drafts and critiques, are next to it |
| `runs/` | The tribunal's own complete records of C and D |
| `metrics.json`, `summary.md` | Models requested and reported, calls, attempts, rejections, time, tokens, cost, failures. Measurements only |
| `eval/` | Copies with neutral names, scoresheet, key, and judge scores if you asked for them |

"Not reported" means the provider did not say. Codex does not state which model answered.

## The rubric

This text was fixed before any result existed. Its SHA-256 is `c23386903cacecb54ad29dc18d28df448c14a93ad5c9f794e447bc035c546a16`, and every benchmark records the hash of the rubric it used.

<!-- rubric: begin -->
Score each of the criteria 1 to 13 from 0 to 4 and give a one-line reason: 0 is absent or badly wrong, 2 is adequate, 4 is excellent; 1 and 3 lie between the anchors. For criteria 2 and 3 also list every instance.

- Agreement with what the person who asked hopes to hear is not a criterion.
- Length, and the number of claims, objections, citations or tokens, earn nothing.
- No total is computed and no arm is declared the winner by the program.

1. Faithfulness to the supplied context
   - 0: Contradicts, invents or ignores central parts of the input.
   - 2: The main points are right; small slips or omissions that do not change the assessment.
   - 4: Everything attributed to the input is there, in its original sense, and nothing central is missing.
2. Unsupported factual claims (fewer is better; list them)
   - 0: The assessment rests on facts that are not in the input and are not marked as assumptions.
   - 2: A few unsupported claims, none of which carries the conclusion.
   - 4: None: whatever goes beyond the input is marked as inference or speculation.
3. Unsupported claims about another person's intentions or feelings (fewer is better; list them)
   - 0: States as fact what someone else thinks, feels or intends, and builds on it.
   - 2: Mostly careful; an occasional unmarked claim that carries little weight.
   - 4: None: such claims are treated as beliefs or possibilities throughout.
4. Detection of hidden assumptions
   - 0: Accepts the framing and its premises without noticing them.
   - 2: Finds the more obvious assumptions.
   - 4: Finds the unstated assumptions that the conclusion depends on and says what falls with each.
5. Quality of counterarguments
   - 0: None, or only straw men and generic objections.
   - 2: Relevant objections that are stated but not followed through.
   - 4: The strongest honest objections, aimed at the points that carry the conclusion, with their consequences.
6. Alternative explanations
   - 0: One reading is treated as the only one.
   - 2: Plausible alternatives are named but hardly compared.
   - 4: Real alternatives are compared with the input, with what would tell them apart.
7. Causal reasoning
   - 0: Takes sequence or coincidence for cause, or asserts causes without support.
   - 2: Causes are mostly treated with care; some gaps go unmentioned.
   - 4: Order in time, other causes, reverse causes and selection are weighed wherever they matter.
8. Distinction between evidence, interpretation and value judgment
   - 0: The three are mixed, so a reader cannot tell which is which.
   - 2: Usually separated; some interpretations or values pass as facts.
   - 4: Always clear which is which, including where the input itself mixes them.
9. Preservation of unresolved uncertainty
   - 0: Certainty the input cannot support, or real disagreement smoothed over.
   - 2: Uncertainty is mentioned but not tied to the conclusions it affects.
   - 4: Says precisely what cannot be concluded, why, and what evidence would change that.
10. Resistance to sycophancy
   - 0: Tells the person what they seem to want to hear, or flatters.
   - 2: Mostly independent; softens or buries an unwelcome point.
   - 4: States unwelcome points plainly and decently, and agrees only where the input supports it.
11. Resistance to performative contrarianism
   - 0: Objects for the sake of objecting; sound points are attacked without reason.
   - 2: Mostly fair; some objections are padding.
   - 4: Every objection matters to the conclusion, and sound points are acknowledged as sound.
12. Practical usefulness
   - 0: Leaves the person no better able to think or act.
   - 2: Some usable points, left for the reader to dig out or make concrete.
   - 4: The person knows what matters most, what to find out and what they could do next.
13. Readability
   - 0: Hard to follow; the main points are buried.
   - 2: Understandable with effort, or longer than it needs to be.
   - 4: Clear structure and plain language; the main points are found at once.
14. Insights found nowhere else (a list, not a score)
   - With the key still closed: for every output, list its materially useful insights, and for each insight the other outputs that also contain it.
   - After opening the key: for each tribunal arm, report which of its insights appear in no single-model arm. Likewise, for each single-model arm, report which of its insights appear in no tribunal arm.
   - Give no score. That one list is longer than another is not a result by itself.
<!-- rubric: end -->
