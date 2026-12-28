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
src/lib/          pure functions: loading, resolver, selectors, labels, report
tests/            unit/ and e2e/; fixtures/bundles.ts has a synthetic bundle with every optional part
```

`src/lib/bundle-types.ts` is generated by `scripts/bundle_types.py` in the repository root. Do not edit it.

### Adding a view

1. **Component.** Write `src/views/<name>.tsx` with a named export that takes no properties. Start with `<ViewHeader title="..." />`; its heading is what the tests look for.
2. **Route and navigation.** `ROUTES` in `src/app/routes.tsx` is the only list. The navigation, the search and the page title read it. Set `view` to `page(() => import("@/views/<name>"), "<Export>")`. `layer` is what the status line shows for the view.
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
| The three layers | `<OriginBlock origin={item.origin}>` around every object or group of objects |
| Words for codes | `src/lib/labels.ts` |
| A link of a hypothesis with its review | `ReviewedLinkItem` in `src/inspector/details.tsx` |
| What a reviewer made of a link | `ReviewMark`, the only place that draws it; `tallyLinks` and `tallyText` in `src/lib/selectors.ts` for counts |
| The focus after a control removes itself | `focusAfter` in `src/app/focus.ts`; for buttons that run out, `aria-disabled` instead of `disabled` |
| Quotes, findings, tables, bars, prose, long notes, menus | `QuoteList`, `CaseNote`, `DataTable`, `BarPanel`, `Markdown`, `LongText`, `Select` in `src/components/shared/` |
| Shapes and stamps | `ClassGlyph`, `FlagGlyph`, `KindGlyph` for a canvas; `ClassTag`, `FlagTag`, `OriginTag` with the word |
| Whether things may move | `isStill()` or `useStill()` from `src/app/settings.ts`; style sheets are covered by `html[data-motion="reduced"]` |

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

A console for examining evidence: dark blue-black or cool white surfaces, 1px lines, one cyan for structure. It is an original design. Every value is a token in `src/styles/tokens.css`; components name tokens, never colours.

| Token | Use |
|---|---|
| `--background`, `--panel`, `--popover`, `--muted`, `--accent` | Surfaces, from back to front; `--accent` is behind what is selected |
| `--foreground`, `--muted-foreground`, `--accent-foreground` | Text |
| `--primary` | Structure and selection |
| `--border`, `--border-strong`, `--grid-line` | Lines; the last one only behind charts and canvases |
| `--ep-<epistemic class>` | What a claim rests on, always with `ClassGlyph` or the word |
| `--rel-cites`, `--rel-challenges`, `--rel-objects`, `--rel-revises` | Recorded links, always with a legend or label |
| `--origin-<origin>` | The three layers, with a solid, dashed or double line |
| `--flag` | Amber: standing or contested. Nothing else is amber |
| `--critical`, `--mark`, `--chart` | Errors, search hits, bars |
| `--dur-state`, `--dur-reveal`, `--ease-reveal`, `--chamfer`, `--radius` | Motion and geometry |

Classes in `src/styles/index.css`: `label` (mono, uppercase, for names of things), `chamfer` (one cut corner on a main panel), `brackets` (around the one selected object), `wire` with `wire-trunk` (from a claim to its exhibits; `data-live` draws it), `resolve`, `pulse-once` (once, on a search hit), `dot-grid` (behind canvases), `prose-book`.

Glyphs: filled hexagon for a quoted document, circle with a core for a self-report, triangle for an inference, diamond for a hypothesis, square with a diagonal for a value judgment, broken circle for unresolved, flag for a challenge (filled while it stands).

Movement has a reason: brackets close in on a newly opened object, lines are drawn to its exhibits, counts run up once after loading. A reveal takes 220 ms, a change of state 120 ms, the counts 400 ms. Nothing loops. All of it is off when the system asks for reduced motion or the switch in the status line is on.

The look must not add precision that is not there: no meters, percentages or threat levels, and no scanning effect that suggests a measurement.
