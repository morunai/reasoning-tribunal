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
  ["timeline", "Timeline", "Source order is available. It is not chronological order."],
  ["hypotheses", "Hypotheses", "They are not findings of the experiment"],
  ["hypotheses", "Hypotheses", "What this does not explain"],
  ["hypotheses?layout=board&h=H2", "Hypotheses", "Back to H2 in the comparison"],
  ["decision", "Decision", "Verdict, a conditional recommendation"],
  ["benchmark", "Benchmark lab", "What the extra effort changed"],
  ["benchmark?tab=record", "Benchmark lab", "26 still stand, 6 of them after a revision that nobody checked again"],
  ["benchmark?tab=answers", "Benchmark lab", "The neutral copy made for scoring"],
  ["benchmark?tab=study", "Benchmark lab", "Verdicts side by side"],
  ["research", "Research report", "Reproducibility"],
] as const;

/** What the views say when a bundle holds the runs alone. */
const BARE_VIEWS = [
  ["timeline", "Timeline", "Source order is available. It is not chronological order."],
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
    // Height too: hidden text that escapes from the view would let the whole app scroll off the screen.
    return [Math.max(main.scrollWidth - main.clientWidth, document.documentElement.scrollWidth - window.innerWidth), document.scrollingElement!.scrollHeight - window.innerHeight];
  });
  expect(overflow[0], `${what} is wider than the screen`).toBeLessThanOrEqual(0);
  expect(overflow[1], `${what} makes the page higher than the screen`).toBeLessThanOrEqual(0);
};

/** Opens a closed part of a view by its heading. */
const open = (page: Page, title: string) => page.getByRole("heading", { level: 2, name: title, exact: true }).click();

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
        await open(page, "The options");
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
        await expect(page.getByText("chooses the option marked as status quo")).toBeVisible();
        await page.keyboard.press("Escape");
        // The layer of the view: in the status line where there is one, else above the title.
        const layer = width < 900 ? page.getByRole("main").locator("header").first() : page.getByRole("contentinfo", { name: "Status" });
        await expect(layer).toContainText("Recommendation");
        await expect(page.getByRole("contentinfo", { name: "Status" })).toHaveCount(width < 900 ? 0 : 1);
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
  await open(page, "Criteria that are yours");
  await open(page, "Assumptions and rules");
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

