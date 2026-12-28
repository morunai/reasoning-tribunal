# Results dashboard

A local page that shows one [result bundle](../docs/bundle.md): the material, what each tribunal run recorded, what every arm of the benchmark cost, and the reports. It has no server part. It reads one JSON file and sends nothing.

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

The build in `dist/` works from any static file server and any folder, because views are addressed by hash (`#/evidence`). It does not work from `file://`, where browsers block reading the bundle.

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
- Two preferences are stored in `localStorage`: the theme and the motion switch. Page titles and addresses hold no text of the bundle, because browsers keep both in their history. Addresses can hold references such as `D:F3`.

## `check:public`

It fails when

- one of these does not have its SHA-256 in `public-allowlist.json`: any file in `public/`, any file in `dist/` that is not built code or a font of the installed packages, a picture anywhere in the repository, a file of data (JSON, CSV, text, Markdown and the like) in `src/`. Add an entry only after looking at the file, and write in `reviewed` what was looked at. A note that says that no person has read the file is repeated in the output; it does not fail the check.
- any file that Git tracks or would add, or a file in `dist/`, holds a bundle that is not marked `synthetic: true`: as JSON, as lines of JSON, or written into code
- an exported report of a private bundle lies among those files
- `dist/` has a source map, a font from elsewhere, or a web address. Twenty names of XML namespaces and schema types are allowed, word for word: they are in the code of React, React Flow and ELK, and nothing requests them. The build takes `https://` off the documentation links in the error messages of libraries.
- a log or a recording of a test run lies among those files, or Git does not ignore the places where they are written
- a private term occurs in a file that Git would track, or in `dist/`. Terms are also found behind `\uXXXX` escapes, without their accents (from six letters on), with markup or hyphens between the words, and in UTF-16. This runs only when `TRIBUNAL_PRIVATE_TERMS` holds the path of a list: `{"terms": [{"term": "...", "variants": ["..."]}], "extra_terms": ["..."]}`. The output gives file, line and the position of the term in the list, never the term. Without a list the check says so.

It cannot read text in pictures or recognise a name that is not on the list. Built scripts and styles in `dist/` are accepted by their name and searched for web addresses, whole bundles and listed terms: a part of a private bundle that somebody copies into a source file by hand passes. Other data in `docs/` and `examples/` needs no entry.

The workflow `checks` runs the unit tests and `pnpm build`, which ends with this check, without a list of terms. Run it with the list yourself before a push; the list must never be given to the workflow.

## How it is put together

```
src/app/          shell, routes, open bundle, selected run, search, theme and motion
src/inspector/    the panel that shows one object
src/views/        one file per view; the larger views keep their parts in a folder of the same name
src/components/   shared parts; ui/ holds copied components, see THIRD_PARTY.md
src/styles/       tokens.css holds every colour, font and duration
src/lib/          pure functions: loading, resolver, selectors, narrative (what the Reader tells), labels, report
tests/            unit/ and e2e/; fixtures/bundles.ts has a synthetic bundle with every optional part
```

`src/lib/bundle-types.ts` is generated by `scripts/bundle_types.py` in the repository root. Do not edit it.

### Adding a view

1. **Component.** Write `src/views/<name>.tsx` with a named export that takes no properties. Start with `<ViewHeader title="..." />`; its heading is what the tests look for.
2. **Route and navigation.** `ROUTES` in `src/app/routes.tsx` is the only list. The navigation, the search and the page title read it. Set `view` to `page(() => import("@/views/<name>"), "<Export>")`. `layer` is what the status line, or on narrow screens the line above the title, shows for the view.
3. **Test.** Add a text that only the finished view shows to `VIEWS` in `tests/e2e/smoke.spec.ts`. `full()` in `tests/fixtures/bundles.ts` has dated entries, hypotheses, a decision, a study and reader reports; `bare()` has the runs alone. The texts in `VIEWS` must hold for the demonstration as it is.
4. **Licences.** List new packages in `THIRD_PARTY.md`.

What a view can use:

