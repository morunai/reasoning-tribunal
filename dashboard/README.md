# Results dashboard

A local page that shows one [result bundle](../docs/bundle.md). It has two halves: the **Reader**, one page that tells what was asked, concluded, disputed and left open, and **Research**, eight tools that follow every claim back to the words it rests on. It has no server part. It reads one JSON file and sends nothing.

The repository contains only a synthetic demonstration. Private bundles are opened from outside the repository and are never copied into it.

## Commands

Needs Node 22 or later and pnpm. Run everything in `dashboard/`.

| Command | What it does |
|---|---|
| `pnpm install --frozen-lockfile` | Installs the packages into `dashboard/node_modules` |
| `pnpm dev` | Development server with the demonstration, `http://127.0.0.1:5173` |
| `pnpm --silent private --bundle /abs/path/bundle.json` | Opens a private bundle, `http://127.0.0.1:5174`; `--port` changes the port. Without `--silent` pnpm prints the command line, and with it the path |
| `pnpm build` | Checks the types, builds `dist/`, runs `check:public` on it |
| `pnpm preview` | Serves the build, `http://127.0.0.1:4173` |
| `pnpm test` | Unit tests |
| `pnpm test:e2e` | Browser tests against the build; run `pnpm build` first |
| `pnpm check:public` | The check before anything is published |

The browser tests need Playwright's Chromium. If it is missing, `pnpm exec playwright install chromium` puts it into Playwright's cache in your home folder. Set `PLAYWRIGHT_BROWSERS_PATH=node_modules/.cache/browsers` for both commands to keep it inside the project.

The build in `dist/` works from any static file server and any folder, because places are addressed by hash (`#/research/evidence`). It does not work from `file://`, where browsers block reading the bundle.

## Private bundles

There are two ways to open one:

- **Open bundle**, or drop the file on the page. The browser reads it.
- `pnpm --silent private --bundle /abs/path/bundle.json`. The development server reads the file where it lies and hands it to the page at `/__private/bundle.json`. It refuses a path inside the repository (links included), any host other than `127.0.0.1` and `localhost`, and requests that do not come from its own page. Vite can copy the console of the page into the terminal, and does so by itself when a coding agent starts it; that is switched off here and in `pnpm dev`, because a message can quote the bundle.

A bundle is kept in memory only. A reload means opening the file again. The exported research report is a new file with private content; keep it out of the repository. Git ignores `*-PRIVATE.md` and `*-PRIVATE.pdf`, and `check:public` refuses them, but only under these names or while the first lines are unchanged.

Another program that runs under your account can read the same port and the same file. This setup protects against publishing by mistake and against other web pages, not against software on your machine.

## Network and storage

- The page carries a Content Security Policy that allows its own origin only. `style-src` includes `'unsafe-inline'`, because components and charts set inline styles.
- `pnpm dev` also allows inline scripts, which React's fast refresh needs. The build and `pnpm private` do not.
- The schema is compiled when the app is built, since compiling it in the browser would need `'unsafe-eval'`.
- Fonts and icons are part of the build. Links and pictures in model-written Markdown are shown as text and never loaded.
- Four preferences are stored in `localStorage`, each only when it differs from its default: the appearance, the theme, the motion switch and the switch for single-key shortcuts. Page titles and addresses hold no text of the bundle, because browsers keep both in their history. Addresses can hold references such as `D:F3`.

## `check:public`

It fails when

