# Benchmark: does the tribunal add anything?

`tribunal benchmark` puts one case to a language model in several ways and collects the results for you to score. It exists to answer one question: does the full tribunal reason better than simpler uses of the same models, or does it only write a longer report?

The program runs the comparison, keeps the competitors apart and records what each one cost. **It never says which one is better.** That is your judgment, made with a rubric that was fixed before any result existed.

## What is compared

Each way of asking is called an arm. With the default participants, Claude and Codex:

| Arm | What happens | Model calls |
|---|---|---|
| **A** | Claude alone, asked once | 1 |
| **B** | Codex alone, asked once | 1 |
| **C** | The tribunal without review: both models read the case independently, then the readings are consolidated | normally 4 |
| **D** | The full tribunal: independent readings, one round of mutual challenge and reply, then consolidation | normally 8 |
| **E-claude**, **E-codex** | One model alone, criticizing and revising its own draft three times | 7 each |

What the pairs can tell you:

- **D against A and B**: is the tribunal better than simply asking?
- **D against C**: does the mutual challenge add anything to independent readings?
- **D against E**: does a second model add anything, or would the same effort by one model do? Without E, "more models" and "more computation" could not be told apart.

To keep the comparison fair:

- The input is frozen once. Every arm reads that copy, and its hash is checked before each arm.
- No arm receives another arm's output. Arms run one after another. C and D each get a new server process and run through the same MCP tools an agent would use.
- A, B and the first draft of E get the same instructions, which state the tribunal's task in prose: separate reports from interpretation, challenge the premises, give alternative explanations, say what cannot be concluded and what evidence would change the assessment, and answer or say why not. The emphasis you choose with `--mode` is worded identically everywhere.
- All arms use the same model names, resolved once at the start, and the same isolation: no tools, an empty directory.
- An arm that fails is recorded as failed. The others still run, and no other model takes its place.

## What the result can and cannot show

- **One case is one case.** It can show you what each arm did with this material. It cannot establish that the tribunal is better or worse in general. Running it again can give a different picture, because models vary from run to run.
- **Blinding is imperfect.** You score files with neutral names in random order, but the tribunal's report has a recognizable format and names its participants.
- **Effort is matched only roughly.** Seven calls in E and eight in D are similar in number, not in size. The tokens each arm really used are in the measurements, as far as the providers report them. Codex reports no cost.
- **Failures are not treated alike.** The tribunal can repeat a call that failed or broke its rules. A, B and E get one attempt per call. The number of attempts is reported. If a baseline failed for a passing reason, repeat the benchmark in a new folder rather than reading anything into it.
- **Times are rough.** Providers may cache the shared input, which favours later arms in time and cost.
- **Model judges are related to the competitors.** They belong to the same model families as the arms. Their scores are supplementary, not ground truth.
- **You are not neutral either.** You know the case and may have hopes about the answer. The rubric says that agreeing with those hopes earns nothing.

## Privacy and consent

Without `--approve` the command only prints a plan. It lists every provider that would receive the text, in which arms and roles, and the largest possible number of calls. To make the plan it asks the installed model programs for their version and options; none of your text goes to them.

`--approve` must name exactly the providers in the plan. One too few, one too many or a different spelling is refused, and nothing is sent. Judging is a separate step with its own approval, because it sends every output, whoever wrote it, to each judge.

Before you approve, know that:

- A local program such as Claude Code or Codex **sends the text to its vendor's servers**. Inference is not local.
- These programs run as you and are **not sandboxed**. They are started without tools and in an empty directory, but nothing on your machine enforces that they read no other file, earlier arms' output included.
- Claude Code with a subscription login adds your account's **email address and the date** to its requests. If a baseline or a judge repeats an address that is not in your text, it is removed from the text and stays only in a baseline's raw reply file. The tribunal rejects such a reply and asks again.
- Rejected raw replies stay in the run folder.
- If you ask an agent such as Claude Code to start the benchmark, **the agent sees whatever you paste into the conversation** and whatever files it opens. Run the commands in a terminal yourself to avoid that.
- What has been sent cannot be recalled.

