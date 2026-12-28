import { expect, test as base, type Page } from "@playwright/test";
import { bare, full } from "../fixtures/bundles";
import { dated } from "../unit/timeline-fixture";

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
  ["graph", "Argument graph", "No line means that one thing caused another"],
  ["timeline", "Timeline", "No passage of this case has a date"],
  ["hypotheses", "Hypotheses", "They are not findings of the experiment"],
  ["decision", "Decision", "Verdict, a conditional recommendation"],
  ["benchmark", "Benchmark lab", "Relative to arm A"],
  ["benchmark?tab=record", "Benchmark lab", "How the 35 challenges of run D ended"],
  ["benchmark?tab=answers", "Benchmark lab", "The neutral copy made for scoring"],
  ["benchmark?tab=study", "Benchmark lab", "Verdicts side by side"],
  ["research", "Research report", "Reproducibility"],
] as const;

/** What the views say when a bundle holds the runs alone. */
const BARE_VIEWS = [
  ["timeline", "Timeline", "No passage of this case has a date"],
  ["hypotheses", "Hypotheses", "No analysis was written for this bundle"],
  ["decision", "Decision", "This bundle has no analysis"],
  ["benchmark?tab=study", "Benchmark lab", "This bundle has no decision study"],
  ["reader", "Reader report", "This bundle has no reader report"],
] as const;

/** The same for the bundle of `full()`, in the views that need an analysis or dated passages. */
const FULL_VIEWS = [
  ["graph", "Argument graph", "No line means that one thing caused another"],
  ["timeline", "Timeline", "Number of selected excerpts per week"],
  ["hypotheses", "Hypotheses", "They are not findings of the experiment"],
  ["hypotheses?layout=matrix", "Hypotheses", "Cited in support of competing explanations: H1 and H2"],
  ["hypotheses?layout=map", "Hypotheses", "each names the other as an alternative"],
  ["decision", "Decision", "Verdict, a conditional recommendation"],
] as const;

const showsView = async (page: Page, [path, title, text]: readonly [string, string, string]) => {
  await page.goto(`/#/${path}`);
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true }).first()).toBeVisible();
  await expect(page.getByRole("main").getByText(text).first()).toBeAttached();
  await fits(page, path);
};

const fits = async (page: Page, what: string) => {
  const overflow = await page.evaluate(() => {
    const main = document.querySelector("main")!;
    return Math.max(main.scrollWidth - main.clientWidth, document.documentElement.scrollWidth - window.innerWidth);
  });
  expect(overflow, `${what} is wider than the screen`).toBeLessThanOrEqual(0);
};

const choose = async (page: Page, label: string, option: string) => {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).click();
};

