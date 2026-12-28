import { expect, test as base, type Page } from "@playwright/test";
import { full } from "../fixtures/bundles";

/** Fails a test on any console message of weight, any page error and any request that leaves the page's own origin. */
const test = base.extend<{ watched: void }>({
  watched: [
    async ({ page, baseURL }, use) => {
      const wrong: string[] = [];
      page.on("console", (m) => ["error", "warning"].includes(m.type()) && wrong.push(`console ${m.type()}: ${m.text()}`));
      page.on("pageerror", (error) => wrong.push(`page error: ${error.message}`));
      page.on("request", (request) => {
        const url = request.url();
        if (!url.startsWith(`${baseURL}/`) && !/^(?:data|blob):/.test(url)) wrong.push(`request to ${url}`);
      });
      page.on("websocket", (socket) => wrong.push(`socket to ${socket.url()}`));
      await use();
      expect(wrong).toEqual([]);
    },
    { auto: true },
  ],
});

/** Path, heading and something that only the finished view shows. */
const VIEWS = [
  ["overview", "Overview", "What the runs recorded"],
  ["evidence", "Evidence", "13 passages in all"],
  ["graph", "Argument graph", ""],
  ["timeline", "Timeline", ""],
  ["hypotheses", "Hypotheses", ""],
  ["decision", "Decision", ""],
  ["benchmark", "Benchmark lab", "Relative to arm A"],
  ["benchmark?tab=record", "Benchmark lab", "How the 35 challenges of run D ended"],
  ["benchmark?tab=answers", "Benchmark lab", "The neutral copy made for scoring"],
  ["benchmark?tab=study", "Benchmark lab", "This bundle has no decision study"],
  ["reader", "Reader report", "This bundle has no reader report"],
  ["research", "Research report", "Reproducibility"],
] as const;

const choose = async (page: Page, label: string, option: string) => {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).click();
};

const openFull = async (page: Page) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles({ name: "full.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(full())) });
  await expect(page.getByText("Crossroads with invented analysis").first()).toBeVisible();
};

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width}x${height}, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("every view of the demonstration", async ({ page }) => {
        await page.goto("/");
        await expect(page.getByText("Synthetic demonstration data", { exact: true })).toBeVisible();
        expect(await page.locator("html").evaluate((html) => html.classList.contains("dark"))).toBe(colorScheme === "dark");
        for (const [path, title, text] of VIEWS) {
          await page.goto(`/#/${path}`);
          await expect(page.getByRole("heading", { level: 1, name: title, exact: true }).first()).toBeVisible();
          if (text) await expect(page.getByRole("main").getByText(text).first()).toBeAttached();
          const overflow = await page.evaluate(() => {
            const main = document.querySelector("main")!;
            return Math.max(main.scrollWidth - main.clientWidth, document.documentElement.scrollWidth - window.innerWidth);
          });
          expect(overflow, `${path} is wider than the screen`).toBeLessThanOrEqual(0);
        }
      });

      test("the inspector opens, follows a link, goes back and closes", async ({ page }) => {
        await page.goto("/");
        const opener = page.getByRole("button", { name: "Finding F1", exact: true }).first();
        await opener.click();
        const inspector = width > 1000 ? page.getByRole("complementary", { name: "Inspector" }) : page.getByRole("dialog", { name: "Inspector" });
        await expect(inspector.getByRole("heading", { level: 2 })).toHaveText("Finding F1 in run D");
        await expect(inspector.getByText("Recorded by the run")).toBeVisible();
        await inspector.getByRole("button", { name: "Input passage context:7" }).first().click();
        await expect(inspector.getByRole("heading", { level: 2 })).toHaveText("Input passage context:7");
        await expect(inspector.getByText("Quoted in run C")).toBeVisible();
        await inspector.getByRole("button", { name: "Back to the previous object" }).click();
        await expect(inspector.getByRole("heading", { level: 2 })).toHaveText("Finding F1 in run D");
        await page.keyboard.press("Escape");
        await expect(inspector).toBeHidden();
        await expect(opener).toBeFocused();
      });

      test("a bundle with analysis, study and reader reports", async ({ page }) => {
        await openFull(page);
        await page.goto("/#/reader");
        await expect(page.getByRole("heading", { name: "What the runs found" })).toBeVisible();
        await expect(page.getByText("F99 (not found)")).toBeVisible();
        await page.getByRole("button", { name: "Hypothesis H1" }).click();
        await expect(page.getByText("Written after the run", { exact: true }).first()).toBeVisible();
        await page.getByRole("button", { name: "Close inspector" }).click();
        await choose(page, "Language and edition", "Vietnamese, private");
        await expect(page.getByRole("heading", { name: "Tóm tắt" })).toBeVisible();
        await page.goto("/#/benchmark?tab=study");
        await expect(page.getByText("Accept the post").first()).toBeVisible();
        await expect(page.getByText("chooses the status quo")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("contentinfo", { name: "Status" })).toContainText("Recommendation");
        await page.goto("/#/evidence");
        await choose(page, "Thread", "garden");
        await expect(page.getByRole("status").filter({ hasText: "2 of 16 passages shown" })).toBeVisible();
      });
    });
  }
}

