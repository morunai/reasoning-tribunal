/**
 * The tools of Research, one test for each thing that must not get lost when a tool is restyled. The agent that restyles
 * a tool owns its tests here: replace a test by an equivalent one, do not drop it.
 */
import type { Page } from "@playwright/test";
import { bare, full, stopped } from "../fixtures/bundles";
import { dated } from "../unit/timeline-fixture";
import { expect, fits, openFile as openFull, settles, shows, test } from "./helpers";

/** Address under #/research/, heading and something that only the finished tool shows. */
const VIEWS = [
  ["evidence", "Evidence", "13 passages in all"],
  ["argument", "Argument", "No line means that one thing caused another"],
  ["timeline", "Timeline", "No passage here has a date"],
  ["hypotheses", "Hypotheses", "What this does not explain"],
  ["hypotheses?layout=board&h=H2", "Hypotheses", "Back to H2 in the comparison"],
  ["decision-study", "Decision study", "Recommendation, written by a model after the run"],
  ["decision-study?tab=study", "Decision study", "What each one recommended"],
  ["benchmark", "Benchmark", "What each way took"],
  ["benchmark?tab=record", "Benchmark", "26 still stand, 6 of them after a revision that nobody checked again"],
  ["benchmark?tab=answers", "Benchmark", "The neutral copy made for scoring"],
  ["reports?report=research", "Reports", "Reproducibility"],
  ["provenance", "Provenance", "The frozen input"],
] as const;

/** What the tools say when a bundle holds the runs alone. */
const BARE_VIEWS = [
  ["timeline", "Timeline", "No passage here has a date"],
  ["hypotheses", "Hypotheses", "Nobody has proposed other explanations"],
  ["decision-study", "Decision study", "No recommendation was written"],
  ["decision-study?tab=study", "Decision study", "Nobody has compared ways of deciding"],
  ["reports?report=reader", "Reports", "Nobody has written an account of this bundle"],
] as const;

/** The same for the bundle of `full()`, in the tools that need an analysis or dated passages. */
const FULL_VIEWS = [
  ["argument", "Argument", "No line means that one thing caused another"],
  ["timeline", "Timeline", "3 of 3 dated passages listed"],
  ["timeline?view=detailed", "Timeline", "Number of selected excerpts per week"],
  ["hypotheses", "Hypotheses", "They are not findings of the experiment"],
  ["hypotheses?layout=matrix", "Hypotheses", "Cited in support of competing explanations: H1 and H2"],
  ["hypotheses?layout=map", "Hypotheses", "each names the other as an alternative"],
  ["decision-study", "Decision study", "Recommendation, written by a model after the run"],
] as const;

const showsView = async (page: Page, [path, title, text]: readonly [string, string, string]) => {
  await page.goto(`/#/research/${path}`);
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true }).first()).toBeVisible();
  await expect(page.getByRole("main").getByText(text).first()).toBeAttached();
  await fits(page, path);
};

/** Opens a closed part of a view by its heading. */
const open = (page: Page, title: string) => page.getByRole("heading", { level: 2, name: title, exact: true }).click();

