/** What the Reader promises a first-time visitor, on the published demonstration and on bundles that hold less. */
import type { Locator, Page } from "@playwright/test";
import { bare, digested, full, published } from "../fixtures/bundles";
import { expect, fits, openFile, panel, shows, test } from "./helpers";

const demo = published();
const digest = demo.digests![0]!;
const wide = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

/** Whole and unobstructed inside the window as it opens, without any scrolling. */
const atOnce = async (where: Locator) => {
  await expect(where).toBeVisible();
  await expect(where).toBeInViewport({ ratio: 1 });
};
const cell = (page: Page, title: string) => page.locator("#summary .panel", { has: page.getByRole("heading", { name: title, exact: true }) });

for (const colorScheme of ["light", "dark"] as const) {
  test(`laptop, ${colorScheme}: the first screen answers what, how well supported, what is open and why it matters`, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ viewport: wide, colorScheme, baseURL });
    await page.goto("/");
    await atOnce(page.getByRole("heading", { level: 1, name: digest.conclusion.headline }));
    await atOnce(page.getByText(digest.question));
    await atOnce(cell(page, "How strong is the support?"));
    await atOnce(cell(page, "What is still uncertain?"));
    await atOnce(cell(page, "Why does it matter?"));
    await expect(cell(page, "How strong is the support?")).toContainText(digest.support.statement.slice(0, 60));
    await expect(cell(page, "What is still uncertain?").getByRole("listitem")).toHaveCount(3);
    await expect(cell(page, "What is still uncertain?")).toContainText(`Could answer: ${digest.uncertain[0]!.who_could_answer}`);
    await expect(cell(page, "Why does it matter?")).toContainText(digest.why_it_matters.text.slice(0, 60));
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.close();
  });

  test(`phone, ${colorScheme}: conclusion and support are seen without scrolling`, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ viewport: phone, colorScheme, baseURL });
    await page.goto("/");
    await atOnce(page.getByRole("heading", { level: 1 }));
    const support = page.locator("#summary .hero").getByText(digest.support.statement.slice(0, 60));
    await atOnce(support);
    // The button that floats at the bottom does not lie on it.
    const [line, button] = [await support.boundingBox(), await page.getByRole("button", { name: /^Contents\./ }).boundingBox()];
    expect(line!.y + line!.height).toBeLessThan(button!.y);
    await page.close();
  });
}

test("the figure: what the case turns on, its passages, and the slot that stays empty", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  const figure = page.locator("#summary figure");
  const pivot = digest.pivot!;
  await expect(figure).toContainText(pivot.claim);
  await expect(figure).toContainText("A prediction");
  await expect(figure.locator("li button")).toHaveCount(pivot.sources.length);
  await expect(figure).toContainText(pivot.missing!.label);
  await expect(figure).toContainText("No support from here");
  await figure.locator("li button").first().click();
  await shows(panel(page), pivot.sources[0]!.quote_ref);
});

test("nothing of the account is lost: what the first screen shortens opens in place", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  const end = digest.conclusion.body.slice(-60);
  await expect(page.getByText(end)).toBeHidden();
  await page.getByText("Read the whole conclusion").click();
  await expect(page.getByText(end)).toBeVisible();
  await expect(page.locator("#uncertainty")).toContainText(digest.uncertain[1]!.text);
  for (const limit of digest.method.limits) await expect(page.locator("#method")).toContainText(limit);
  for (const reason of digest.recommendation!.why) await expect(page.locator("#recommendation")).toContainText(reason);
});

test("a citation shows the exact words of the record", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  const cite = page.locator("#findings .cite-number").first();
  await cite.scrollIntoViewIfNeeded();
  const place = await page.evaluate(() => window.scrollY);
  await cite.click();
  await shows(panel(page), "D:F1");
  const quoted = demo.arms.find((a) => a.id === "D")!.tribunal!.findings[0]!.quotes[0]!.text;
  await expect(panel(page).locator("mark").first()).toHaveText(quoted);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await expect(cite).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(place);
});

test("the review window: before, after, who objected, and a comparison word by word where one is possible", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  const changed = page.locator("#changes");
  const first = digest.changed[0]!;
  await expect(changed.locator("[data-change]")).toHaveAttribute("data-change", first.change_ref);
  // The account's removed and added line, then the recorded wordings.
  await expect(changed.locator('.diff-line[data-side="before"]')).toContainText(first.plain_before);
  await expect(changed.locator('.diff-line[data-side="after"]')).toContainText(first.plain_after);
  const recorded = demo.arms.find((a) => a.id === "D")!.tribunal!.changes.find((c) => c.ref === first.change_ref)!;
  for (const side of [recorded.before, recorded.after]) await expect(changed).toContainText((side as { text: string }).text);
  await expect(changed).toContainText("Recorded by the run, word for word");
  // The final answer was changed in few places, so its words are marked.
  await changed.getByRole("navigation", { name: "Recorded changes" }).getByRole("link", { name: /The final answer/ }).click();
  await expect(changed.locator("del.diff-removed, .diff-removed").first()).toBeVisible();
  await expect(changed.locator("ins.diff-added, .diff-added").first()).toBeVisible();
});