- one of these does not have its SHA-256 in `public-allowlist.json`: any file in `public/`, any file in `dist/` that is not built code or a font of the installed packages, a picture anywhere in the repository, a file of data (JSON, CSV, text, Markdown and the like) in `src/`. Add an entry only after looking at the file, and write in `reviewed` what was looked at. A note that says that no person has read the file is repeated in the output; it does not fail the check.
- any file that Git tracks or would add, or a file in `dist/`, holds a bundle that is not marked `synthetic: true`: as JSON, as lines of JSON, or written into code
- an exported report of a private bundle lies among those files
- `dist/` has a source map, a font from elsewhere, or a web address. Six names of XML namespaces are allowed, word for word: they are in the code of React and React Flow, and nothing requests them. The build takes `https://` off the documentation links in the error messages of libraries.
- a log or a recording of a test run lies among those files, or Git does not ignore the places where they are written
- a private term occurs in a file that Git would track, or in `dist/`. Terms are also found behind `\uXXXX` escapes, without their accents (from six letters on), with markup or hyphens between the words, and in UTF-16. This runs only when `TRIBUNAL_PRIVATE_TERMS` holds the path of a list: `{"terms": [{"term": "...", "variants": ["..."]}], "extra_terms": ["..."]}`. The output gives file, line and the position of the term in the list, never the term. Without a list the check says so.

It cannot read text in pictures or recognise a name that is not on the list. Built scripts and styles in `dist/` are accepted by their name and searched for web addresses, whole bundles and listed terms: a part of a private bundle that somebody copies into a source file by hand passes. Other data in `docs/` and `examples/` needs no entry.

The workflow `checks` runs the unit tests and `pnpm build`, which ends with this check, without a list of terms. Run it with the list yourself before a push; the list must never be given to the workflow.

## The product in short

- **Reader.** The default. A first screen with the conclusion, what it rests on, what is uncertain and why it matters; then what review changed, findings, disagreements, other explanations, open questions, advice and method. A section is there only if the bundle has material for it.
- **The digest.** The Reader speaks in the plain words of the bundle's digest, which a model wrote after the run and which is marked so. Without a digest it uses the run's own recorded text. The conclusion, its support and why it matters show their first whole sentences; a longer text ends in "More", and paper has all of it. Beside the conclusion, and beside every part of which nothing was checked, stands whether a second model checked it; "How it was done" names everything that was not.
- **Evidence panel.** The one small number behind a sentence opens the exact quotations of all of its sources, each inside its passage, beside the page, which makes room for it, or on narrower screens as a sheet. Closing it gives back the place and the focus.
- **Research.** Evidence, argument, timeline, hypotheses, benchmark, decision study, reports and provenance, with the run chosen at the side.

## How it is put together

```
src/app/          shell, top bar, routes, tools table, palette, open bundle, selected run, appearance, theme and motion
src/reader/       the Reader: the page, its rail, its context, one file per section
src/research/     the Research workspace, one file per tool
src/views/        what six of the tools show; the larger ones keep their parts in a folder of the same name
src/evidence/     the evidence panel, which shows one object
src/components/   ui/ knows nothing about bundles, shared/ does; ui/knowns/ is copied, see THIRD_PARTY.md
src/styles/       tokens.css holds every colour, size and duration; index.css the classes; reader.css the Reader; report.css prose and print
src/lib/          pure functions: loading, resolver, selectors, narrative (what the Reader tells), find, labels, report
tests/            unit/ and e2e/; fixtures/bundles.ts has synthetic bundles with every optional part
```

`src/lib/bundle-types.ts` is generated by `scripts/bundle_types.py` in the repository root. Do not edit it.

What any part can use:

| Need | Use |
|---|---|
| The bundle | `const { bundle, resolver } = useBundle()` |
| The run chosen in Research | `const { selected, arms } = useArms()`; `selected` is null when no tribunal run has a result. Not for the Reader, which always tells the primary run |
| An object by reference | `resolver.resolveRef("F3", armId)`; the default run is `bundle.primary_arm`. Takes `C:F3`, `claude.X1`, `OQ1`, `H1`, entry ids. Returns an object with `kind`, `id`, `origin`, `text` and typed `data`, or null |
| What points at an object | `resolver.backlinks(ref, armId)`; for entries `resolver.citations(entryId, armId)` |
| References that belong to another run | Wrap the part in `<ArmScope arm={...}>`. Text written after the run means the primary run: `<ArmScope arm={bundle.bundle.primary_arm}>` |
| Parameters in the address | `useLocation().params`, `navigate(path, { ... })`, `href(path, { ... })`. References only, never text |
| Words for codes | `src/lib/labels.ts`. `EPISTEMIC[x].plain` is for the Reader, `.label` for Research |
| What a reviewer made of a link | `ReviewMark`, the only place that draws it; `ReviewedLinkItem` in `src/evidence/details.tsx`; `tallyLinks` and `tallyText` for counts |
| The focus after a control removes itself | `focusAfter` in `src/app/focus.ts`; for buttons that run out, `aria-disabled` instead of `disabled` |
| Whether things may move, and for how long | `isStill()` or `useStill()` from `src/app/settings.ts`; style sheets use the `--dur-*` tokens and are covered by `html[data-motion="reduced"]` |