test("wide: navigation, inspector and search by keyboard alone", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Finding F1", exact: true }).first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { level: 2 })).toBeFocused();
  await page.keyboard.press("Escape");

  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const reached: string[] = [];
  for (let i = 0; i < 25 && !reached.includes("Research report"); i++) {
    await page.keyboard.press("Tab");
    reached.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? ""));
  }
  for (const label of ["Overview", "Evidence", "Argument graph", "Timeline", "Hypotheses", "Decision", "Benchmark lab", "Reader report", "Research report"]) expect(reached).toContain(label);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Research report", exact: true })).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("claude.r1.X2");
  await expect(page.getByRole("dialog", { name: "Search this bundle" }).getByRole("option").first()).toContainText("D:claude.r1.X2");
  await page.keyboard.press("Enter");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { level: 2 })).toHaveText("Challenge claude.r1.X2 in run D");
  await expect(inspector.getByText("yes: nobody checked the new wording")).toBeVisible();
});

test("the run selector by keyboard, and the choice shows everywhere", async ({ page }) => {
  await page.goto("/");
  const run = page.getByRole("combobox", { name: "Run" });
  await run.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: "D with review" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(run).toBeFocused();
  await expect(page.getByRole("heading", { name: "Answer of run C" })).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
});

test("less motion: by the system, and by the switch", async ({ page }) => {
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Reduce motion" });
  const still = () => page.evaluate(() => document.documentElement.dataset.motion === "reduced");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(await still()).toBe(true);
  await toggle.click();
  expect(await still()).toBe(false);
  await toggle.click();
  await page.getByRole("button", { name: "Finding F1", exact: true }).first().click();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("a pinned object stays open beside another one", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await page.getByRole("button", { name: "Finding F1", exact: true }).first().click();
  await inspector.getByRole("button", { name: "Pin this object" }).click();
  await page.getByRole("button", { name: "Finding F2", exact: true }).first().click();
  await expect(inspector.getByRole("heading", { level: 2 })).toHaveText(["Finding F1 in run D", "Finding F2 in run D"]);
  await page.keyboard.press("Escape");
  await expect(inspector.getByRole("heading", { level: 2 })).toHaveText(["Finding F1 in run D"]);
  await inspector.getByRole("button", { name: "Unpin" }).click();
  await expect(inspector).toBeHidden();
});

test("narrow: the menu by keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Open navigation" });
  await menu.focus();
  await page.keyboard.press("Enter");
  const link = page.getByRole("dialog", { name: "Views" }).getByRole("link", { name: "Evidence" });
  await expect(link).toBeVisible();
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Evidence" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Views" })).toBeHidden();
});

test("a file that does not match the format is explained", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"schema_version":"1.0","bundle":{}}') });
  await expect(page.getByRole("heading", { name: "The bundle could not be opened" })).toBeVisible();
  await expect(page.getByText("must have required property 'arms'")).toBeVisible();
  await page.getByRole("button", { name: "Back to the open bundle" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
});

test("a dropped private bundle is labelled, and nothing of it is stored", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const bundle = full();
  bundle.bundle.synthetic = false;
  const transfer = await page.evaluateHandle((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], "b.json", { type: "application/json" }));
    return data;
  }, JSON.stringify(bundle));
  await page.dispatchEvent("body", "dragenter", { dataTransfer: transfer });
  await expect(page.getByText("Drop the bundle to open it")).toBeVisible();
  await page.dispatchEvent("body", "drop", { dataTransfer: transfer });
  await expect(page.getByText("Private data: loaded from this device")).toBeVisible();
  await expect(page).not.toHaveTitle(/Crossroads/);
  await page.getByRole("button", { name: "Dark theme" }).click();
  const stored = await page.evaluate(async () => ({ local: { ...localStorage }, session: { ...sessionStorage }, databases: (await indexedDB.databases()).length, caches: (await caches.keys()).length }));
  expect(stored).toEqual({ local: { "tribunal-dashboard:theme": "dark" }, session: {}, databases: 0, caches: 0 });
  expect(await context.cookies()).toEqual([]);
  await page.reload();
  await expect(page.getByText("Synthetic demonstration data", { exact: true })).toBeVisible();
});

test("the research report is exported as one Markdown file", async ({ page }) => {
  await page.goto("/#/research");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export as Markdown" }).click();
  expect((await download).suggestedFilename()).toMatch(/^research-report-bundle-[0-9a-f]+\.md$/);
});

test("print shows the report without the controls", async ({ page }) => {
  await openFull(page);
  await page.goto("/#/reader");
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  expect(await page.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).color])).toEqual(["rgb(255, 255, 255)", "rgb(0, 0, 0)"]);
  await expect(page.getByRole("heading", { name: "What the runs found" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Views" })).toBeHidden();
});