const choose = async (page: Page, label: string, option: string) => {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).click();
};

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width}x${height}, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("every tool with the demonstration", async ({ page }) => {
        await page.goto("/");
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
        await page.goto("/#/research/argument");
        const map = page.getByRole("button", { name: "Map", exact: true });
        await expect(map).toHaveAttribute("aria-pressed", String(width >= 768));
        await map.click();
        await expect(page.locator('[data-graph-node="finding:F1"]')).toBeVisible();
        await expect(page.locator(".arg-lines path").first()).toBeAttached();
        await fits(page, "the map of the argument");
        if (width < 768) return;
        await page.goto("/#/research/hypotheses?layout=map");
        await expect(page.getByRole("button", { name: /^Hypothesis H1: / })).toBeVisible();
        await page.goto("/#/research/decision-study");
        await open(page, "The options");
        await expect(page.getByRole("group", { name: /^Map of the options/ }).getByText("Stay in Harrowmere", { exact: true })).toBeVisible();
      });

      test("the evidence panel opens, follows a link, goes back and closes", async ({ page }) => {
        await page.goto("/#/research/reports");
        const opener = page.getByRole("button", { name: "Finding F1", exact: true }).first();
        await opener.click();
        const evidence = width > 1000 ? page.getByRole("complementary", { name: "Evidence" }) : page.getByRole("dialog", { name: "Evidence" });
        await shows(evidence, "D:F1");
        await expect(evidence.getByText("Recorded by the run").first()).toBeVisible();
        await evidence.getByRole("button", { name: "Input passage context:7" }).first().click();
        await shows(evidence, "context:7");
        await expect(evidence.getByText("Quoted in run C")).toBeVisible();
        await evidence.getByRole("button", { name: "Back to the previous object" }).click();
        await shows(evidence, "D:F1");
        await page.keyboard.press("Escape");
        await expect(evidence).toBeHidden();
        await expect(opener).toBeFocused();
      });

      test("a bundle with analysis, study and reader reports", async ({ page }) => {
        await openFull(page);
        await page.goto("/#/research/reports");
        await expect(page.getByRole("heading", { name: "What the runs found" })).toBeVisible();
        await expect(page.getByText("F99 (not found)")).toBeVisible();
        await page.getByRole("button", { name: "Hypothesis H1" }).click();
        await expect(page.locator('[data-object="H1"]').getByText("Written after the run", { exact: true })).toBeVisible();
        await page.getByRole("button", { name: "Close evidence" }).click();
        await choose(page, "Language and edition", "Vietnamese, private");
        await expect(page.getByRole("heading", { name: "Tóm tắt" })).toBeVisible();
        await page.goto("/#/research/decision-study?tab=study");
        await expect(page.getByText("Accept the post").first()).toBeVisible();
        await expect(page.getByText("chooses the option marked as status quo")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator(".workspace header").first()).toContainText("Recommendation");
        await page.goto("/#/research/evidence");
        await page.getByRole("button", { name: /^Filters/ }).click();
        await choose(page, "Thread", "garden");
        await expect(page.getByRole("status").filter({ hasText: "2 of 16 passages shown" })).toBeVisible();
      });
    });
  }
}

test("an assumption switched by keyboard changes the favoured option", async ({ page }) => {
  await openFull(page);
  await page.goto("/#/research/decision-study");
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
  await page.goto("/#/research/hypotheses?layout=matrix");
  const status = page.getByRole("status").filter({ hasText: "links" });
  await expect(status).toHaveText("8 links: 2 confirmed, 2 disputed, 2 not reviewed, 2 rejected");
  await page.getByRole("checkbox", { name: "Links a second model confirmed" }).focus();
  await page.keyboard.press("Space");
  await expect(status).toHaveText("2 of 8 links shown");
  await expect(page.getByRole("row", { name: /^Number of links/ })).toHaveCount(0);
  await expect(page.getByText("A model confirming a link does not verify the event.")).toBeVisible();
});

test("passages read as conflicting are compared, and typed dates set the period", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openFull(page, dated());
  await page.goto("/#/research/timeline?view=detailed");
  await page.getByRole("button", { name: /read as conflicting by claude\.X1/ }).click();
  const evidence = page.getByRole("complementary", { name: "Evidence" });
  await expect(evidence.getByText("Two conflicting statements do not by themselves show dishonesty")).toBeVisible();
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
  await page.goto("/#/research/evidence");
  const run = page.getByRole("combobox", { name: "Run", exact: true });
  await run.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: "D with review" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(run).toBeFocused();
  await expect(page.getByRole("combobox", { name: "Quoted by, run C" })).toBeVisible();
  // The Reader tells the primary run, whichever is chosen here.
  await page.getByRole("link", { name: "Provenance" }).click();
  await expect(page.getByRole("heading", { name: "Calls of run C" })).toBeVisible();
  await run.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
});

test("a pinned object stays open beside another one", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/research/reports");
  const evidence = page.getByRole("complementary", { name: "Evidence" });
  await page.getByRole("button", { name: "Finding F1", exact: true }).first().click();
  await evidence.getByRole("button", { name: "Pin this object" }).click();
  await page.getByRole("button", { name: "Finding F2", exact: true }).first().click();
  for (const id of ["D:F1", "D:F2"]) await shows(evidence, id);
  await page.keyboard.press("Escape");
  await shows(evidence, "D:F1");
  await expect(evidence.locator("[data-object]")).toHaveCount(1);
  await evidence.getByRole("button", { name: "Unpin" }).click();
  await expect(evidence).toBeHidden();
});