To let the panel show a new kind of object, add it to `Resolved` in `src/lib/resolver.ts`, to `KIND` in `src/lib/labels.ts` and to `src/evidence/details.tsx`. Options, assumptions and rules of a decision are not resolvable today, because no reference may name them.

### Rules for the screen

- Every number is a real number of the bundle and says what it counts. No scores, gauges, confidence percentages, rankings, winners, weights or probabilities.
- A condition of a recommendation is "Assumed", or "Not established" when it names an open question of the run (`conditionState`). Never "on", "met" or "established": a reference shows what a condition is about, not that it holds.
- Only challenges from one participant to another count as disagreement between the models. A topic of the digest stands under "Between the models" only if it cites such a challenge (`kindOf`). The Reader counts topics; what became of every challenge is behind a line that opens.
- A challenge that a rewrite answered is "closed by the run's rule", never "settled" or "checked": nobody looked at the new wording.
- The figure of the first screen does not say which passage speaks for the claim, because a bundle does not say it.
- An empty list in a bundle means that nothing is listed there, not that there is nothing. Say the first.
- A run that failed or stopped partway is "stopped" wherever its effort is shown, with the recorded reason (`src/lib/effort.ts`, `StoppedRuns`). What it used until then has a broken outline or no bar, and no multiple. A `Total` counts attempts, so its text says "attempts", never "calls".
- A text of the Reader is shortened between sentences, never inside one: `Clamp`, `Shortened`, `wholeSentences`. No `line-clamp` there.
- Scores and links keep who gave them: show every assessor and every review status, never one of several.
- Bars that are compared with each other share one scale (`max`). Rows keep the order of the bundle.
- Every object shows its layer by a small square and a word, a recommendation also by a double edge; its status by a shape and a word. Never by colour. A dashed edge around a card means that what should be there is missing.
- A recorded sentence keeps its words. Research shows the identifiers in it as links; the Reader turns only references in brackets into numbers.
- Nothing is written for one case. Plain-language text comes from a digest, with the mark of its layer, or is the run's own recorded text.
- Identifiers (`F3`, `claude.S2`) are not the language of the Reader. They live in the evidence panel, in Research and in exports. The one exception is a recorded sentence, without a digest, in which one is a word.
- Text keeps a contrast of 4.5 to 1 in both appearances and both themes, outlines of controls and bars 3 to 1; `tests/unit/contrast.test.ts` computes it.

## Structure

### Routes

| Address | Shows |
|---|---|
| `#/`, `#/reader` | The Reader. The default for every bundle |
| `#/reader?part=<section id>` | The Reader, scrolled to a section |
| `#/reader?change=<ref>` | The Reader with one recorded change open, such as `claude.S3` |
| `#/research/<tool>` | One tool: `evidence`, `argument`, `timeline`, `hypotheses`, `benchmark`, `decision-study`, `reports`, `provenance` |
| `#/research` and a tool that does not exist | The first tool, Evidence |

Parameters of the tools: `evidence?cited=<ref>` (what an object quotes), `evidence?show=<entry id>`, `argument?focus=<ref>` (`C:F3` also chooses run C), `timeline?view=detailed`, `hypotheses?layout=comparison|matrix|board|map&h=H1&links=confirmed`, `benchmark?tab=changed|record|answers`, `decision-study?tab=recommendation|study`, `reports?report=reader|research`.