On your side, the case and output folders must be outside any Git work tree; the command refuses otherwise. The output folder and everything in it can be read only by your user account. It is not encrypted. Choose a place that no cloud service synchronizes, which on a Mac may exclude the desktop and the documents folder. The case text is never printed to the terminal.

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

Longer entries are applied first. Replacement is exact: capitals matter, and the text is also replaced inside longer words, so avoid very short entries. Afterwards the program searches for what is left of each entry, ignoring capitals, line breaks and invisible characters. If it finds any, it stops, and you add an entry for that spelling. The same is done to document file names.

Redaction covers only what you list. Nicknames, places, dates and the story itself can still identify people. The list is neither copied nor sent.

### 3. Look at the plan

```sh
uv run tribunal benchmark run ~/tribunal-case --out ~/tribunal-result
```

This sends nothing and creates nothing. Check the providers, the models, the number of replacements and the number of calls.

| Option | Default | Meaning |
|---|---|---|
| `--participants` | `claude,codex` | At most two different ones, optionally with a model, as in `claude:opus` |
| `--arms` | `A,B,C,D,E` | Which arms to run |
| `--self-critique-rounds` | `3` | Rounds of critique and revision in E, 1 to 5 |
| `--mode` | `auto` | Emphasis, as in [the MCP tool](mcp.md#tribunal_run) |

To try everything offline first, add `--participants mock`. The answers are scripted and say nothing about your case.

### 4. Approve and run

Repeat the same command with the approval the plan asked for:

```sh
uv run tribunal benchmark run ~/tribunal-case --out ~/tribunal-result --approve claude,codex
```

It runs for as long as about thirty model calls take, most of them one after another. Leave the terminal open. Ctrl-C stops it; finished arms are kept, but a stopped benchmark is not resumed. `~/tribunal-result` must not exist yet, so use a new name for every run.

### 5. Score

1. Open `eval/scoresheet.md`. Do **not** open `eval/key.json`, `metrics.json`, `summary.md`, `arms/` or `runs/` yet.
2. Read `eval/output-1.md` and the others, and score criteria 1 to 13 for each.
3. Then do criterion 14 with the key still closed: list each output's useful insights and which other outputs also have them.
4. Open `eval/key.json` to see which output came from which arm. For criterion 14, strike insights that a single-model arm (A, B or E) also has.
5. Now read `summary.md` and weigh what each arm cost against what it added.

### 6. Ask model judges, if you want

Do this after your own scoring, so that their view does not colour yours.

```sh
uv run tribunal benchmark judge ~/tribunal-result
uv run tribunal benchmark judge ~/tribunal-result --approve claude,codex
```

The first command shows the plan, the second runs it. Each call gives a judge the frozen input, one output and the rubric. Judges are not told where an output came from, what others there are or how they were scored. They score criteria 1 to 13; criterion 14 needs a comparison they cannot make. The scores go to `eval/judge-claude.json` and `eval/judge-codex.json`.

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
| `eval/` | Neutral copies, scoresheet, key, and judge scores if you asked for them |

"Not reported" means the provider did not say. Codex does not state which model answered.

## The rubric

This text was fixed before any result existed. Its SHA-256 is `144b5f68a6cb8f363e2227516d42360df594502ee409ae7feaaf7954a8a0af7e`, and every benchmark records the hash of the rubric it used.

<!-- rubric: begin -->
Score each criterion from 0 to 4 and give a one-line reason: 0 is absent or badly wrong, 2 is adequate, 4 is excellent; 1 and 3 lie between the anchors. For criteria 2 and 3 also list every instance. Score 14 after all the others, with the key still closed.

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
14. Novel, materially useful insights not present in the single-model baselines (list them)
   - 0: Nothing useful that the baselines do not also say.
   - 2: One or two useful additions that refine the assessment.
   - 4: Additions that would change what the person concludes or does.
<!-- rubric: end -->