test("the research report is exported as one Markdown file", async ({ page }) => {
  await page.goto("/#/research/reports?report=research");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export as Markdown" }).click();
  expect((await download).suggestedFilename()).toMatch(/^research-report-bundle-[0-9a-f]+\.md$/);
});

test("print shows the report without the controls", async ({ page }) => {
  await openFull(page);
  await page.goto("/#/research/reports");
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

  await page.goto("/#/research/evidence?cited=D:F1");
  await press("Clear filters");
  const field = page.getByRole("searchbox", { name: "Text contains" });
  await expect(field).toBeFocused();
  await field.fill("no such words");
  await expect(page.getByText("No passage matches these filters")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).last().focus();
  await page.keyboard.press("Enter");
  await expect(field).toBeFocused();
  const passages = page.getByRole("region", { name: "Passages" });
  // The focus moves to the passages with the next frame. The next step starts from there.
  for (const at of [/^Page 2 of 3, passages 101 to /, /^Page 3 of 3, passages 201 to /]) {
    await press("Next");
    await expect(page.getByText(at)).toBeAttached();
    await expect(passages).toBeFocused();
  }
  await expect(passages.locator("[data-entry]").first()).toBeInViewport();

  await page.goto("/#/research/evidence?show=context%3A7");
  const opener = page.getByRole("button", { name: "Input passage context:7" }).first();
  await opener.click();
  const evidence = page.getByRole("complementary", { name: "Evidence" });
  await press("Pin this object");
  await expect(evidence.getByRole("heading", { level: 2 })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  await press("Unpin");
  await expect(page.locator("main")).toBeFocused();

  await page.goto("/#/research/timeline?view=detailed");
  await press("Zoom in");
  await expect(page.getByRole("button", { name: "Zoom in" })).toBeFocused();
  await press("Show the whole period without filters");
  await expect(page.getByRole("textbox", { name: "Shown from" })).toBeFocused();

  await page.goto("/#/research/decision-study");
  await open(page, "Assumptions and rules");
  await page.getByRole("switch", { name: "The deadline is still open" }).click();
  await press("Reset to the analysis' assumptions");
  await expect(page.locator("#verdict")).toBeFocused();
});

test("the decision says whose verdict it is, and what its rules cannot say", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/research/decision-study");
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
  await page.goto("/#/research/decision-study?tab=study");
  await expect(page.locator("[data-score]")).toHaveCount(48);
  await expect(page.getByText("The assessors differ")).toHaveCount(6);
  await expect(page.getByText("added nothing material")).toHaveCount(0);
  const table = page.getByRole("region", { name: "Verdicts side by side" });
  await table.getByRole("row", { name: /^Status quo/ }).evaluate((row) => row.scrollIntoView({ block: "center" }));
  await expect(table.getByRole("row", { name: /^Because/ })).toContainText("7");
  await table.getByRole("button", { name: "Because" }).click();
  await table.getByRole("row", { name: /^Because/ }).evaluate((row) => row.scrollIntoView({ block: "end" }));
  await expect(table.getByRole("columnheader", { name: /S1/ })).toBeInViewport();
});

