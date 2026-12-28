# Third-party software

Nothing here is paid, and nothing needs a licence key. `pnpm licenses list --prod` prints the current list with every indirect package.

## Copied into this repository

### Knowns UI Free (MIT, Copyright (c) 2026 Knowns Lab)

Source: knowns-ui.com, repository `knowns-dev/knowns-ui` on GitHub, copied on 2026-12-28 with `pnpm dlx shadcn@latest add @knowns-ui/<name>`. The licence is kept next to the code in `src/components/ui/knowns/LICENSE` and is part of every build. **Only items of the free registry are used. No Pro item was installed.**

| Item | Files | Used for |
|---|---|---|
| `button` | `ui/knowns/button.tsx` | Buttons |
| `tabs` | `ui/knowns/tabs.tsx`, `pill-track-utils.ts` | Benchmark lab |
| `sheet` | `ui/knowns/sheet.tsx` | Inspector and menu on narrow screens |
| `command-menu` | `ui/knowns/command-menu/` | Search |
| `kbd` | `ui/knowns/kbd.tsx` | Keys |
| `empty` | `ui/knowns/empty.tsx` | Empty states |
| `spinner` | `ui/knowns/spinner.tsx` | Needed by `button` and `command-menu` |
| `knowns-core` | `src/lib/knowns/utils.ts` | Class names and focus ring |
| `motion` | `src/lib/knowns/motion.tsx`, `motion-utils.ts`, `src/styles/knowns.css` | Needed by `tabs` |

Changes to the copies: shadows and large corners were removed where the app shows them; the line under the tabs moves at once; every duration of a copied component is at most 120 ms; `"use client"` lines were removed; `command-menu` has an optional `count` for its result line; the backdrop colour is a token. The shape of `empty` follows shadcn/ui, as its header says.

The badge, tooltip, accordion, segmented control, menu, input, textarea and alert were installed with these or tried, and deleted again because nothing uses them. The item `knowns-icons`, which holds logos of models, tools and sign-in providers that are **not** under the MIT licence, was never installed.

The copied code makes no network request. The browser tests fail on any request that leaves the page's origin.

### shadcn/ui (MIT, Copyright (c) 2023 shadcn)

`src/components/ui/table.tsx`. Changed: it uses the class name helper of this project. Licence: `src/components/ui/LICENSE`.

## Packages in the build

| Package | Version | Licence | Used for |
|---|---|---|---|
| @fontsource-variable/manrope | 6.0.0 | OFL-1.1 | Text font |
| @fontsource-variable/jetbrains-mono | 6.0.1 | OFL-1.1 | Font for references |
| @tanstack/react-table | 9.3.8 | MIT | Sorting and pages of the evidence table |
| @xyflow/react | 13.1.0 | MIT | Canvases of the argument graph, the relation map and the decision map |
| class-variance-authority | 0.7.1 | Apache-2.0 | Variants of the copied button |
| clsx | 2.1.1 | MIT | Class names |
| elkjs | 0.12.2 | EPL-2.0 OR GPL-3.0-or-later | Arranges the argument graph; used under EPL-2.0 |
| lucide-react | 1.96.0 | ISC | Icons |
| react | 19.3.1 | MIT | User interface |
| react-dom | 19.3.1 | MIT | User interface |
| react-markdown | 10.1.0 | MIT | Renders Markdown without HTML |
| recharts | 3.11.3 | MIT | Bars |
| remark-gfm | 4.0.1 | MIT | Tables in Markdown |
| tailwind-merge | 3.7.3 | MIT | Class names |

With indirect packages: 144 MIT, 18 ISC, 2 OFL-1.1, 1 Apache-2.0, 1 BSD-3-Clause, 1 MIT AND ISC AND BSD-3-Clause, 1 EPL-2.0 OR GPL-3.0-or-later. All but the last (elkjs) are MIT, ISC, BSD, Apache-2.0 or OFL. `pnpm build` writes the licence texts of what is really bundled to `dist/licenses/`.

### elkjs (EPL-2.0)

elkjs is offered under EPL-2.0 or GPL-3.0-or-later; it is used here under EPL-2.0. It is not modified. Its worker, `elk-worker.min.js`, is copied into the build byte for byte as a file of its own and is loaded only when the argument graph is drawn as a canvas. Source: repository `kieler/elkjs` on GitHub, version 0.12.2, and the Eclipse Layout Kernel it is made from.

### React Flow (MIT)

React Flow normally shows a link to its site on every canvas, and its makers ask projects to keep it; the licence does not require it. This app holds no links to other sites, so the link is hidden and the text below each canvas names React Flow instead.

## Packages for building and testing only

| Package | Version | Licence | Used for |
|---|---|---|---|
| @playwright/test | 1.66.1 | Apache-2.0 | Browser tests |
| @tailwindcss/vite | 4.3.5 | MIT | Styles |
| @types/node | 26.6.12 | MIT | Types |
| @types/react | 19.3.4 | MIT | Types |
| @types/react-dom | 19.3.0 | MIT | Types |
| @vitejs/plugin-react | 6.4.0 | MIT | Fast refresh in development |
| ajv | 8.21.0 | MIT | Compiles the schema; a small helper of it is in the build |
| tailwindcss | 4.3.5 | MIT | Styles; its base styles are in the build |
| typescript | 7.1.2 | Apache-2.0 | Type check |
| vite | 8.4.6 | MIT | Build and local servers |
| vitest | 5.1.2 | MIT | Unit tests |

Indirect ones include `lightningcss` (MPL-2.0) and `graceful-fs` (BlueOak-1.0.0). They run during the build, unmodified, and are not part of it.