| Need | Use |
|---|---|
| The bundle | `const { bundle, resolver } = useBundle()` |
| The run chosen in the header | `const { selected, arms } = useArms()`; `selected` is null when no tribunal run has a result |
| An object by reference | `resolver.resolveRef("F3", armId)`; the default run is `bundle.primary_arm`. Takes `C:F3`, `claude.X1`, `OQ1`, `H1`, entry ids. Returns an object with `kind`, `id`, `origin`, `text` and typed `data`, or null |
| What points at an object | `resolver.backlinks(ref, armId)`; for entries `resolver.citations(entryId, armId)` |
| The inspector | `const { open, current, close } = useInspector(); open("F3")`. A node of the graph opens with `open(node.ref, armId)` |
| A reference on screen | `<RefLink to="F3" />` or `<RefList refs={...} />` |
| References that belong to another run | Wrap the part in `<ArmScope arm={...}>`. Text written after the run means the primary run: `<ArmScope arm={bundle.bundle.primary_arm}>` |
| Parameters in the address | `useLocation().params`, `navigate(path, { ... })`, `href(path, { ... })`. References only, never text |
| The three layers | `<LayerObject origin={item.origin}>` for one object, `<Section origin=...>` or `<OriginBlock origin=...>` for a group |
| Words for codes | `src/lib/labels.ts` |
| A link of a hypothesis with its review | `ReviewedLinkItem` in `src/inspector/details.tsx` |
| What a reviewer made of a link | `ReviewMark`, the only place that draws it; `tallyLinks` and `tallyText` in `src/lib/selectors.ts` for counts |
| The focus after a control removes itself | `focusAfter` in `src/app/focus.ts`; for buttons that run out, `aria-disabled` instead of `disabled` |
| Quotes, findings, tables, bars, prose, long notes, menus | `QuoteList`, `CaseNote`, `DataTable`, `BarPanel`, `Markdown`, `LongText`, `Select` in `src/components/shared/` |
| Short blocks, parts that open on demand, status | `BriefBlock`, `DisclosureSection`, `DisclosureLine`, `StatusTag`; see [Design round 2](#design-round-2) |
| Shapes and stamps | `ClassGlyph`, `FlagGlyph`, `KindGlyph` for a canvas; `ClassTag`, `FlagTag`, `OriginTag` with the word |
| Whether things may move, and for how long | `isStill()` or `useStill()` from `src/app/settings.ts`, `motionMs("trace")` from `src/app/motion.ts`; style sheets are covered by `html[data-motion="reduced"]` |

To let the inspector show a new kind of object, add it to `Resolved` in `src/lib/resolver.ts`, to `KIND` in `src/lib/labels.ts` and to `Details` in `src/inspector/details.tsx`. Options, assumptions and rules of a decision are not resolvable today, because no reference may name them.

### Rules for the screen

- Every number says what it counts and what it does not show. No scores, rankings, winners, weights or probabilities.
- An empty list in a bundle means that nothing is listed there, not that there is nothing. Say the first.
- Scores and links keep who gave them: show every assessor and every review status, never one of several.
- Charts that stand side by side for comparison share one axis (`max` of `BarPanel`).
- Every chart stands next to a table with the exact numbers.
- Every object shows its layer as a label and a line style, never as colour alone.
- Text and surface colours keep a contrast of 4.5 to 1 in both themes; `tests/unit/contrast.test.ts` computes it.

## The look

A console for examining evidence: dark blue-black or cool paper surfaces, 1px lines, one cyan for structure. It is an original design. Every value is a token in `src/styles/tokens.css`; components name tokens, never colours.

| Token | Use |
|---|---|
| `--background`, `--panel`, `--popover` | Canvas, surface, active object: from back to front, nearer is lighter |
| `--muted`, `--accent` | Strips and hover; the fill of what is chosen in a list or menu |
| `--foreground`, `--muted-foreground`, `--accent-foreground` | Text |
| `--primary` | Structure and selection |
| `--border`, `--border-strong`, `--grid-line` | Lines; the last one only behind charts and canvases |
| `--ep-<epistemic class>` | What a claim rests on, always with `ClassGlyph` or the word |
| `--rel-cites`, `--rel-challenges`, `--rel-objects`, `--rel-revises` | Recorded links, always with a legend or label |
| `--origin-<origin>` | The three layers, with a solid, dashed or double line |
| `--flag` | Amber: standing or contested. Nothing else is amber |
| `--critical`, `--mark`, `--chart` | Errors, search hits, bars |
| `--type-*`, `--measure`, `--dur-*`, `--ease-reveal`, `--chamfer`, `--radius` | Type, motion and geometry; see [Design round 2](#design-round-2) |

Classes in `src/styles/index.css`: `label` (sans, for names of things), `chamfer` (one cut corner: recorded by the run), `brackets` (around the one selected object), `wire` with `wire-trunk` (from a claim to its exhibits; `data-live` draws it), `resolve`, `pulse-once` (once, on a search hit), `dot-grid` (behind canvases), `prose-book`.

Glyphs: filled hexagon for a quoted document, circle with a core for a self-report, triangle for an inference, diamond for a hypothesis, square with a diagonal for a value judgment, broken circle for unresolved, flag for a challenge (filled while it stands).

Movement has a reason: brackets close in on a newly opened object, lines are drawn to its exhibits, counts run up once after loading. A reveal takes 220 ms, a change of state 120 ms, the counts 400 ms. Nothing loops. All of it is off when the system asks for reduced motion or the switch "Reduce motion" is on. It is in the status line, on narrow screens in the menu.

The look must not add precision that is not there: no meters, percentages or threat levels, and no scanning effect that suggests a measurement.

### Design round 2

The identity of the tool is where a statement comes from and what limits it, not its corners. Two things are told about an object, on two axes that never mix: its **layer** by line, its **status** by glyph and word.

**Type.** The mono face is for machine things only: ids, timestamps, names of runs and models, counts in tables. Everything read as language is sans, labels included.

| Class | Use | Token |
|---|---|---|
| `type-verdict` | The headline of a decision: 32 px, 24 px below 640 px | `--type-verdict` |
| `type-title` | Title of a view (`ViewHeader` sets it): 26 px, 22 px below 640 px | `--type-title` |
| `type-section` | Heading of a section: 18 px, 17 px below 640 px | `--type-section` |
| `type-lead` | A question or one-sentence summary: 19 px, 17 px below 640 px | `--type-lead` |
| `type-body` | Running text, 15 px at line height 1.6. The page's default, so it is needed only inside something smaller | `--type-body`, `--leading-body` |
| `type-note` | Notes and provenance, 13 px | `--type-note` |
| `label` | The name of a thing: sans, 12 px, semibold, as written | `--type-label` |
| `caps` | The words that head a brief block. Sparingly | `--type-caps` |
| `machine` | Ids and the like inside running text or a label | none; 0.92 of the text around it |
| `num` | Numbers in tables: mono, right-aligned. A header cell with it is sans | none |
| `measure` | The width for reading, about 74 characters of body text | `--measure` |

`cn()` knows Tailwind's names only: write `type-note`, not `text-note`, and do not put `text-[13px]` beside a `type-*` class, because the utility wins.

**Surfaces.** `bg-canvas` (the same as `bg-background`), `bg-surface` (`bg-panel`), `bg-active` (`bg-popover`, `--active`). Nearer is lighter in both themes. `bg-active` is for the one selected or inspected object. `contrast.test.ts` checks every text colour on the five surfaces and the size of the steps.

**First axis, the layer.** Readable in greyscale:

| Layer | Object | Block | In front of the word |
|---|---|---|---|
| Recorded by the run | solid left rule, cut corner | solid rule | bar |
| Written after the run | dashed outline | dashed rule | dashed square |
| Recommendation | double left rule | double rule | double bar |

| Part, in `src/components/shared/` | Use |
|---|---|
| `LayerObject` (`origin.tsx`) | `<LayerObject origin selected label as className>`: one object. `selected` lifts it and adds the brackets. The label stands at its foot; `label={false}` only if the object holds an `OriginTag` of its own |
| class `object` with `data-origin`, `data-selected` | The same for elements that a library draws. Add `brackets` with `data-selected` |
| `OriginTag` | The label with its line. `LayerTag` takes `"mixed"` as well |
| `Section origin="..."` (`layout.tsx`) | The layer in the heading line. Objects below keep their own lines; an `OriginBlock` around them is then not needed |
| `OriginBlock` | For text and tables without objects of their own |

**Second axis, the status.** `<StatusTag status="established | contested | unresolved | rejected">` and `StatusGlyph` in `status.tsx`; words and explanations in `OBJECT_STATUS` (`labels.ts`). Established is a neutral block, contested the amber flag, unresolved a broken circle, rejected a cross. None is green, because none says that something is true. `children` replaces the word: `<StatusTag status="contested">Still stands</StatusTag>`.

`findingStatus(finding)` in `selectors.ts` reads the status of a finding from recorded facts. It gives null when no word fits; show no status then, never a guess. It is not for hypotheses: a link that a second model confirmed does not establish anything.

`firstConfirmed(links)` gives the one link to show where only one fits. The bundle has no order of strength, so label it with `FIRST_CONFIRMED` ("first confirmed item, in the analysis' order").

**Geometry.** The cut corner means recorded by the run, and `LayerObject` sets it. `brackets` mean selected or under inspection. Everything else has square corners.

**Motion.**

| Token | Time | Class or use |
|---|---|---|
| `--dur-dim` | 150 ms | `dimmable`; with `data-dim` the element fades to `--dim` (0.35). Only while something is selected, since dimmed text is below the contrast for reading |
| `--dur-trace` | 320 ms for the whole path | `trace-edge` on a path with `pathLength="1"`; `--i` is its place in the order, `--n` the number of stretches. It uses the dash pattern, so put it on a line above a dashed one |
| `--dur-expand` | 180 ms | `expand` on what appears; `disclosure` has it already |
| `--dur-inspector`, `--shift-inspector` | 180 ms, 10 px | `slide-in`. For a sheet from below set `--shift-inspector: 0px` on it |
| `--dur-crossfade` | 180 ms | Nothing to do: `select()` of `useArms()` crossfades the page. Do not put the run into a React `key`, or objects lose their place |
| `--dur-state`, `--dur-reveal` | 120 ms, 220 ms | As before |

With less motion all of them are 0. Scripts read them with `motionMs("expand")`; it returns 0 then too.

**Brief block** (`brief-block.tsx`): what is read in seconds.

```tsx
<BriefGrid>
  <BriefBlock title="Rationale" items={reasons.map((r) => ({ text: splitLead(r.text)[0], refs: r.refs }))} empty="The verdict lists no reason." />
  <BriefBlock title="Next actions" numbered items={[{ text: "...", aside: "by Friday; can be undone" }]} empty="..." />
</BriefGrid>
```

Further properties: `note` (whose words these are, how they were chosen), `more` (how many are left out), `level` (2 or 3), `arm` on an item. `splitLead(text)` in `long-text.tsx` gives the first whole sentence and the rest, so nothing is cut inside a sentence. If a sentence is left out, the full text must be one step away.

**Parts that open on demand** (`disclosure.tsx`): `<DisclosureSection title hint origin defaultOpen lazy level id>` for a part of a view, `<DisclosureLine line>` for a line of provenance with the full note behind it. `hint` says what is inside ("7 reasons"). `lazy` is for canvases, which need a size. `openDisclosure(id)` opens one from elsewhere and moves the focus there. Closed parts are printed, except lazy ones. The class `disclosure` gives the same marker and movement to any `details`.

**Frame.** Below 900 px the header is one row: menu, case with the data label, the run (opens a sheet), search. Theme, Open bundle and Reduce motion are in the menu. There is no status line; `ViewHeader` shows the layer of the view above its title, so every view must use it. From 900 px on the status line stays.

**Path in the graph.** `src/views/graph/path.ts` computes it from recorded links only. It can hold less than `finding.trace`, which also counts premises found through an overlapping quote; the path bar says so.

**Timeline.** A header field `kind ...` (kept as a flag) gives a passage its own lane. A next action gets a place on the axis only if its `by_when` is a calendar date.