test("the comparison fits seven explanations and names what lies outside", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/research/hypotheses?layout=matrix");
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

test("a reference that leads nowhere is named in the filter", async ({ page }) => {
  await page.goto("/#/research/evidence?cited=F99");
  await expect(page.getByRole("status").filter({ hasText: "F99 leads to nothing in run D" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: /^Quoted by/ })).toContainText("F99");
});

test("the contents of a report are in its language", async ({ page }) => {
  await openFull(page);
  await page.goto("/#/research/reports");
  await choose(page, "Language and edition", "Vietnamese, private");
  await expect(page.locator("nav").getByRole("button", { name: "Tóm tắt" }).first()).toBeAttached();
  expect(await page.locator('nav button:text-is("Tóm tắt")').evaluateAll((items) => items.map((item) => item.closest("[lang]")!.getAttribute("lang")))).toEqual(["vi", "vi"]);
});

test("narrow: a link to the present place closes the evidence panel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/research/evidence?cited=D%3AF1");
  await page.getByRole("button", { name: "Input passage context:7" }).first().click();
  const evidence = page.getByRole("dialog", { name: "Evidence" });
  await evidence.getByRole("button", { name: "Finding F1", exact: true }).first().click();
  await evidence.getByRole("link", { name: /among the others in Evidence/ }).click();
  await expect(evidence).toBeHidden();
});

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  test(`the decision brief is above the fold at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/#/research/decision-study");
    const main = page.getByRole("main");
    await expect(page.locator("#verdict")).toHaveText("Don't say yes or no yet: set a reply date, find out, then answer.");
    await expect(page.locator("#verdict")).toBeInViewport({ ratio: 1 });
    await expect(page.locator("[data-verdict-lead]").filter({ hasText: /^Do not decline now, do not accept now, and do not let the deadline pass\.$/ })).toBeInViewport({ ratio: 1 });
    await expect(main.getByText("Recommendation, written by a model after the run").filter({ visible: true })).toBeInViewport({ ratio: 1 });
    await expect(main.getByText(/^This is the verdict of S3 .*, one of 3 methods\. How it was selected/)).toBeInViewport({ ratio: 1 });
    await expect(main.getByText(/^On record as the option “Time-boxed inquiry/)).toBeInViewport();
    if (width > 1000) await expect(page.getByRole("region", { name: "Why", exact: true }).getByRole("listitem").first()).toBeInViewport({ ratio: 1 });
    // Every condition has its state in a word.
    const conditions = page.getByRole("region", { name: "It holds only if" });
    await expect(conditions.getByText("Not established", { exact: true })).toHaveCount(1);
    await expect(conditions.getByText("Assumed", { exact: true })).toHaveCount(3);
    await expect(conditions.getByText(/^(?:on|off)$/)).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
}

test("the parts of the decision are closed, in a fixed order, and open by keyboard", async ({ page }) => {
  await page.goto("/#/research/decision-study");
  await expect(page.locator("main details.disclosure-section h2")).toHaveText(["The full statement", "What would reverse the decision", "Criteria that are yours", "Assumptions and rules", "What each method recommends", "The options"]);
  await expect(page.locator("main details[open]")).toHaveCount(0);
  await page.locator("#criteria > summary").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("switch", { name: /^P1 / })).toBeVisible();
  await expect(page.getByText(/^Yours to set\./)).toBeVisible();
  const actions = page.getByRole("region", { name: "What to do, in order" });
  await actions.getByText("All 8 steps in full; 4 cannot be undone").click();
  await expect(actions.getByText(/Cannot be undone\.$/).last()).toBeVisible();
});

test("the dossier shows the wording before and after a revision", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/research/argument");
  await page.locator('[data-graph-node="finding:F13"]').click();
  const evidence = page.getByRole("complementary", { name: "Evidence" });
  await evidence.getByRole("heading", { name: "Revisions" }).click();
  await expect(evidence.getByText(/^Before/).first()).toBeVisible();
  await expect(evidence.getByText(/^The finding's words are new since the audit\./)).toBeVisible();
  await evidence.getByRole("heading", { name: "Objections" }).click();
  await expect(evidence.getByRole("button", { name: "Audit objection audit1.O3" })).toBeVisible();
});

test("hypotheses open on the comparison, and a dossier leads back to its place", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/research/hypotheses");
  await expect(page.getByRole("tab", { name: "Comparison" })).toHaveAttribute("aria-selected", "true");
  const first = page.getByRole("article", { name: "One earlier episode used as a template" });
  await expect(first).toBeVisible();
  expect((await first.boundingBox())!.y).toBeLessThan(380);
  for (const text of ["First confirmed item in support, in the analysis' order", "First confirmed item against, in the analysis' order", "Unresolved question, the first it lists", "What this does not explain"])
    await expect(first.getByRole("heading", { name: text })).toBeVisible();
  await expect(first.getByText("the same source, cited 4 times")).toBeVisible();
  await expect(page.locator(".workspace").getByRole("article").getByText(/strongest/i)).toHaveCount(0);
  await expect(page.locator(".workspace").getByText(/It need not be the strongest\./)).toBeVisible();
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
  await page.goto("/#/research/timeline?view=detailed");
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

test("the toolbar never says that nobody challenged the answer, and leads to who did", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/research/argument");
  const challenges = page.getByRole("button", { name: /^Challenges/ });
  await expect(challenges).toHaveText(/none here, 8 serious further down/);
  await challenges.click();
  await expect(page.getByRole("status").filter({ hasText: "Opened the way to " })).toBeAttached();
  await expect(page.locator('[data-graph-node^="challenge:"]').first()).toBeVisible();
});

test("nothing sticks out at 320 px, which is 400% zoom", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["reader", "research/decision-study", "research/decision-study?tab=study", "research/benchmark", "research/reports?report=research"]) {
    await page.goto(`/#/${path}`);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await fits(page, path);
  }
  const ids = await page.locator("main [id]").evaluateAll((all) => all.map((e) => e.id));
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
});