test("only confirmed links: the filter works by keyboard", async ({ page }) => {
  await openFull(page);
  await page.goto("/#/hypotheses?layout=matrix");
  const status = page.getByRole("status").filter({ hasText: "links" });
  await expect(status).toHaveText("8 links: 2 confirmed, 2 disputed, 2 not reviewed, 2 rejected");
  await page.getByRole("checkbox", { name: "Links a second model confirmed" }).focus();
  await page.keyboard.press("Space");
  await expect(status).toHaveText("2 of 8 links shown");
  await expect(page.getByRole("row", { name: /^Number of links/ })).toHaveCount(0);
  await expect(page.getByText("A model confirming a link does not verify the event.")).toBeVisible();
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
  // The same field, so that the date can be corrected at once.
  await expect(from).toBeFocused();
  for (const wrong of ["2020-02-31", "1999-01-01"]) {
    await from.fill(wrong);
    await from.press("Enter");
    await expect(from).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("alert")).toHaveText("Not a day of this case. Use 2020-03-01 to 2020-06-03.");
    await expect(from).toHaveValue(wrong);
    await expect(shown).toContainText("2020-05-01 to 2020-06-03");
  }
  await from.fill("2020-05-01");
  await from.press("Enter");
  await expect(page.getByRole("alert")).toBeHidden();
  // A hypothesis that cites two passages on two sides does not read them as conflicting.
  await page.getByRole("button", { name: "Show the whole period without filters" }).click();
  await page.getByRole("button", { name: /cited for and against H1/ }).click();
  await expect(page.getByRole("region", { name: /^Cited for and against/ })).toContainText("Nobody said that the passages conflict with each other");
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

test("narrow: a compact header, the runs in a sheet and the settings in the menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect((await page.getByRole("banner").boundingBox())!.height).toBeLessThanOrEqual(56);
  const run = page.getByRole("button", { name: /^Run D\./ });
  await run.focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Run" });
  await expect(sheet.getByRole("button", { name: /^D .*shown now/ })).toBeFocused();
  await sheet.getByRole("button", { name: /^C / }).focus();
  await page.keyboard.press("Enter");
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("heading", { name: "Answer of run C" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Run C\./ })).toBeFocused();

  await page.getByRole("button", { name: "Open navigation" }).click();
  const menu = page.getByRole("dialog", { name: "Views" });
  await expect(menu.getByRole("button", { name: "Open bundle" })).toBeVisible();
  await menu.getByRole("button", { name: "Dark theme" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await menu.getByRole("button", { name: "Reduce motion" }).click();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--dur-trace"))).toMatch(/^0m?s$/);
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
  await expect(page.getByRole("article").getByText("Written after the run by invented-model")).toBeVisible();
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Views" })).toBeHidden();
});

/** The demonstration with enough passages for three pages. */
const many = () => {
  const bundle = full();
  for (let i = 0; i < 240; i++) bundle.case.entries.push({ ...bundle.case.entries[0]!, id: `extra:${i}`, header_id: null, text: `An invented passage, number ${i}.` });
  return bundle;
};

test("controls that remove themselves do not lose the focus", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openFull(page, many());
  const press = async (name: string | RegExp) => {
    await page.getByRole("button", { name, exact: typeof name === "string" }).first().focus();
    await page.keyboard.press("Enter");
  };

  await page.goto("/#/evidence?cited=D:F1");
  await press("Clear filters");
  const field = page.getByRole("searchbox", { name: "Text contains" });
  await expect(field).toBeFocused();
  await field.fill("no such words");
  await expect(page.getByText("No passage matches these filters")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).last().focus();
  await page.keyboard.press("Enter");
  await expect(field).toBeFocused();
  await press("Next");
  await press("Next");
  await expect(page.getByText(/^Page 3 of 3, passages 201 to /)).toBeAttached();
  const passages = page.getByRole("region", { name: "Passages" });
  await expect(passages).toBeFocused();
  await expect(passages.getByRole("row").first()).toBeInViewport();

  await page.goto("/#/graph");
  const all = page.getByRole("button", { name: "Expand all" });
  await press("Expand all");
  await press("Cancel");
  await expect(all).toBeFocused();
  await press("Expand all");
  await press("outline");
  await expect(page.getByRole("button", { name: "Draw all" })).toBeHidden();
  await press("canvas");
  await press("Legend and filters");
  await page.getByRole("checkbox", { name: /^Agrees with/ }).click();
  await press("Clear filters");
  await expect(page.getByRole("searchbox", { name: "Find a reference or wording" })).toBeFocused();
  // An object that is open in the inspector, but not on the canvas.
  await page.goto("/#/evidence");
  await page.getByRole("button", { name: "Input passage context:7" }).first().click();
  await page.goto("/#/graph");
  await press("Draw it");
  await expect(page.locator('[data-graph-node][aria-label^="Exhibit context:7"]')).toBeFocused();

  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await press("Pin this object");
  await expect(inspector.getByRole("heading", { level: 2 })).toBeFocused();
  await page.keyboard.press("Escape");
  await press("Unpin");
  await expect(page.locator("main")).toBeFocused();

  await page.goto("/#/timeline");
  await press("Zoom in");
  await expect(page.getByRole("button", { name: "Zoom in" })).toBeFocused();
  await press("Show the whole period without filters");
  await expect(page.getByRole("textbox", { name: "Shown from" })).toBeFocused();

  await page.goto("/#/decision");
  await open(page, "Assumptions and rules");
  await page.getByRole("switch", { name: "The deadline is still open" }).click();
  await press("Reset to the analysis' assumptions");
  await expect(page.locator("#verdict")).toBeFocused();
});

test("the decision says whose verdict it is, and what its rules cannot say", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/decision");
  await page.getByText(/^This is the verdict of S3 .*, one of 3 methods\. How it was selected: see the author's note$/).click();
  await expect(page.getByText(/The margin is half a point on a scale of twelve/)).toBeInViewport();
  await open(page, "What each method recommends");
  await page.getByText("Where they agree and differ, and each verdict in full").click();
  await expect(page.getByText(/S1, S2 list no condition separately/)).toBeVisible();
  await open(page, "Assumptions and rules");
  await page.getByRole("switch", { name: /^A9 / }).click();
  const text = await page.getByRole("main").innerText();
  expect(text).not.toMatch(/none stated|All recommend/);
  await expect(page.getByRole("status").filter({ hasText: "No rule of the analysis uses it" })).toBeAttached();
  await expect(page.getByText("The verdict's conditions still hold")).toBeHidden();
});