The old addresses (`#/overview`, `#/graph`, `#/decision`, `#/benchmark?tab=study` and so on) are replaced without an entry in the history; `MOVED` and `redirect()` in `src/app/router.ts`. `#/reader` and `#/research` were a report each and now name the halves; the reports are at `#/research/reports`.

Both halves stay mounted once they have been opened (React's `Activity`). The hidden one keeps its filters, open parts and address, and its effects are taken down: an effect that measures has to work when it runs again. The **window** scrolls, nothing inside it. `src/app/scroll.ts` keeps a scroll position for every entry of the history, so that Back returns to where a jump was made; it gives each half its place back, puts a new tool at the top, and has `goToPart(id)`. The shell gives each half its focus back. Anything sticky starts at `top-(--bar-height)`.

### Slots of the Reader

A section is one file in `src/reader/sections/` with one named export. Their larger parts are in `src/reader/summary/`, `review/` (disagreements and changes) and `rest/` (the last five). `Disputed` says when a reviewer disputes a part of the retelling and belongs under every text of a digest; `CheckNote` says of a single statement whether a second model checked it.

| Id | File | Export | In the rail | Material in `narrative.ts` and the digest |
|---|---|---|---|---|
| `summary` | `summary.tsx` | `Summary` | Summary | `digest.conclusion`, `.support`, `.pivot` (the hero figure), `.uncertain`, `.why_it_matters`; else `armAnswer`, `uncertainty` |
| `changes` | `review-changes.tsx` | `ReviewChanges` | What review changed | `reviewChanges(run)`, titles from `digest.changed` by `change_ref` |
| `findings` | `key-findings.tsx` | `KeyFindings` | Key findings | `digest.key_findings`; else `keyFindings(run)` |
| `revealed` | `revealed.tsx` | `Revealed` | What it revealed | `digest.revealed`; else `run.blind_spots` |
| `disagreements` | `disagreements.tsx` | `Disagreements` | Where they disagreed | `digest.disagreements`; else `disagreements(run)`, `agreements(run)` |
| `interpretations` | `explanations.tsx` | `Explanations` | Other explanations | `bundle.analysis.hypotheses`; else `participants[].alternative_readings` |
| `uncertainty` | `uncertainty.tsx` | `Uncertainty` | Still uncertain | `digest.uncertain` with `who_could_answer`; else `uncertainty(run)` |
| `recommendation` | `recommendation.tsx` | `Recommendation` | Recommendation | `digest.recommendation` and `bundle.analysis.decision`: steps and conditions first, then two reasons, the others folded |
| `method` | `method.tsx` | `Method` | How it was done | `digest.method`; `effortComparison(bundle)`, `run.limitations` |
| `deeper` | `go-deeper.tsx` | `GoDeeper` | Go deeper | `TOOLS` |

```tsx
export interface SectionProps {
  sources: ("digest" | "analysis" | "run")[]; // where the material comes from, plainest first; never empty
}
```

`src/reader/parts.ts` is the only list (`SECTIONS`). A section is drawn only if `readerOutline` says that the bundle has material for it; "Go deeper" always is.

Everything else comes from `useReader()` (`src/reader/reader-context.tsx`): `bundle`, `digest` (null, or the one in the chosen language), `langs`, `setLang`, `arm` and `run` (always the primary one; null when no tribunal arm has a result), `outline`, `sections`. Text of a digest gets `lang={digest.lang}` on its element, or Vietnamese is set too tight. A bundle does not name the language of recorded text; `langOf(text)` recognises Vietnamese by letters that only it has.

`Summary` brings its own `<section id="summary" className="page">`, holds the only `h1` and the `LanguageSwitch`. It has the whole page width; the rail begins below it. `hero-figure` is the only place with a glow. On a screen of 1440 by 900 it shows the conclusion, the figure, the three answers and the beginning of the next row; `scripts/export_bundle.py` names texts that are longer than that allows. Below 1100 px the three answers stand right under the conclusion, on phones behind one switch, and the buttons and the figure follow. `tests/e2e/reader.spec.ts` checks all three. The layout of the Reader follows the width of `.reader-frame` (`@container reader`), not that of the window, because the evidence panel takes some of it. All other sections use the frame:

```tsx
<ReaderSection id="findings" origin="experiment" layer="Recorded by the run, word for word" meta="21 findings on record." lead={...}>
```

| Property | Meaning |
|---|---|
| `id` | As in the table; sets the anchor and, without `title`, the heading |
| `origin` | The layer of what the section says. Words of a digest are `post_hoc_analysis`, with `layer={RETOLD}` |
| `layer` | A fuller wording of the layer |
| `title`, `aside` | The heading in two tones: bright, then dimmed. An `aside` says something; it is no count |
| `meta` | What there is, in numbers: one quiet line under the title |
| `check` | The retold items. If a second model checked none of them, that stands beside the layer |
| `lang` | The language of `aside`, if it comes from a digest |
| `lead`, `className`, `children` | One introduction, and the content (about 1008 px wide at 1440, 1248 px at 1920) |

`<More href>` in the same file is the line under a list that shows the first few.

### Slots of Research

A tool is one file in `src/research/tools/` with one named export and no properties. `TOOLS` in `src/app/tools.tsx` is the only list: `id`, `label`, `hint`, `group`, `icon`, `layer` (or a function of the parameters), `has(bundle)`, `view`.

| Tool | File | Export | Mounts |
|---|---|---|---|
| Evidence | `evidence.tsx` | `EvidenceTool` | `research/evidence/` |
| Argument | `argument.tsx` | `ArgumentTool` | `research/argument/` |
| Timeline | `timeline.tsx` | `TimelineTool` | `views/timeline.tsx` |
| Hypotheses | `hypotheses.tsx` | `HypothesesTool` | `views/hypotheses.tsx` |
| Benchmark | `benchmark.tsx` | `BenchmarkTool` | `views/benchmark.tsx` |
| Decision study | `decision-study.tsx` | `DecisionStudyTool` | `views/decision.tsx`, `views/decision-study.tsx` |
| Reports | `reports.tsx` | `ReportsTool` | `views/reader-report.tsx`, `views/research-report.tsx` |
| Provenance | `provenance.tsx` | `ProvenanceTool` | itself, with `research/provenance.ts` |

A tool starts with `<ViewHeader title lead>`: the `h1` is the word of the sidebar, with the layer from `TOOLS` beside it. Its parts follow as `Tabs`; other ways to show a part, and actions such as Print, go into `actions` of `TabsList`. A tool without material shows an `EmptyState`, and the sidebar marks it as empty. The workspace gives it an `@container` of up to 96 rem and a base size of 15 px, and has the switcher and the run picker. `BarSet`, `DataTable`, `Section`, `LayerBlock`, `Tabs` and `EmptyState` are meant for the inside.

### Evidence panel

`src/evidence/`. Any component opens it; nobody renders it.

```tsx
const { open, current, close, replace, back, pinned, pin } = useEvidence();
open("F3");        // looked up in the run around the component; returns false when it leads nowhere
open("C:F3");      // or open("F3", "C")
```

For every kind of object it shows, in this order: the claim with its layer and status in words; the exact quotations inside their whole passages, with source and lines, or, where the object quotes nothing itself, those of what it is built on (`quotesBehind`), and under an open question what else stands behind the same sentence; the recorded wording; who said what against it. Links, history and identifiers stand behind "Record details", closed in the Reader and open in Research. `open(ref, arm, trail)` takes the ids of everything behind one sentence, which the panel then goes through ("Evidence 1 of 5"). "Follow it in Research" goes where `researchHref(target)` says. `close()` gives the focus back to the opener and, if that has left the screen, the scroll position. From 1340 px on the panel stands beside the page, which gives it its width (`html[data-panel]`), stays usable and keeps the claim that was clicked at its height in the window; from 768 px it is a sheet from the right, below that a sheet from below with a handle. In Research an object can be pinned. The element has `data-object="D:F3"`, which the tests use.

The claim of the hero figure opens as `pivot:<lang>` (`pivotRef` in `src/lib/resolver.ts`): the whole claim, the passages about it and what the record does not have. The exporter accepts at most 120 characters, and no more fit into the circle (`CLAIM_LIMIT`); a longer sentence in an older bundle is drawn whole on a card. No reference in a bundle can name it, so the search leaves it out.

### Citations

`src/components/shared/citation.tsx`, for the Reader:

```tsx
<p>{item.text}<Cite refs={item.refs} /></p>            // one small number, no space in front; it opens all of the sources
<Cite refs={["F3"]}>his one reply</Cite>              // the phrase does the same
```

The numbers run from 1 in reading order: `CitationNumbers` asks the page itself in which order the markers stand, first those in sight, then those in folded parts, so nothing has to be listed anywhere and opening a part changes no number. The same sources have the same number everywhere. Inside a link or a `Panel href` a citation is not allowed, because buttons cannot stand in links. In Research use `RefLink` and `RefList`, which show identifiers.

### Command palette

`src/components/ui/command-palette.tsx` is the part without knowledge: `open`, `onOpenChange`, `label`, `placeholder`, `search(query) => { groups: { name, commands }[], total? }`, `empty(query)`. A command has `id`, `label`, `meta`, `icon`, `lang`, `onSelect`; `onSelect` runs after the focus is back on the opener. `src/app/palette.tsx` fills it with sections, tools, the digest and `findObjects`. Sections and tools appear in it by themselves.

Keys: `⌘K` or `Ctrl K` everywhere; `J` and `K` for the next and the previous section, `R` for the other half. The letters do nothing in fields, lists, trees and dialogs, and can be switched off in the settings.

### Components

| Part | Use |
|---|---|
| `Bento`, `Panel` (`ui/panel.tsx`) | `<Panel title span={5} spanMd={12} origin href as>`. `span` counts columns of twelve from 1100 px on, `spanMd` from 700 px on; on phones a panel is full width. `href` makes the whole panel a link whose name is the title |
| `Button`, `ButtonLink` (`ui/button.tsx`) | `variant` primary, secondary, ghost, quiet; `size` xs to lg; `icon`, `iconRight`. One primary button per place |
| `SegmentedControl` | `label`, `segments: { value, label, href? }[]`, `value`, `onChange`, `size`, `fill`. With `href` a `nav` of links |
| `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` | Parts of a tool |
| `Tooltip`, `Kbd`, `EmptyState` | `<Tooltip text>` around one control; `<Kbd onButton>` on the main button; `<EmptyState title description actions help size>`: what is missing in plain words, one sentence, one way on; counts and exporter options go into `help` |
| `Headline` (`shared/two-tone.tsx`) | The `h1`: first sentence, or what stands before a colon or semicolon, dimmed; the rest bright on its own line; smaller from 41 characters on, and again from 91 |
| `Clamp`, `Shortened`, `Statement` (`shared/clamp.tsx`) | The whole sentences that fit into a few lines, and "More" only where at least two lines would be hidden; the same by characters inside a button, where "More" is a word; a first sentence set large with the rest under it |
| `RecordedText` (`shared/recorded.tsx`) | A recorded sentence in Research, word for word, its identifiers as links |
| `wayNames` (`lib/ways.ts`) | The one name of a way of asking, in both halves; `short` for narrow cells |
| `LayerMark`, `LayerBlock`, `LayerObject`, `ViewLayer` (`shared/layer-mark.tsx`) | The layer as square and word, beside a passage of text, at the foot of one object, of a whole tool |
| `ClassWord`, `StatusWord` | What a claim rests on (`plain` for the Reader), what became of it. `<StatusWord status="contested">Still stands</StatusWord>` |
| `Participant` (`shared/participant.tsx`) | `<Participant id first>objected</Participant>`; `first` for the first participant of the run |
| `DiffText`, `DiffLines` (`shared/diff.tsx`) | `<DiffText segments side>` for recorded wordings, in one text or one side at a time; one text where `diff.inline` is true, side by side where `diff.marked` is. `<DiffLines before after lang>` for the plain sentences of a digest: "Before" and "After", with marks only where the two are nearly the same |
| `BarSet`, `UnitStrip` (`shared/charts.tsx`) | `bars: { name, value, text, marked? }[]`, `value: null` with the reason as `text`, `stopped` for a run that did not finish; `groups: { name, count, fill }[]` with `fill` solid, half, soft, open, dashed, marked. At most one marked bar |
| `StoppedRuns` (`shared/stopped.tsx`) | Under a comparison of effort: which runs stopped, and why. Nothing when all finished |
| `BarPanel`, `DataTable`, `Facts`, `Section` | A bar set with a heading; a table (`marked` for one row); name and value pairs; a part of a tool |
| `QuoteList`, `QuoteBlock`, `Passage`, `Marked` (`shared/quote.tsx`) | Exact words. `whole` puts them into the whole passage |
| `DisclosureSection`, `DisclosureLine`, `openDisclosure(id)` | Parts that open on demand; `lazy` for canvases. Closed parts are printed, except lazy ones |
| `RecommendationPart`, `Steps`, `Conditions` (`shared/recommendation.tsx`) | A recommendation, in the Reader and in Research |
| `LongText`, `splitLead`, `Contents`, `Markdown`, `Select` | First sentence and rest, never cut inside a sentence; table of contents of a report; prose; menu |

### Tokens and classes

The app has one layout and two appearances, each with a light and a dark theme. The appearance is `data-appearance` on the root, the theme the class `dark`; `src/app/settings.ts` sets both. They are chosen in the settings of the top bar or in the palette ("Switch to Glow"), and only the choice is stored.

- **Mono**, the default: pure black or white, white (or black) as the emphasis, blue for "you are here" and "this opens". The only light is the rim behind the hero circle.
- **Glow**: blue-grey, panels with a light upper edge, violet, light behind the hero figure and the head of the window of changes, a gradient in the bright half of the hero headline and in no other text.

`src/styles/tokens.css` has one block of the same names for each of the four. No component names a colour, and a test looks for that. Red (`--critical`) is for files, fields and quotations that are wrong.

| Token (Tailwind name) | Use |
|---|---|
| `--background`, `--panel`, `--panel-top`, `--raise`, `--popover` | Ground; a panel, drawn from `-top` down to `--panel`; raised strip; what floats |
| `--muted`, `--accent`, `--segment` | Hover; the fill of what is chosen; the chosen part of a segmented control |
| `--strong`, `--foreground`, `--muted-foreground`, `--faint` | Text, from loudest to quietest |
| `--button`, `--button-foreground` | The main button |
| `--border`, `--border-strong`, `--dash`, `--control` | Hairline; hover and dividers that matter; dashed edges; outline of fields |
| `--primary` | Text and links in the one hue, focus ring |
| `--primary-fill`, `--on-fill`, `--primary-soft`, `--primary-line` | A dot, active rule or switch; what lies on it; a tint; the underline of links |
| `--chart`, `--chart-soft`, `--unit`, `--mark` | Bars; quiet units; solid units; the one marked bar |
| `--highlight`, `--added`, `--added-sign` | New words; the line that came and its plus sign |
| `--headline-first`, `--headline-from`, `-via`, `-to` | The quiet half of the hero headline; the gradient of the bright half, in Mono three times one colour |
| `--claim-top`, `--claim`, `--claim-line`, `--claim-light`, `--wire` | The claim of the hero figure: fill, edge and light; the lines beside it |
| `--grid`, `--glow` | Behind the hero: a grid in Mono, light in Glow. The other is `transparent` |
| `--veil`, `--backdrop`, `--bar`, `--float`, `--sheen` | Behind the palette; behind sheets; the top bar; shadow of what floats; edge and shadow of a panel |
| `rounded-button`, `rounded-track`, `rounded-segment` | 8, 9 and 6 px in Mono, round in Glow |
| `rounded-control` 8, `rounded-panel` 12, `rounded-float` 16 px | Corners; the last two are 16 and 20 in Glow |
| `--page`, `--gutter`, `--bar-height`, `--panel-width`, `--measure` | 1240 px (1480 from 1800 px on), 24 (20 on phones), 60, 456, about 68 characters |
| `--space-panel`, `--space-gap`, `--space-head`, `--space-section` | 24 (20), 12, 28, 128 (88) px |
| `--dur-state`, `-reveal`, `-trace`, `-expand`, `-panel`, `-crossfade`; `--shift-panel` | 140 to 320 ms, 20 px; all 0 with less motion |

| Class | Use |
|---|---|
| `type-hero`, `type-hero-long`, `type-hero-longest` | 36 to 88, 34 to 56 and 28 to 44 px, by the width of the window. `Headline` chooses |
| `type-display` | Title of a section of the Reader, 31 to 44 px |
| `type-title`, `type-verdict`, `type-section` | Title of a tool, a recommendation, a heading inside (20 px) |
| `type-lead`, `type-statement`, `type-body`, `type-small`, `type-note`, `label` | 17, 16 medium, 16 (14 in Research), 14, 13, 13 medium. With 11 px for the smallest marks these are all sizes there are; a test looks for others |
| `machine`, `num` | Mono, for identifiers; numbers of a table, in sans with figures of one width, at the right |
| `measure`, `page`, `bento`, `panel`, `float`, `link`, `dimmed` | Width for reading; page width; grid; cell; floating surface; text link; the quiet half of a headline |
| `object`, `layer-block`, `layer-mark` with `data-origin` | One object, a passage, the square before the word of a layer; a double edge for a recommendation |
| `quoted`, `diff-removed`, `diff-added` | Exact words inside a passage; struck; tinted |
| `appear`, `expand`, `slide-in`, `pop-in`, `found-once` | Movement |

To add an appearance:

1. Add its value and label to `Appearance`, `APPEARANCES` and the setting in `src/app/settings.ts`. The menu and the palette list it by themselves.
2. In `tokens.css`, add `:root[data-appearance="x"]` and `.dark[data-appearance="x"]` inside `@media not print`, with every colour of `.dark`. Text and what it stands on must be `#rrggbb`.
3. Add both selectors to `LOOKS` in `tests/unit/contrast.test.ts` and the value to the loop in `smoke.spec.ts`.
4. `src/reader/summary/figure.tsx` is the only component that is drawn in two ways. Choose the circle or the card there, or add a third drawing of the same data.

Paper is always the light Mono. With forced colours the system's own replace the tokens, gradients and light go, and charts keep their marks.

`cn()` knows Tailwind's names only: write `type-note`, not `text-note`, and do not put `text-[13px]` beside a `type-*` class, because the utility wins.

### Tests

| File in `tests/e2e/` | Holds |
|---|---|
| `smoke.spec.ts` | The frame: both halves, the bar, evidence, palette, addresses, storage, the sideways check at 390, 768, 1440 and 1920 px in both themes, and both appearances at 390 and 1440 px |
| `reader.spec.ts` | What the Reader promises: the first screen without scrolling, citations, the review window, the keyboard, bundles without a digest or an analysis |
| `argument-evidence.spec.ts` | The argument and the passages |
| `research.spec.ts` | The other tools |

All use `helpers.ts`, whose `test` fails on any console warning and any request to another origin. `demo()` in the fixtures is the demonstration without its digest, `published()` the file as it is. A new section or tool is covered by `tests/unit/structure.test.ts`.