const openFull = async (page: Page, bundle = full()) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles({ name: "full.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(bundle)) });
  await expect(page.getByText(bundle.bundle.title).first()).toBeVisible();
};

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width}x${height}, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("every view of the demonstration", async ({ page }) => {
        await page.goto("/");
        await expect(page.getByText("Synthetic demonstration data", { exact: true })).toBeVisible();
        expect(await page.locator("html").evaluate((html) => html.classList.contains("dark"))).toBe(colorScheme === "dark");
        for (const view of VIEWS) await showsView(page, view);
      });

      test("what is missing is said", async ({ page }) => {
        await openFull(page, bare());
        for (const view of BARE_VIEWS) await showsView(page, view);
      });

      test("graph, timeline, hypotheses and decision with an analysis and dated passages", async ({ page }) => {
        await openFull(page);
        expect(await page.locator("html").evaluate((html) => html.classList.contains("dark"))).toBe(colorScheme === "dark");
        for (const view of FULL_VIEWS) await showsView(page, view);

        // The canvases hold something, also where the outline or the list is the default.
        await page.goto("/#/graph");
        const canvas = page.getByRole("group", { name: "Show as" }).getByRole("button", { name: "canvas" });
        if (width < 768) await expect(canvas).toHaveAttribute("aria-pressed", "false");
        await canvas.click();
        await expect(page.locator('[data-graph-node][aria-label*="F1"]').first()).toBeVisible();
        await expect(page.locator(".graph-line").first()).toBeAttached();
        await fits(page, "the canvas of the graph");
        if (width < 768) return;
        await page.goto("/#/hypotheses?layout=map");
        await expect(page.getByRole("button", { name: /^Hypothesis H1: / })).toBeVisible();
        await page.goto("/#/decision");
        await expect(page.getByRole("group", { name: /^Map of the options/ }).getByText("Stay in Harrowmere", { exact: true })).toBeVisible();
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

test("the outline of the graph by keyboard", async ({ page }) => {
  await page.goto("/#/graph");
  const outline = page.getByRole("button", { name: "outline", exact: true });
  await outline.focus();
  await page.keyboard.press("Enter");
  const tree = page.getByRole("tree", { name: "Argument graph as an outline" });
  const focused = () => tree.locator('[role="treeitem"]:focus');
  const row = tree.getByRole("treeitem");
  // One stop of the Tab key for the whole tree.
  await expect(tree.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1);
  await row.first().focus();
  await expect(focused()).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowRight");
  await expect(focused()).toHaveAttribute("aria-level", "2");
  await expect(focused()).toContainText("F1");
  await expect(focused()).toHaveAttribute("aria-expanded", "false");
  const before = await row.count();
  await page.keyboard.press("ArrowRight");
  await expect(focused()).toHaveAttribute("aria-expanded", "true");
  expect(await row.count()).toBeGreaterThan(before);
  await page.keyboard.press("ArrowRight");
  await expect(focused()).toHaveAttribute("aria-level", "3");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(focused()).toHaveAttribute("aria-level", "2");
  await page.keyboard.press("End");
  await expect(row.last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(row.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { level: 2 })).toHaveText("Finding F1 in run D");
  await page.keyboard.press("Escape");
  await expect(focused()).toContainText("F1");
});

test("an assumption switched by keyboard changes the favoured option", async ({ page }) => {
  await openFull(page);
  await page.goto("/#/decision");
  const verdict = page.locator("#verdict");
  const rules = page.getByRole("status").filter({ hasText: "The rules favour" });
  await expect(verdict).toHaveText("Ask for more time");
  await expect(rules).toHaveText("The rules favour: Ask for more time.");
  const deadline = page.getByRole("switch", { name: "The deadline is still open" });
  await deadline.focus();
  await page.keyboard.press("Space");
  await expect(deadline).not.toBeChecked();
  await expect(deadline).toBeFocused();
  await expect(rules).toHaveText("The rules favour: Accept the post.");
  await expect(verdict).toHaveText("Accept the post");
  await page.getByRole("switch", { name: "She wants the work itself" }).focus();
  await page.keyboard.press("Space");
  await expect(verdict).toHaveText("No option is favoured under these assumptions");
  await page.getByRole("button", { name: "Reset to the analysis' assumptions" }).last().focus();
  await page.keyboard.press("Enter");
  await expect(verdict).toHaveText("Ask for more time");
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
});

test("only confirmed links: the filter by keyboard changes every count", async ({ page }) => {
  await openFull(page);
  await page.goto("/#/hypotheses?layout=matrix");
  const status = page.getByRole("status").filter({ hasText: "links" });
  const counts = page.getByRole("row", { name: /^Number of links/ });
  await expect(status).toHaveText("8 links: 2 confirmed, 2 disputed, 2 not reviewed, 2 rejected");
  await expect(counts).toContainText("2 in support");
  await expect(counts).toContainText("1 against");
  await page.getByRole("checkbox", { name: "Confirmed by an independent reviewer only" }).focus();
  await page.keyboard.press("Space");
  await expect(status).toHaveText("2 of 8 links shown");
  await expect(counts).toContainText("1 in support");
  await expect(counts).toContainText("0 against");
});

test("passages read as conflicting are compared, and typed dates set the period", async ({ page }) => {
  await openFull(page, dated());
  await page.goto("/#/timeline");
  await page.getByRole("button", { name: /read as conflicting by claude\.X1/ }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByText("Two conflicting statements do not by themselves show dishonesty")).toBeVisible();
  await expect(page.getByRole("region", { name: /^Read as conflicting by/ }).getByRole("figure")).toHaveCount(2);
  const from = page.getByRole("textbox", { name: "Shown from" });
  const shown = page.getByRole("status").filter({ hasText: "dated passages shown" });
  await from.fill("2020-05-01");
  await from.press("Enter");
  await expect(shown).toHaveText("3 of 5 dated passages shown, 2020-05-01 to 2020-06-03");
  await from.fill("2020-02-31");
  await from.blur();
  await expect(from).toHaveValue("2020-05-01");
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
