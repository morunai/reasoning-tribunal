import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import { validatorModule } from "./scripts/validator.mjs";

const HOST = "127.0.0.1";

/** Everything the page may load comes from its own origin. See README.md, "Network and storage". */
const csp = (script: string) =>
  [
    "default-src 'self'",
    "connect-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `script-src ${script}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");

/**
 * The policy as a meta tag. Only `pnpm dev` allows inline scripts, because React's fast refresh puts one in the page.
 * The build and `pnpm private` use the strict form.
 */
function contentSecurityPolicy(fastRefresh: boolean): Plugin {
  return {
    name: "content-security-policy",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const policy = csp(fastRefresh ? "'self' 'unsafe-inline'" : "'self'");
        return html.replace("<!-- csp -->", `<meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

/**
 * Compiles the bundle schema into plain JavaScript when the app is built. Compiling it in the browser would need
 * `unsafe-eval`, which the policy above refuses.
 */
function bundleValidator(): Plugin {
  const id = "virtual:bundle-validator";
  const schema = fileURLToPath(new URL("./schema/bundle.schema.json", import.meta.url));
  return {
    name: "bundle-validator",
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load(source) {
      if (source !== `\0${id}`) return;
      this.addWatchFile(schema);
      return validatorModule(JSON.parse(readFileSync(schema, "utf8")));
    },
  };
}

/**
 * Libraries put links to their documentation into error messages. They are never requested, but the check of the build
 * refuses every web address, so the scheme is taken off the ones known to be there. Any other address fails the check.
 */
function plainDocumentationLinks(): Plugin {
  const known = /https?:\/\/(?=(?:react\.dev|redux\.js\.org|redux-toolkit\.js\.org|github\.com\/syntax-tree|bit\.ly|tailwindcss\.com|reactflow\.dev|rolldown\.rs)\b)/g;
  return {
    name: "plain-documentation-links",
    enforce: "post",
    generateBundle(_, files) {
      for (const file of Object.values(files)) {
        if (file.type === "chunk") file.code = file.code.replace(known, "");
        else if (file.fileName.endsWith(".css")) file.source = String(file.source).replace(known, "");
      }
    },
  };
}

/** Ships the notices of what is copied into this repository or bundled as a font. Vite writes those of the packages. */
function copiedNotices(): Plugin {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8").trim();
  return {
    name: "copied-notices",
    generateBundle() {
      const parts = [
        ["Knowns UI Free", "./src/components/ui/knowns/LICENSE"],
        ["shadcn/ui", "./src/components/ui/LICENSE"],
        ["Geist", "./node_modules/@fontsource-variable/geist/LICENSE"],
        ["Geist Mono", "./node_modules/@fontsource-variable/geist-mono/LICENSE"],
      ] as const;
      const source = parts.map(([name, path]) => `${name}\n${"=".repeat(name.length)}\n\n${read(path)}\n`).join("\n\n");
      this.emitFile({ type: "asset", fileName: "licenses/copied.txt", source });
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const fastRefresh = command === "serve" && mode === "development";
  return {
    base: "./",
    plugins: [...(fastRefresh ? [react()] : []), tailwindcss(), bundleValidator(), contentSecurityPolicy(fastRefresh), plainDocumentationLinks(), copiedNotices()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) }, dedupe: ["react", "react-dom"] },
    // Only reached through the compiled schema and through parts that load late. Found during the first visit, they would make
    // the development server bundle again and reload the page, with two copies of React for a moment.
    optimizeDeps: { include: ["ajv/dist/runtime/ucs2length.js", "@xyflow/react", "react-markdown", "remark-gfm"] },
    define: { __PRIVATE_SERVER__: JSON.stringify(mode === "private") },
    // Console messages can quote a private bundle that was opened by hand. Vite would copy them into an agent's terminal.
    server: { host: HOST, port: 5173, strictPort: true, cors: false, forwardConsole: false },
    preview: { host: HOST, port: 4173, strictPort: true, cors: false },
    build: {
      sourcemap: false,
      // The policy allows fonts from files only, not from inside the style sheet.
      assetsInlineLimit: 0,
      target: "es2023",
      chunkSizeWarningLimit: 1200,
      license: { fileName: "licenses/packages.md" },
      rolldownOptions: {
        // Libraries mark files for server rendering, which does not apply here.
        onwarn: (warning, warn) => warning.code !== "MODULE_LEVEL_DIRECTIVE" && warn(warning),
      },
    },
    test: { environment: "node", include: ["tests/unit/**/*.test.{ts,tsx,mjs}"], setupFiles: ["tests/unit/setup.ts"] },
  };
});
