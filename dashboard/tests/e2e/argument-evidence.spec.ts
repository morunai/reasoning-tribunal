/** Research: following one conclusion, and reading the passages. */
import type { Page } from "@playwright/test";
import { full } from "../fixtures/bundles";
import { expect, fits, openFile, panel, sheet, shows, test } from "./helpers";

const card = (page: Page, id: string) => page.locator(`[data-graph-node="${id}"]`);
const wide = { width: 1440, height: 900 };

for (const [width, height] of [[1440, 900], [390, 844]] as const)
  for (const colorScheme of ["light", "dark"] as const)
    test(`argument and evidence at ${width}, ${colorScheme}`, async ({ browser, baseURL }) => {
      const page = await browser.newPage({ viewport: { width, height }, colorScheme, baseURL });
      await page.goto("/#/research/argument?focus=F4");
      await expect(page.getByRole("status").filter({ hasText: "Showing 3 of 14 objects beneath it." })).toContainText("11 not opened yet");
      await expect(page.getByRole("button", { name: "Outline", exact: true })).toHaveAttribute("aria-pressed", String(width < 768));
      await page.getByRole("button", { name: "Map", exact: true }).click();
      await expect(card(page, "finding:F4")).toBeVisible();
      await fits(page, "the map");
      await page.goto("/#/research/evidence");
      await expect(page.getByRole("status").filter({ hasText: "13 passages in all" })).toBeVisible();
      await fits(page, "the passages");
      await page.close();
    });

test("one conclusion opens step by step, down to the quoted words, the challenges and the earlier wording", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/#/research/argument?focus=F4");
  await expect(card(page, "statement:claude.S4")).toBeVisible();
  await expect(card(page, "ledger_item:claude.C11")).toHaveCount(0);
  await page.getByRole("button", { name: "Rests on 3, beneath claude.S4" }).click();
  await expect(card(page, "ledger_item:claude.C11")).toBeInViewport();
  await page.getByRole("button", { name: "Quotes 1, beneath F4" }).click();
  await expect(card(page, "entry:context:15")).toContainText("“I haven't told Bramwell about the trial part.”");
  await page.getByRole("button", { name: /^Challenges/ }).click();
  await expect(card(page, "challenge:claude.r1.X7")).toContainText("Answered by a revision, no longer stands");
  await page.getByRole("button", { name: /^Rewrites/ }).click();
  await expect(card(page, "earlier:1:claude.S4")).toContainText("She has withheld from him");
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Showing 3 of 14" })).toBeVisible();
});

test("a card opens the evidence, and any card can become the start", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/#/research/argument");
  await card(page, "finding:F2").click();
  await shows(panel(page), "D:F2");
  await expect(page.locator('.arg-card[data-way] [data-graph-node="answer:answer"]')).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(card(page, "finding:F2")).toBeFocused();
  await page.getByRole("button", { name: "Start from F2" }).click();
  await expect(page).toHaveURL(/focus=F2$/);
  await expect(card(page, "finding:F2")).toBeFocused();
  await expect(card(page, "answer:answer")).toHaveCount(0);
  await page.goBack();
  await expect(card(page, "answer:answer")).toBeVisible();
});

test("the map never holds more than forty objects and says what it left out", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/#/research/argument");
  // Playwright does not click what is aria-disabled. A reader can, and is told why nothing opens.
  await page.getByRole("button", { name: /^What those rest on/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "more than the map holds" })).toBeVisible();
  const closed = page.locator('.arg-steps [data-step][aria-expanded="false"]');
  const note = page.getByRole("status").filter({ hasText: /closed to keep the map readable/ });
  for (let i = 0; i < 80 && !(await note.isVisible()); i++) await closed.first().click();
  await expect(note).toBeVisible();
  expect(await page.locator("[data-card]").count()).toBeLessThanOrEqual(40);
  // Text of a card always has the size of text.
  const size = await page.locator('.arg-card[data-kind="finding"] .arg-text').first().evaluate((text) => parseFloat(getComputedStyle(text).fontSize));
  expect(size).toBeGreaterThanOrEqual(14);
});

test("the map by keyboard", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/#/research/argument?focus=F4");
  await card(page, "finding:F4").focus();
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "statement:claude.S4")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(card(page, "ledger_item:claude.C11")).toBeVisible();
  await expect(page.getByRole("button", { name: "Rests on 3, beneath claude.S4" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(card(page, "ledger_item:claude.C11")).toBeFocused();
  await page.keyboard.press("Enter");
  await shows(panel(page), "D:claude.C11");
});

test("the outline by keyboard", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/#/research/argument");
  await page.getByRole("button", { name: "Outline", exact: true }).click();
  const tree = page.getByRole("tree", { name: "Argument as an outline" });
  const row = tree.getByRole("treeitem");
  const focused = tree.locator('[role="treeitem"]:focus');
  // One stop of the Tab key for the whole tree.
  await expect(tree.locator('[role="treeitem"][tabindex="0"]')).toHaveCount(1);
  await row.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(focused).toHaveText(/^Built on\s*12$/);
  await page.keyboard.press("ArrowRight");
  await expect(focused).toContainText("F1");
  const before = await row.count();
  await page.keyboard.press("ArrowRight");
  await expect(focused).toHaveAttribute("aria-expanded", "true");
  expect(await row.count()).toBeGreaterThan(before);
  await page.keyboard.press("ArrowRight");
  await expect(focused).toHaveAttribute("aria-level", "4");
  // Closing its last open step closes the object, and the focus goes there.
  await page.keyboard.press("ArrowLeft");
  await expect(focused).toHaveAttribute("aria-level", "3");
  await expect(focused).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("End");
  await expect(row.last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(row.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await shows(panel(page), "D:F1");
  await page.keyboard.press("Escape");
  await expect(focused).toContainText("F1");
});

test("phone: a row of the outline opens a sheet from below and gets the focus back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/research/argument");
  const row = page.getByRole("treeitem").filter({ hasText: "F2" }).first();
  await row.click();
  await expect(sheet(page)).toHaveAttribute("data-side", "bottom");
  await shows(sheet(page), "D:F2");
  await sheet(page).getByRole("button", { name: "Close evidence" }).click();
  await expect(row).toBeFocused();
});

