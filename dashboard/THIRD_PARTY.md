# Third-party software

Nothing here is paid, and nothing needs a licence key. `pnpm licenses list --prod` prints the current list with every indirect package.

## Copied into this repository

### Knowns UI Free (MIT, Copyright (c) 2026 Knowns Lab)

Source: knowns-ui.com, repository `knowns-dev/knowns-ui` on GitHub, copied on 2026-12-28 with `pnpm dlx shadcn@latest add @knowns-ui/<name>`. The licence is kept next to the code in `src/components/ui/knowns/LICENSE` and is part of every build. **Only items of the free registry are used. No Pro item was installed.**

| Item | Files | Used for |
|---|---|---|
| `sheet` | `ui/knowns/sheet.tsx` | Evidence, contents and menu on narrow screens |
| `knowns-core` | `src/lib/knowns/utils.ts` | Class names |

Changes to the copies: `"use client"` lines were removed, the backdrop colour is a token, durations come from `src/styles/tokens.css`, and the close button is the app's own. `button`, `tabs`, `command-menu`, `kbd`, `empty`, `spinner` and `motion` were used until the redesign and have been deleted. The item `knowns-icons`, which holds logos of models, tools and sign-in providers that are **not** under the MIT licence, was never installed.

The copied code makes no network request. The browser tests fail on any request that leaves the page's origin.

### shadcn/ui (MIT, Copyright (c) 2023 shadcn)

`src/components/ui/table.tsx`. Changed: it uses the class name helper of this project. Licence: `src/components/ui/LICENSE`.

## Packages in the build

| Package | Version | Licence | Used for |
|---|---|---|---|
| @fontsource-variable/geist | 6.0.1 | OFL-1.1 | Text font, with Vietnamese |
| @fontsource-variable/geist-mono | 6.0.1 | OFL-1.1 | Font for identifiers and numbers, with Vietnamese |
| @xyflow/react | 13.1.0 | MIT | Canvases of the relation map and the decision map |
| clsx | 2.1.1 | MIT | Class names |
| lucide-react | 1.96.0 | ISC | Icons |
| react | 19.3.1 | MIT | User interface |
| react-dom | 19.3.1 | MIT | User interface |
| react-markdown | 10.1.0 | MIT | Renders Markdown without HTML |
| remark-gfm | 4.0.1 | MIT | Tables in Markdown |
| tailwind-merge | 3.7.3 | MIT | Class names |

With indirect packages: 118 MIT, 10 ISC, 2 OFL-1.1, 1 BSD-3-Clause. `pnpm build` writes the licence texts of what is really bundled to `dist/licenses/`.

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