test("the decision study shows every score, and its column names stay in sight", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/benchmark?tab=study");
  await expect(page.locator("[data-score]")).toHaveCount(48);
  await expect(page.getByText("The assessors differ")).toHaveCount(6);
  await expect(page.getByText("added nothing material")).toHaveCount(0);
  const table = page.getByRole("region", { name: "Verdicts side by side" });
  await table.getByRole("row", { name: /^Status quo/ }).evaluate((row) => row.scrollIntoView({ block: "center" }));
  await expect(table.getByRole("row", { name: /^Because/ })).toContainText("7");
  await table.getByRole("button", { name: "Because" }).click();
  await table.getByRole("row", { name: /^Because/ }).evaluate((row) => row.scrollIntoView({ block: "end" }));
  await expect(table.getByRole("columnheader", { name: /^S1/ })).toBeInViewport();
});

test("the comparison fits seven explanations and names what lies outside", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/hypotheses?layout=matrix");
  const table = page.getByRole("region", { name: "Comparison of hypotheses" });
  expect(await table.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(1);
  // The table stands below the cards. Its column names stay in sight while it scrolls.
  await table.evaluate((box) => {
    box.scrollIntoView({ block: "end" });
    box.scrollTo(0, box.scrollHeight);
  });
  await expect(table.getByRole("button", { name: "Hypothesis H7" })).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText(/^Further to the right: .*H7/)).toBeVisible();
});

test("search says how many results there are, and keeps every kind", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("the");
  const dialog = page.getByRole("dialog", { name: "Search this bundle" });
  await expect(dialog.getByText(/^\d+ of \d{3} results; type more/)).toBeVisible();
  for (const name of ["Findings, recorded by the run", "Hypotheses, written after the run", "Input passages, recorded by the run"]) await expect(dialog.getByRole("group", { name })).toBeAttached();
  await expect(dialog.getByText("Contested").first()).toBeAttached();
});

test("a reference that leads nowhere is named in the filter", async ({ page }) => {
  await page.goto("/#/evidence?cited=F99");
  await expect(page.getByRole("status").filter({ hasText: "F99 leads to nothing in run D" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: /^Quoted by/ })).toContainText("F99");
});