test("a case without dates says so, and leads to the passages", async ({ page }) => {
  await page.goto("/#/research/timeline");
  await expect(page.getByText("No passage here has a date")).toBeVisible();
  await expect(page.getByRole("link", { name: "Read the passages in source order" })).toHaveAttribute("href", "#/research/evidence");
  await page.getByRole("main").getByText("How to read this").filter({ visible: true }).click();
  await expect(page.getByText(/^13 passages without a date/)).toBeVisible();
});

test("the benchmark compares effort, then the record, then what did not help", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/research/benchmark");
  const measure = page.getByRole("group", { name: "Measure" });
  await expect(measure.getByRole("button", { name: /^Time taken/ })).toHaveAttribute("aria-pressed", "true");
  await expect(measure.getByRole("button", { name: /^Cost reported/ })).toContainText("for 5 of 10 attempts");
  await measure.getByRole("button", { name: /^Cost reported/ }).click();
  const bars = page.getByRole("list", { name: "Cost reported, every way of asking" }).getByRole("listitem");
  await expect(bars).toHaveCount(6);
  await expect(bars.filter({ hasText: "Codex, one call" })).toContainText("not reported");
  await expect(bars.filter({ hasText: "Claude and Codex, with review" })).toContainText("$3.23 for 5 of 10 attempts");
  await expect(page.getByText("More findings, challenges or rewrites do not mean better quality.")).toBeVisible();
  await expect(page.getByRole("article", { name: "What run D recorded" })).toContainText("9 closed by the run's rule, 6 still stand. Nobody checked the new wording of either.");
  expect(await page.getByRole("main").textContent()).not.toContain("not_put_to");
  await expect(page.getByRole("heading", { name: /^What did not help\./ })).toBeVisible();
  const study = page.getByRole("article", { name: "What the decision study chose" });
  await expect(study).toContainText("All three methods came to the same kind of option.");
  await expect(study).toContainText("Marked as a negative result by the study's own rule");
  await expect(page.getByRole("region", { name: "Where S3 scored above S1 and S2" })).toContainText("2 of 8");
  await open(page, "Compared with one call");
  await expect(page.getByRole("region", { name: "Effort relative to arm A" }).getByRole("row", { name: /with review D/ })).toContainText("10×");
});

test("the benchmark shows runs that stopped as stopped, with the recorded reason", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openFull(page, stopped());
  await page.goto("/#/research/benchmark");
  await expect(page.getByText("tried on the same case, once each. 4 finished.")).toBeVisible();
  const row = page.getByRole("list", { name: "Time taken, every way of asking" }).getByRole("listitem").filter({ hasText: "E-codex" });
  await expect(row).toContainText("stopped after 15 min 00 s");
  await expect(row.locator(".bar-fill")).toHaveAttribute("data-stopped", "true");
  await expect(page.getByRole("list", { name: "Runs that stopped" })).toContainText("transport: The invented provider reports a usage limit.");
  await expect(page.getByRole("tabpanel").getByText("not the cost of a finished run")).toBeVisible();
  await page.getByRole("button", { name: /^Tokens written/ }).click();
  await expect(page.getByRole("list", { name: "Tokens written, every way of asking" }).getByRole("listitem").filter({ hasText: "E-codex" })).toContainText("stopped at 8,100 for 6 of 12 attempts");
  await open(page, "Compared with one call");
  const multiples = page.getByRole("region", { name: "Effort relative to arm A" }).getByRole("row", { name: /E-codex/ });
  await expect(multiples).toContainText("stopped");
  await expect(multiples).not.toContainText("×");
  for (const width of [390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await settles(page, `the benchmark at ${width}`);
  }
});

