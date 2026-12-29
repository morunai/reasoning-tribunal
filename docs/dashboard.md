# The results dashboard

The dashboard is a local page for reading one [result bundle](bundle.md): the material, what each tribunal run recorded, what every arm of the [benchmark](benchmark.md) cost, and what models wrote about the results afterwards. It has no server part, calls no model and changes nothing in the bundle.

It is for following a claim back to the words it rests on. It does not tell you whether the claim is right, and it names no winner.

<img src="assets/dashboard-overview.png" alt="The first screen of the Reader: the question, the conclusion, the passages it turns on with an empty slot for the answer nobody has, and panels for support, open questions and what is at stake" width="100%">

## Appearances

There are two appearances on one layout, each in light and dark. Mono is the default: black and white surfaces and one blue for the active state and links. Glow has blue-grey surfaces, a violet accent and a soft light behind the figure. Switch in the menu at the top right or in the command palette. The choice is stored in the browser as a preference; nothing from a bundle is stored with it.

<img src="assets/dashboard-glow.png" alt="The first screen of the Reader in the Glow appearance" width="100%">

<img src="assets/dashboard-review.png" alt="The section on what review changed, with one change shown before and after" width="100%">

*All pictures on this page show the synthetic demonstration, an invented case.*

## Run the demonstration

You need Node 22 or later and pnpm.

```sh
cd dashboard
pnpm install --frozen-lockfile
pnpm dev                     # http://127.0.0.1:5173
```

The page opens with the invented case in [`examples/crossroads`](../examples/crossroads/README.md). The runs in it were made by real models. The hypotheses, the decision, the plain-language digest and the reader report were also written by models, after the run, and no person has read them for accuracy. The demonstration has no dated passages, so the timeline only says what is missing.

## Open your own bundle

