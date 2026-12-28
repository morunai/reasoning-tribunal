# The results dashboard

The dashboard is a local page for reading one [result bundle](bundle.md): the material, what each tribunal run recorded, what every arm of the [benchmark](benchmark.md) cost, and what models wrote about the results afterwards. It has no server part, calls no model and changes nothing in the bundle.

It is for following a claim back to the words it rests on. It does not tell you whether the claim is right, and it names no winner.

<img src="assets/dashboard-overview.png" alt="The overview: the question, the size of the material and the answer of run D with the findings and challenges beneath it" width="100%">

*All pictures on this page show the synthetic demonstration, an invented case.*

## Run the demonstration

You need Node 22 or later and pnpm.

```sh
cd dashboard
pnpm install --frozen-lockfile
pnpm dev                     # http://127.0.0.1:5173
```

The page opens with the invented case in [`examples/crossroads`](../examples/crossroads/README.md). The runs in it were made by real models. The hypotheses and the decision were also written by models, after the run, and no person has read them for accuracy. The same holds for its reader report. The demonstration has no dated passages, so the timeline only says what is missing.

## Open your own bundle

Make one with `scripts/export_bundle.py`, as described in [the result bundle](bundle.md#making-one). Keep it outside the repository. Then either

- choose **Open bundle**, or drop the file on the page. The browser reads it; nothing is uploaded; or
- let the local server read it where it lies:

```sh
pnpm --silent private --bundle /absolute/path/to/bundle.json     # http://127.0.0.1:5174
```

Without `--silent`, pnpm prints the command line and with it the path. The command refuses a path inside the repository and any host other than this machine.

A file that does not match the format is refused, with a list of what does not match. A reload forgets a bundle opened by hand.

## The nine views

The run is chosen in the header. Every reference, such as `F3`, opens the inspector. For a finding it shows the original wording, the cited passages, challenges with what became of them, revisions before and after, objections, what the finding rests on and what uses it. On a phone it is a sheet from below. Search covers the whole bundle.

| View | What it shows | What it does not show |
|---|---|---|
| Overview | The question, the size of the material, the answer, every finding with its quotes, counts of what was recorded, the participants and the arms | Quality. The counts say how much was said and what became of it. A participant's confidence is its own word and not calibrated |
| Evidence | The frozen input cut into passages, with filters and how often each passage is quoted | Strength of evidence. A passage that is quoted often is not better evidence, and the number of passages only says how the text is divided |
| Argument graph | The links the run recorded: what cites, rests on, challenges or answers what. Selecting a finding traces its path from the quoted passages to the answer and dims the rest; challenges and revisions can be added. As a canvas or as an outline | Cause. No line means that one thing caused another, and a citation does not show that the passage supports the claim |
| Timeline | Dated passages by year, month or passage, and findings and hypotheses at the dates of what they cite. "As known on" hides everything sent after a day, and what cites it. Without dates, an inventory | When things happened. A date is when a message was sent. A gap means that nothing from those weeks is in the selection |
| Hypotheses | Candidate explanations written after the run, with links for and against and a review of each link. It opens on a comparison: for each explanation the first confirmed item on either side, in the order of the analysis, an open question and what it does not explain. Links that go back to one passage are grouped as one source. Dossiers and a map hold the rest | Likelihood. No weights exist, the order is no ranking, and counts of links are not strength of support |
| Decision | A brief: the verdict in one line, what it depends on, the main reasons, what is unresolved and what to do next. Closed below it: the full statement, what would reverse it, the criteria that are yours, assumptions and rules, what each method recommends, and the options. You can switch criteria and assumptions | Probabilities or expected values. The rules come from the same analysis as the verdict, so they do not confirm it |
| Benchmark lab | What the extra effort changed in the record, then the effort as multiples of arm A, with charts and tables below; what became of the challenges, the answers side by side, and the [decision study](decision-study.md) | Which arm is better. It is one case, run once. The scores of blind judges are not in a bundle |
| Reader report | A plain-language account in Markdown, if the bundle has one | A result of the run. A model or a person wrote it afterwards |
| Research report | The whole bundle as one text, put together without a model. Can be printed or exported as Markdown | Anything beyond the bundle |

<img src="assets/dashboard-graph.png" alt="The argument graph with finding F1 opened: one statement and two premises beneath it, all citing a passage of the input" width="100%">

*Finding F1, opened: what it is derived from, and the passage all of it quotes. 17 of 186 objects are drawn.*

## Three layers

Every object says which layer it belongs to, with a label and a line style:

| Layer | Line | What it is |
|---|---|---|
| Recorded by the run | solid | The input, findings, statements, challenges and audit objections, as the run stored them |
| Written after the run | dashed | Hypotheses. A model read the finished record and proposed explanations. The experiment did not test them |
| Recommendation | double | The decision and the decision study: conditional advice from models |

The exporter sets the layer. A file that claims another one is refused.

"Recorded" does not mean true. It means that a model said this during the run and that it passed the [rules](protocol.md).

### A reference that opens proves little

> **A reference that resolves proves that its target exists. It does not prove that the target supports the claim.**

The exporter refuses a bundle in which a reference leads nowhere. That is reference integrity, and a program can check it. Whether a finding really bears on a hypothesis is a question of meaning, and no program here checks it.

So every link of a hypothesis carries the status of a review: `unreviewed`, `confirmed`, `disputed` or `rejected`. In the demonstration a second model judged the links that a first one had written. Of 66 links it confirmed 36, disputed 27 and rejected 2; one is unreviewed. All 66 references resolve.

"Confirmed" means that the reviewer found the link accurate. It does not mean that the explanation is true. The reviewer is a model too, and in the demonstration one of the same family as the author. The page names it. Links of a decision carry no such review.

<img src="assets/dashboard-hypotheses.png" alt="The hypotheses view: a note that these are not findings, the counts of confirmed and disputed links, and four of the dossiers" width="100%">

<img src="assets/dashboard-decision.png" alt="The decision view: a verdict labelled as a conditional recommendation, its reasons with references, and the four assumptions it depends on" width="100%">

*The headline here is the verdict of one of three methods, picked by a rule. [The decision study](decision-study.md#result-on-the-synthetic-case) says how, and why that is not a win for the method.*

## Privacy

- **In memory only.** The page does not store the bundle. It stores two settings, the theme and the motion switch. Page titles and addresses hold no text of the bundle, but addresses can hold references such as `D:F3`.
- **This machine only.** The servers listen on `127.0.0.1`. `pnpm private` also refuses requests that do not come from its own page.
- **No network.** A content security policy allows the page its own origin and nothing else. Fonts and icons are part of the build. Links and pictures in model-written text are shown as text. The browser tests fail on any request that leaves the page's origin.
- **Nothing private in the repository.** `pnpm check:public` fails if a file of data or a picture is not listed with its SHA-256 in `dashboard/public-allowlist.json`, if a bundle that is not marked synthetic is among the files Git would track, or if the build contains an unknown web address. Given a list of private terms, it searches for those as well. [The dashboard's README](../dashboard/README.md#checkpublic) has the full rules.

What this does not protect against:

- The check cannot read text in pictures, and it cannot recognise a name that is not on the list. Without a list it searches for no names, and says so.
- An entry in the list of allowed files proves that a file has not changed since it was entered, not that somebody looked at it carefully. The `reviewed` note is a statement by whoever wrote it.
- A part of a private bundle that is copied by hand into a source file passes.
- Another program under your account can read the same file and the same port. A browser extension with access to the page can read what the page shows.
- An exported or printed report is a new file with private content. Keeping it safe is up to you.

## Accessibility

- Navigation, search, inspector, outline and the switches of the decision work by keyboard, and browser tests cover these paths. Closing the inspector returns the focus to where it was.
- The graph has an outline with the same content as the canvas, the maps of hypotheses and options have the same content in words, and charts stand next to tables. On narrow screens the text form comes first.
- Layers and the review of a link are shown by words and shapes, not by colour alone.
- Colours for text have a contrast of at least 4.5 to 1 in both themes; a test computes it from the style sheet.
- Movement is off when the system asks for reduced motion or the switch "Reduce motion" is on. It is in the status line, on narrow screens in the menu.

No test with a screen reader or with people who use one is recorded, and no automated accessibility audit is part of the checks.

## Known weaknesses

- **Dense.** The graph of the demonstration, a 3 KB input, has 186 objects and 390 links. Opened far enough it is hard to read; the canvas stops at 500 objects, the outline does not. A long path is shown with references only, and its wording is in the inspector. On a narrow window it can still reach past the edge of the canvas.
- **It repeats the labels of models.** The stamp on a finding is what a model chose. A wrong label looks as tidy as a right one.
- **A tidy page can look more certain than its content.** The headline of the decision view is one model-written verdict in large type. Its conditions and origin stand beside it, but they are easier to skip.
- **Options, assumptions and rules cannot be opened in the inspector**, because no reference may name them.
- **It does not open from `file://`.** Browsers block reading the bundle there, so even the built page needs a local server.
- **The policy allows inline styles**, which components and charts need. `pnpm dev` also allows inline scripts; the build and `pnpm private` do not.
- **Two versions of the format.** It reads bundles of version 1.0 and 1.1 and nothing else.
- **English interface only.** Reports can be in any language.
- **Tested in Chromium on macOS.** No result is recorded for Firefox or Safari. The browser tests are not part of the hosted workflow, which runs the unit tests and the build.

How it is built, and how to add a view, is in [its README](../dashboard/README.md). Third-party code is listed in [THIRD_PARTY.md](../dashboard/THIRD_PARTY.md).