test("the chronology opens a passage and leads to the detailed view", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openFull(page, dated());
  await page.goto("/#/research/timeline");
  await expect(page.getByRole("region", { name: "May 2020" })).toContainText("9 weeks without a listed passage");
  const item = page.locator('[data-passage="E0004"]');
  await item.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(item.getByRole("button", { name: "Finding F4" })).toBeVisible();
  await expect(item).toContainText("one of several places where the quoted words occur");
  await item.getByRole("button", { name: "Compare the passages" }).click();
  await expect(page.getByRole("tab", { name: "Detailed view" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("region", { name: /^Read as conflicting by/ }).getByRole("figure")).toHaveCount(2);
});

test("provenance shows an objection as an exchange", async ({ page }) => {
  await page.goto("/#/research/provenance");
  const audit = page.getByRole("listitem").filter({ hasText: "The second change condition says" }).first();
  await audit.locator("summary").click();
  await expect(audit.getByText(/^The objection is right\./)).toBeVisible();
  await expect(page.getByText("None on record.")).toBeVisible();
});

test("the decision in the record's own words, with its references", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/research/decision-study");
  const actions = page.getByRole("region", { name: "What to do, in order" });
  await actions.getByText(/^All 8 steps in full/).click();
  // The identifier is a word of the recorded sentence, and opens what it names.
  await expect(actions).toContainText("Privately answer NS5 one condition at a time");
  await actions.getByRole("button", { name: "Suggested step NS5" }).last().click();
  await shows(page.getByRole("complementary", { name: "Evidence" }), "D:NS5");
});

test("the study says that scores were added for one purpose, and shows the note that tells how", async ({ page }) => {
  await page.goto("/#/research/decision-study?tab=study");
  const scores = page.locator("section", { has: page.getByRole("heading", { name: "How the verdicts were assessed" }) });
  await expect(scores).toContainText("This table does not add the scores up. Whether the author did, to choose which verdict to show, is in the author's note above.");
  await expect(scores).toContainText("How far the blinding held is in the study's own notes, below.");
  await expect(page.getByText(/The margin is half a point on a scale of twelve/)).toBeVisible();
});

test("words that were read in different ways are marked at their passage", async ({ page }) => {
  await page.goto("/#/research/evidence");
  const row = page.locator('[data-entry="context:9"]');
  await expect(row).toContainText("The readers classed these words differently");
  await expect(row).toContainText("Claude: reported event");
  await expect(row).toContainText("Codex: stated belief");
  await expect(page.getByText("The readers classed these words differently")).toHaveCount(4);
});

test("an address of a hypothesis that does not exist says so, and can be cleared", async ({ page }) => {
  await page.goto("/#/research/hypotheses?h=H99");
  const notice = page.getByRole("status").filter({ hasText: "H99 leads to nothing here." });
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Clear it" }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator("#view-title")).toBeFocused();
  expect(await page.evaluate(() => window.location.hash)).not.toContain("H99");
});

test("one first heading on every page, no level left out, and every tab leads to its panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openFull(page, dated());
  for (const path of ["reader", ...VIEWS.map(([path]) => `research/${path}`), "research/reports?report=reader", "research/timeline?view=detailed"]) {
    await page.goto(`/#/${path}`);
    await expect(page.locator("main h1:visible").first()).toBeVisible();
    await expect(page.getByText("Loading", { exact: true })).toHaveCount(0);
    const levels = await page.locator("main").evaluate((main) => [...main.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter((h) => h.checkVisibility()).map((h) => Number(h.tagName[1])));
    expect(levels.filter((l) => l === 1), path).toHaveLength(1);
    levels.forEach((level, i) => expect(level - (levels[i - 1] ?? 0), `${path}, heading ${i + 1} of ${levels.join(" ")}`).toBeLessThanOrEqual(1));
    const lost = await page.locator('[role="tab"][aria-selected="true"]:visible').evaluateAll((tabs) => tabs.filter((t) => !document.getElementById(t.getAttribute("aria-controls") ?? "")).map((t) => t.textContent));
    expect(lost, path).toEqual([]);
  }
});

test("tablet: every measure of the benchmark is in sight", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/#/research/benchmark");
  const measure = page.getByRole("group", { name: "Measure" });
  await expect(measure.getByRole("button")).toHaveCount(5);
  expect(await measure.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  const box = (await measure.boundingBox())!;
  for (const tile of await measure.getByRole("button").all()) {
    const own = (await tile.boundingBox())!;
    expect(own.x + own.width).toBeLessThanOrEqual(box.x + box.width + 1);
    expect(await tile.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  }
});