test("small things that change or hide what is recorded", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/graph");
  // Text of a card is at least 12 pixels high at the start.
  await expect(page.locator("[data-graph-node]").first()).toBeVisible();
  const size = () => page.locator('.graph-card[data-type="finding"] .graph-text').first().evaluate((text) => parseFloat(getComputedStyle(text).fontSize) * (text.getBoundingClientRect().width / (text as HTMLElement).offsetWidth));
  await expect.poll(size).toBeGreaterThanOrEqual(12);
  // (c) is not drawn as a copyright sign, which is narrower.
  const [shown, plain, joined] = await page.evaluate(() =>
    ["", "none", "normal"].map((ligatures) => {
      const span = document.body.appendChild(Object.assign(document.createElement("span"), { textContent: "(c) --" }));
      span.style.fontVariantLigatures = ligatures;
      const { width } = span.getBoundingClientRect();
      span.remove();
      return width;
    }),
  );
  expect(shown).toBe(plain);
  expect(joined).toBeLessThan(shown!);
  // At 200% zoom the switch is in the menu, and not cut off.
  await page.setViewportSize({ width: 720, height: 450 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Reduce motion" }).scrollIntoViewIfNeeded();
  await expect(page.getByRole("button", { name: "Reduce motion" })).toBeInViewport({ ratio: 1 });
});

test("the contents of a report are in its language", async ({ page }) => {
  await openFull(page);
  await page.goto("/#/reader");
  await choose(page, "Language and edition", "Vietnamese, private");
  await expect(page.locator("nav").getByRole("button", { name: "Tóm tắt" }).first()).toBeAttached();
  expect(await page.locator('nav button:text-is("Tóm tắt")').evaluateAll((items) => items.map((item) => item.closest("[lang]")!.getAttribute("lang")))).toEqual(["vi", "vi"]);
});

test("narrow: a link to the present place closes the inspector", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/evidence?cited=D%3AF1");
  await page.getByRole("button", { name: "Input passage context:7" }).first().click();
  const inspector = page.getByRole("dialog", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Finding F1", exact: true }).first().click();
  await inspector.getByRole("link", { name: /quoted passages in Evidence/ }).click();
  await expect(inspector).toBeHidden();
});

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  test(`the decision brief is above the fold at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/#/decision");
    const main = page.getByRole("main");
    await expect(page.locator("#verdict")).toHaveText("Time-boxed inquiry with a fixed decision date and her own rule written down beforehand");
    await expect(page.locator("#verdict")).toBeInViewport({ ratio: 1 });
    await expect(page.locator("[data-verdict-lead]").filter({ hasText: /^Do not decline now, do not accept now, and do not let the deadline pass\.$/ })).toBeInViewport({ ratio: 1 });
    await expect(main.getByText(/^Verdict, a conditional recommendation \(model-written, not a finding\)/)).toBeInViewport({ ratio: 1 });
    await expect(main.getByText(/^This is the verdict of S3 .*, one of 3 methods\. How it was selected/)).toBeInViewport({ ratio: 1 });
    await expect(main.getByText(/^Holds only while/).first()).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("region", { name: "Rationale" }).getByRole("listitem").first()).toBeInViewport({ ratio: 1 });
    if (width > 1000) for (const name of ["Rationale", "Unresolved", "Next actions"]) await expect(page.getByRole("region", { name })).toBeInViewport({ ratio: 1 });
    expect(await main.evaluate((element) => element.scrollTop)).toBe(0);
  });
}

test("the parts of the decision are closed, in a fixed order, and open by keyboard", async ({ page }) => {
  await page.goto("/#/decision");
  await expect(page.locator("main details.disclosure-section h2")).toHaveText(["The full statement", "What would reverse the decision", "Criteria that are yours", "Assumptions and rules", "What each method recommends", "The options"]);
  await expect(page.locator("main details[open]")).toHaveCount(0);
  await page.locator("#criteria > summary").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("switch", { name: /^P1 / })).toBeVisible();
  await expect(page.getByText(/^Yours to set\./)).toBeVisible();
  const actions = page.getByRole("region", { name: "Next actions" });
  await actions.getByText("All 8 actions in full; 4 cannot be undone").click();
  await expect(actions.getByText("Cannot be undone").first()).toBeVisible();
});

test("the graph traces a finding to its exhibits, and Escape or the empty canvas clears it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/graph");
  const f2 = page.locator('[data-graph-node="finding:F2"]');
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const words = page.getByText(/^F2 is traced to 3 exhibits through 2 statements and 9 premises\. The answer names it\./);
  await f2.focus();
  await page.keyboard.press("Enter");
  await expect(words).toBeVisible();
  await expect(page.locator(".trace-edge").first()).toBeAttached();
  await expect(page.locator('.graph-card[data-dim] [data-graph-node="finding:F1"]')).toBeAttached();
  await expect(page.locator('.graph-card[data-lit] [data-graph-node="answer:answer"]')).toBeAttached();
  await expect(inspector.getByRole("heading", { level: 3 })).toHaveText(["Original wording", "Cited passages", "Challenges", "Revisions", "Objections", "What it rests on", "Used by"]);
  await expect(page.locator('[data-graph-node="challenge:claude.X1"]')).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Show challenges (4)" }).check();
  await expect(page.locator('[data-graph-node="challenge:claude.X1"]')).toBeAttached();
  // The whole path is in sight, from the exhibits to the answer.
  for (const id of ["answer:answer", "finding:F2", "challenge:claude.X1", "entry:context:7"]) await expect(page.locator(`[data-graph-node="${id}"]`)).toBeInViewport({ ratio: 0.99 });
  // An exhibit on the path keeps the path.
  await page.locator('[data-graph-node="entry:context:7"]').click();
  await expect(inspector.getByRole("heading", { level: 2 })).toHaveText("Input passage context:7");
  await expect(words).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-dim]")).toHaveCount(0);
  await expect(inspector).toBeHidden();
  await f2.click();
  await expect(words).toBeVisible();
  // Lets the view settle before the click on the empty corner.
  await page.waitForTimeout(600);
  const box = (await page.locator(".graph-canvas").boundingBox())!;
  await page.mouse.click(box.x + box.width - 12, box.y + 12);
  await expect(page.locator("[data-dim]")).toHaveCount(0);
  await expect(inspector).toBeHidden();
});

test("the dossier shows the wording before and after a revision", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/graph");
  await page.locator('[data-graph-node="finding:F13"]').click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByText(/^Before/).first()).toBeVisible();
  await expect(inspector.getByText(/^The finding's words are new since the audit\./)).toBeVisible();
  await expect(inspector.getByRole("button", { name: "Audit objection audit1.O3" })).toBeVisible();
});

test("narrow: a row of the outline opens a sheet from below and gets the focus back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/graph");
  const row = page.getByRole("treeitem").filter({ hasText: "F2" }).first();
  await expect(row).toBeVisible();
  await expect(page.getByRole("button", { name: "Expand all" })).toHaveCount(0);
  await row.click();
  const sheet = page.getByRole("dialog", { name: "Inspector" });
  await expect(sheet).toHaveAttribute("data-side", "bottom");
  await expect(sheet.getByRole("heading", { level: 2 })).toHaveText("Finding F2 in run D");
  await sheet.getByRole("button", { name: "Close inspector" }).click();
  await expect(row).toBeFocused();
  await expect(page.getByText("Selected: F2")).toBeVisible();
  await page.getByRole("button", { name: "Expand selected branch" }).click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
});

test("hypotheses open on the comparison, and a dossier leads back to its place", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/hypotheses");
  await expect(page.getByRole("tab", { name: "Comparison" })).toHaveAttribute("aria-selected", "true");
  const first = page.getByRole("article", { name: "One earlier episode used as a template" });
  await expect(first).toBeVisible();
  expect((await first.boundingBox())!.y).toBeLessThan(300);
  for (const text of ["First confirmed item in support, in the analysis' order", "First confirmed item against, in the analysis' order", "Unresolved question, the first it lists", "What this does not explain"])
    await expect(first.getByRole("heading", { name: text })).toBeVisible();
  await expect(first.getByText("the same source, cited 4 times")).toBeVisible();
  await expect(page.getByText(/strongest/i)).toHaveCount(0);
  await page.getByRole("link", { name: "Open the dossier of H2" }).click();
  await expect(page.locator("#dossier-H2")).toBeFocused();
  await page.getByRole("link", { name: "Back to H2 in the comparison" }).click();
  await expect(page.locator("#open-dossier-H2")).toBeFocused();
  await page.locator("header summary", { hasText: "written after the run" }).click();
  await expect(page.getByText(/^Written from: /)).toBeVisible();
});

test("the timeline as known on a day, and its zoom levels", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openFull(page, dated());
  await page.goto("/#/timeline");
  const field = page.getByRole("textbox", { name: "As known on" });
  await field.fill("2020-05-20");
  await field.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Everything sent after this day is hidden: 2 passages." })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "3 of 3 dated passages shown" })).toBeVisible();
  await expect(page.locator('button[data-item="E0004"]')).toHaveCount(0);
  await expect(page.getByText("Hypotheses that link to a later passage are hidden.")).toBeVisible();
  await expect(page.getByRole("button", { name: /cited for and against H1/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Show what came later as well" }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await expect(page.locator('button[data-item="E0004"]')).toBeVisible();
  await expect(page.getByRole("heading", { name: "Decisions", exact: true })).toHaveCount(0);
  const zoom = page.getByRole("group", { name: "Zoom level" });
  await zoom.getByRole("button", { name: "Months" }).click();
  await page.getByRole("button", { name: "2 passages sent in 2020-03. Show this month by passage." }).click();
  await expect(zoom.getByRole("button", { name: "Events" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('button[data-item="E0001"]')).toBeFocused();
});

test("a case without dates gets an inventory", async ({ page }) => {
  await page.goto("/#/timeline");
  await expect(page.getByRole("heading", { name: "Chronology unavailable" })).toBeVisible();
  await expect(page.getByRole("link", { name: "See the passages in source order in Evidence" })).toBeVisible();
});

test("the benchmark lab leads with what changed, and keeps charts behind a disclosure on phones", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/benchmark");
  await expect(page.getByRole("contentinfo", { name: "Status" })).toContainText("Several layers, each marked");
  await expect(page.getByRole("article", { name: "What run D recorded" })).toContainText("6 of them still stand: nobody checked the new wording");
  await expect(page.getByRole("article", { name: "What the decision study chose" })).toContainText("S1, S2 and S3 chose the same option. That does not show that it is right.");
  await expect(page.getByText("Token counts include cached input and are not cost.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Effort relative to arm A" }).getByRole("row", { name: /^D / })).toContainText("10×");
  const charts = page.locator("details", { has: page.getByRole("heading", { name: "Charts per measure" }) });
  await expect(charts).toHaveAttribute("open", "");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(charts).not.toHaveAttribute("open", "");
});
