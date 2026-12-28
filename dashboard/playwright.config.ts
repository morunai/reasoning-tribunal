import { defineConfig } from "@playwright/test";

/**
 * Runs against the production build: `pnpm build` first. Nothing is recorded, because a recording of a private bundle
 * would be a copy of it. The folder for results lies in node_modules, which neither Git nor the release audit reads.
 */
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "node_modules/.cache/playwright",
  reporter: "list",
  fullyParallel: true,
  use: { baseURL: "http://127.0.0.1:4173", trace: "off", video: "off", screenshot: "off" },
  webServer: { command: "pnpm preview", url: "http://127.0.0.1:4173", reuseExistingServer: false },
});