test("the list of changes by keyboard, and an address for each", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/#/reader?change=claude.S13");
  await expect(page.locator("[data-change]")).toHaveAttribute("data-change", "claude.S13");
  await expect(page.locator("#changes-title")).toBeInViewport();
  const link = page.getByRole("navigation", { name: "Recorded changes" }).getByRole("link").nth(4);
  await link.focus();
  const before = await page.evaluate(() => [window.scrollY, window.history.length]);
  await page.keyboard.press("Enter");
  await expect(link).toHaveAttribute("aria-current", "true");
  await expect(link).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`change=${digest.changed[4]!.change_ref}`));
  expect(await page.evaluate(() => [window.scrollY, window.history.length])).toEqual(before);
  // A jump elsewhere keeps the choice.
  await page.getByRole("navigation", { name: "Parts of this page" }).getByRole("link", { name: "Where they disagreed" }).click();
  await expect(page.locator("#disagreements-title")).toBeInViewport();
  await expect(page.locator("[data-change]")).toHaveAttribute("data-change", digest.changed[4]!.change_ref);
});

test("the rail by keyboard", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const link = page.getByRole("navigation", { name: "Parts of this page" }).getByRole("link", { name: "Still uncertain" });
  await link.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#uncertainty-title")).toBeInViewport();
  await expect(link).toHaveAttribute("aria-current", "location");
  await expect(link).toBeFocused();
});

test("the challenges: every one is in a group, and a group leads to the rewrite", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  const section = page.locator("#disagreements");
  await expect(section).toContainText("35 challenges, and what became of them");
  const group = section.locator("details", { hasText: "Rewritten, but not checked again" }).last();
  await group.locator("summary").first().click();
  await group.getByRole("link", { name: "See the rewrite" }).first().click();
  await expect(page.locator("#changes")).toBeFocused();
  await expect(page.locator("#changes-title")).toBeInViewport();
});

test("Research is one action away, from the button and from the bar", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  await page.locator("#summary").getByRole("link", { name: "Explore the argument" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Argument" })).toBeVisible();
  await page.goto("about:blank");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // The key named on the button does what the button does.
  await page.keyboard.press("r");
  await expect(page.getByRole("heading", { level: 1, name: "Argument" })).toBeVisible();
});

test("the last parts: explanations, advice, effort", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  await expect(page.locator("#interpretations").getByRole("link", { name: /^Compare all 7/ })).toHaveAttribute("href", "#/research/hypotheses");
  await expect(page.locator("#recommendation")).toContainText("3 methods gave a verdict. All of them chose this option.");
  const method = page.locator("#method");
  await method.getByRole("button", { name: "Calls", exact: true }).click();
  await expect(method.getByRole("list", { name: "Calls, for each way of asking" })).toBeVisible();
});

test("phone: one part of a change at a time", async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto("/");
  const parts = page.locator("#changes").getByRole("group", { name: "Part of the change" });
  await parts.getByRole("button", { name: /^Objections?$/ }).click();
  await expect(page.locator("#changes")).toContainText("questioned its own wording");
  await parts.getByRole("button", { name: "After" }).click();
  await expect(page.locator("#changes").getByText("wrote after review")).toBeVisible();
  await expect(page.locator("#changes").getByText("wrote at first")).toBeHidden();
});

test("a richer account: who could answer, the recorded wording, the advice", async ({ page }) => {
  await page.setViewportSize(phone);
  await openFile(page, digested());
  await atOnce(page.locator("#summary .hero").getByText("It rests on one person's account and one letter."));
  await expect(page.locator("#summary")).toContainText("Could answer: Bramwell himself.");
  await page.locator("#findings details summary").first().click();
  await expect(page.locator("#findings")).toContainText("Recorded by the run, word for word");
  await expect(page.locator("#uncertainty")).toContainText("Bramwell himself.");
  await expect(page.locator("#recommendation-title")).toHaveText("Ask for more time first.");
  await expect(page.locator("#recommendation")).toContainText("By when, and what can be undone (1 of 2 cannot)");
});

for (const [name, bundle, parts] of [
  ["the runs alone", bare, ["summary", "findings", "revealed", "disagreements", "changes", "interpretations", "uncertainty", "method", "deeper"]],
  ["an analysis but no account", full, ["summary", "findings", "revealed", "disagreements", "changes", "interpretations", "uncertainty", "recommendation", "method", "deeper"]],
] as const) {
  for (const width of [390, 768, 1440, 1920]) {
    test(`complete at ${width} with ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openFile(page, bundle());
      expect(await page.locator("main section[id]").evaluateAll((all) => all.map((s) => s.id))).toEqual([...parts]);
      await expect(page.getByText("The run's own answer", { exact: true })).toBeVisible();
      await expect(page.getByText("written after the run").and(page.locator("#summary *"))).toHaveCount(0);
      // Every part has a heading and something to read below it.
      for (const id of parts) expect((await page.locator(`#${id}`).innerText()).length, id).toBeGreaterThan(80);
      await expect(page.locator("#summary figure")).toContainText("Rests on 12 findings");
      await fits(page, name);
    });
  }
}

test("identifiers are not the language of the Reader", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Recorded wordings are exact and may name one; they stand in the review window and in closed parts.
  const text = await page.locator("main").evaluate((main) => {
    const copy = main.cloneNode(true) as HTMLElement;
    for (const e of copy.querySelectorAll("#changes, details, .cite-list, .sr-only")) e.remove();
    return copy.textContent ?? "";
  });
  expect(text.match(/\b(?:F|OQ|CC|NS|H)\d+\b|\b(?:claude|codex)\.(?:r\d\.)?[SXC]\d+\b/g)).toBeNull();
});