test("an address of another run chooses that run, and one that leads nowhere says so", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/#/research/argument?focus=C%3AF3");
  await expect(page.getByRole("combobox", { name: "Run" })).toContainText("C");
  await expect(card(page, "finding:F3")).toBeVisible();
  // Findings are numbered afresh in every run, so the number is not carried over.
  await page.getByRole("combobox", { name: "Run" }).click();
  await page.getByRole("option", { name: "D with review" }).click();
  await expect(card(page, "answer:answer")).toBeVisible();
  await page.goto("/#/research/argument?focus=F99");
  await expect(page.getByText("F99 has no place in the argument of run D, so this starts from the answer.")).toBeVisible();
});

test("the way from the Reader: a citation, then Follow it in Research", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  await page.locator("#findings .cite-number").first().click();
  const follow = panel(page).getByRole("link", { name: "Follow it in Research" });
  const target = decodeURIComponent((await follow.getAttribute("href"))!);
  await follow.click();
  await expect(page.getByRole("heading", { level: 1, name: /^(Argument|Evidence)$/ })).toBeVisible();
  const focus = /focus=(?:D:)?(.+)$/.exec(target)?.[1];
  if (focus) await expect(page.locator('.arg-card[data-root]')).toContainText(focus === "answer" ? "Answer" : focus);
});

test("a passage named in the address stands among its neighbours, and shows what quotes it", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/#/research/evidence?show=offer-letter%3A3");
  const row = page.locator('[data-entry="offer-letter:3"]');
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport();
  await expect(row).toContainText("Quoted by");
  await expect(page.locator("[data-entry]")).toHaveCount(13);
  await row.getByRole("button", { name: "Input passage offer-letter:3" }).click();
  await shows(panel(page), "offer-letter:3");
  await page.goto("/#/research/evidence?cited=D%3AF4");
  await expect(page.locator("[data-entry] mark")).toHaveText(["I haven't told Bramwell about the trial part."]);
});

test("filters are one step away, and clearing them gives the focus back", async ({ page }) => {
  await page.setViewportSize(wide);
  await openFile(page);
  await page.goto("/#/research/evidence");
  await expect(page.getByRole("combobox", { name: "Thread" })).toBeHidden();
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("combobox", { name: "Thread" }).click();
  await page.getByRole("option", { name: "garden" }).click();
  await expect(page.getByRole("status").filter({ hasText: "2 of 16 passages shown" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).first().click();
  const field = page.getByRole("searchbox", { name: "Text contains" });
  await expect(field).toBeFocused();
  await field.fill("no such words");
  await expect(page.getByText("No passage matches these filters")).toBeVisible();
});

test("pages of passages", async ({ page }) => {
  await page.setViewportSize(wide);
  const bundle = full();
  for (let i = 0; i < 240; i++) bundle.case.entries.push({ ...bundle.case.entries[0]!, id: `extra:${i}`, header_id: null, text: `An invented passage, number ${i}.` });
  await openFile(page, bundle);
  await page.goto("/#/research/evidence");
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText(/^Page 3 of 3, passages 201 to /)).toBeAttached();
  await expect(page.getByRole("region", { name: "Passages" })).toBeFocused();
  await expect(page.locator("[data-entry]").first()).toBeInViewport();
  await page.goto("/#/research/evidence?show=extra%3A150");
  await expect(page.locator('[data-entry="extra:150"]')).toBeFocused();
});

test("on paper the argument is the outline, whole, without its controls", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/#/research/argument");
  await expect(card(page, "finding:F2")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  // The width of A4 without its margins.
  await page.setViewportSize({ width: 658, height: 1000 });
  await expect(page.locator(".arg-map")).toBeHidden();
  await expect(page.getByRole("combobox", { name: "Start from" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Start over" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Argument, run D" })).toBeVisible();
  await expect(page.getByRole("treeitem").first()).toContainText("The record does not support turning the job down");
  const rows = page.getByRole("treeitem");
  expect(await rows.count()).toBeGreaterThan(5);
  const over = await rows.evaluateAll((all) => all.filter((row) => [row, ...row.querySelectorAll("p")].some((e) => e.getBoundingClientRect().right > window.innerWidth + 1 || e.scrollWidth > e.clientWidth + 1)).map((row) => row.textContent));
  expect(over).toEqual([]);
});