Make one with `scripts/export_bundle.py`, as described in [the result bundle](bundle.md#making-one). Keep it outside the repository. Then either

- choose **Open bundle**, or drop the file on the page. The browser reads it; nothing is uploaded; or
- let the local server read it where it lies:

```sh
pnpm --silent private --bundle /absolute/path/to/bundle.json     # http://127.0.0.1:5174
```

Without `--silent`, pnpm prints the command line and with it the path. The command refuses a path inside the repository and any host other than this machine.

A file that does not match the format is refused, with a list of what does not match. A reload forgets a bundle opened by hand.

## Reader and Research

The switch in the bar leads from one half to the other, and each keeps its place. `Ctrl K` or `⌘K` finds any part, tool or recorded object; `J` and `K` move between the parts of the Reader, `R` changes the half.

### The Reader

One page for someone who has not seen the data. The first screen says what was asked, what was concluded, what that rests on, what is still uncertain and why it matters. Below it follow what review changed, the key findings, what the investigation revealed, where the models disagreed, other explanations, open questions, the recommendation and how it was done. A part is missing when the bundle has nothing for it.

**Where the words come from.** If the bundle has a [digest](bundle.md#the-digest), the Reader speaks in its plain words. A model wrote them after the run, and every part that uses them says so. Without a digest the Reader uses the run's own recorded text, which is longer and drier. The interface adds no summary of its own. Beside a retold change or finding, the recorded wording is one step away.

**What review changed** reads like a pull request: the old wording, the new one, who objected, the passages behind the objection and the reply. Words are marked only where enough of the text was kept to compare; otherwise both texts stand whole. A rewrite does not prove that the first wording was wrong, and one that nobody checked again is marked.

**The empty slot** in the first figure names support that the record does not contain. The writer of the digest judged that it is missing; a program cannot check it.

### The evidence panel

Every small number behind a sentence, and every reference in Research, opens the panel: the claim, its layer and status in words, and each quotation inside its whole passage with source and line; then challenges, revisions and what it rests on. The identifier comes last. The panel stands beside the page, on phones it is a sheet from below. Closing it returns the focus and the place.

### The tools of Research

The run is chosen at the side.

| Tool | What it shows | What it does not show |
|---|---|---|
| Evidence | The frozen input passage by passage, with the quoted words underlined and what quotes each passage | Strength of evidence. A passage that is quoted often is not better evidence, and the number of passages only says how the text is divided |
| Argument | One conclusion, and step by step what it is derived from, quotes, was challenged by and was reworded to. As a map or as an outline; never more than 40 objects at once | Cause. No line means that one thing caused another, and a citation does not show that the passage supports the claim |
| Timeline | Dated passages month by month, with what quotes them; a detailed view with lanes. "As known on" hides everything sent after a day, and what cites it. Without dates, an inventory | When things happened. A date is when a message was sent. A gap means that nothing from those weeks is in the selection |
| Hypotheses | Candidate explanations written after the run, with links for and against and a review of each link. The comparison shows the first confirmed item on either side, in the order of the analysis, and what each explanation leaves open. Dossiers and a map hold the rest | Likelihood. No weights exist, the order is no ranking, and counts of links are not strength of support |
| Benchmark | Time, tokens, calls and reported cost of every way of asking; what each procedure recorded; what the extra effort did not improve; the answers side by side | Which way is better. It is one case, run once. The scores of blind judges are not in a bundle |
| Decision study | The recommendation with its conditions, reasons, next steps and switchable assumptions; and how it was reached: the verdicts of the [methods](decision-study.md) side by side, with every assessor's score | Probabilities or expected values. The rules come from the same analysis as the verdict, so they do not confirm it |
| Reports | The written account, if the bundle has one, and the whole bundle as one text put together without a model, to print or export as Markdown | Anything beyond the bundle |
| Provenance | The frozen files and their fingerprints, every call, the audit as an exchange, rejected replies, and who wrote what afterwards | That a file is authentic. A fingerprint shows only that it has not changed |

<img src="assets/dashboard-graph.png" alt="The argument tool with finding F4 opened: a statement it is derived from, and the three premises beneath that" width="100%">

*Finding F4, opened: 6 of the 14 objects beneath it are drawn, and the page says how many are not.*

## Three layers

Every object says which layer it belongs to, with a label and the small square before it:

| Layer | Square | What it is |
|---|---|---|
| Recorded by the run | full | The input, findings, statements, challenges and audit objections, as the run stored them |
| Written after the run | dashed outline | The digest and the hypotheses. A model read the finished record, retold it and proposed explanations. The experiment did not test them |
| Recommendation | a square in a square, and a double edge around it | The decision and the decision study: conditional advice from models |

The exporter sets the layer. A file that claims another one is refused.

"Recorded" does not mean true. It means that a model said this during the run and that it passed the [rules](protocol.md).

### A reference that opens proves little

> **A reference that resolves proves that its target exists. It does not prove that the target supports the claim.**

The exporter refuses a bundle in which a reference leads nowhere. That is reference integrity, and a program can check it. Whether a finding really bears on a hypothesis is a question of meaning, and no program here checks it.

So every link of a hypothesis carries the status of a review: `unreviewed`, `confirmed`, `disputed` or `rejected`. In the demonstration a second model judged the links that a first one had written. Of 66 links it confirmed 36, disputed 27 and rejected 2; one is unreviewed. All 66 references resolve.

"Confirmed" means that the reviewer found the link accurate. It does not mean that the explanation is true. The reviewer is a model too, and in the demonstration one of the same family as the author. The page names it. Links of a decision carry no such review.

<img src="assets/dashboard-hypotheses.png" alt="The hypotheses tool: a note that these are not findings, the counts of confirmed and disputed links, and the comparison of the explanations" width="100%">

<img src="assets/dashboard-decision.png" alt="The recommendation in Research: a verdict labelled as conditional, the assumptions it depends on, its reasons with references, what is unresolved and the next actions" width="100%">

*The headline here is the verdict of one of three methods, picked by a rule. [The decision study](decision-study.md#result-on-the-synthetic-case) says how, and why that is not a win for the method.*

## Privacy

- **In memory only.** The page does not store the bundle. It stores three settings: the theme, the motion switch and the switch for single-key shortcuts. Page titles and addresses hold no text of the bundle, but addresses can hold references such as `D:F3`.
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

- Navigation, search, the evidence panel, the list of changes, the argument and the switches of the decision work by keyboard, and browser tests cover these paths. Closing the panel returns the focus to where it was. Single-key shortcuts can be switched off.
- The argument has an outline with the same content as its map, the maps of hypotheses and options have the same content in words, and charts carry their numbers as text. On narrow screens the text form comes first.
- Layers and the review of a link are shown by words and shapes, not by colour alone.
- Colours for text have a contrast of at least 4.5 to 1 in both themes; a test computes it from the style sheet.
- Movement is off when the system asks for reduced motion or the switch "Reduce motion" is on. It is under Settings, on phones in the menu.

No test with a screen reader or with people who use one is recorded, and no automated accessibility audit is part of the checks.

## Known weaknesses

- **The Reader is as good as its digest.** Plain words are easy to believe. The exporter checks references, quotations and numbers; whether a sentence means what the record means is a judgment. A retelling that a reviewer disputes is marked, one that nobody reviewed is not singled out.
- **Long.** The Reader of the demonstration is about 23,000 pixels high on a phone. The first screen, the contents button and closed parts help; it is still a long read.
- **Large records.** The demonstration, a 3 KB input, has 186 objects and 390 links. The argument shows them one step at a time and closes the oldest steps beyond 40 objects.
- **It repeats the labels of models.** The stamp on a finding is what a model chose. A wrong label looks as tidy as a right one.
- **A tidy page can look more certain than its content.** The headline of a recommendation is one model-written verdict in large type. Its conditions and origin stand beside it, but they are easier to skip.
- **Options, assumptions and rules cannot be opened in the evidence panel**, because no reference may name them.
- **It does not open from `file://`.** Browsers block reading the bundle there, so even the built page needs a local server.
- **The policy allows inline styles**, which components and charts need. `pnpm dev` also allows inline scripts; the build and `pnpm private` do not.
- **Two versions of the format.** It reads bundles of version 1.0 and 1.1 and nothing else.
- **English interface only.** Digests and reports can be in any language, so labels and text can differ in language.
- **Tested in Chromium on macOS.** No result is recorded for Firefox or Safari. The browser tests are not part of the hosted workflow, which runs the unit tests and the build.

How it is built, and how to add a view, is in [its README](../dashboard/README.md). Third-party code is listed in [THIRD_PARTY.md](../dashboard/THIRD_PARTY.md).
