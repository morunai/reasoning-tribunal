/** What the Reader promises a first-time visitor, on the published demonstration and on bundles that hold less. */
import type { Locator, Page } from "@playwright/test";
import { bare, digested, full, published, stopped } from "../fixtures/bundles";
import { expect, fits, openFile, panel, settles, sheet, shows, test } from "./helpers";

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
    await atOnce(cell(page, "What it rests on"));
    await atOnce(cell(page, "What is still uncertain?"));
    await atOnce(cell(page, "Why does it matter?"));
    // Whole: what qualifies a statement often stands last. Nothing of it waits behind a button.
    await atOnce(page.getByText(digest.conclusion.body));
    for (const part of digest.support.statement.split(/(?<=\.) /)) await atOnce(cell(page, "What it rests on").getByText(part));
    await atOnce(page.getByText(digest.why_it_matters.text));
    await expect(page.locator("#summary").getByRole("button", { name: "More", exact: true })).toHaveCount(0);
    // The next row begins on the same screen, and both columns of the first start on one line.
    await expect(page.getByRole("heading", { name: "What changed after review" })).toBeInViewport({ ratio: 1 });
    const tops = await page.evaluate(() => [".hero-text .layer-mark", ".hero-figure figcaption"].map((s) => document.querySelector(s)!.getBoundingClientRect().top));
    expect(Math.abs(tops[0]! - tops[1]!)).toBeLessThanOrEqual(2);
    await expect(cell(page, "What is still uncertain?").getByRole("listitem")).toHaveCount(4);
    await expect(page.locator("#summary").getByText("Not checked by a second model")).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.close();
  });

  test(`phone, ${colorScheme}: the whole conclusion and its support are seen without scrolling, and a switch leads to the rest`, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ viewport: phone, colorScheme, baseURL });
    await page.goto("/");
    const headline = page.getByRole("heading", { level: 1 });
    await atOnce(headline);
    expect(await headline.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(34);
    await atOnce(page.getByText(digest.conclusion.body));
    for (const part of digest.support.statement.split(/(?<=\.) /)) await atOnce(cell(page, "What it rests on").getByText(part));
    const choice = page.getByRole("group", { name: "About the conclusion" });
    await expect(cell(page, "Why does it matter?")).toBeHidden();
    await choice.getByRole("button", { name: "Uncertain" }).click();
    await expect(cell(page, "What is still uncertain?").getByRole("listitem")).toHaveCount(4);
    await choice.getByRole("button", { name: "Why it matters" }).click();
    await atOnce(page.getByText(digest.why_it_matters.text));
    await expect(cell(page, "What it rests on")).toBeHidden();
    // Paper has no switch, so it has all three.
    await page.emulateMedia({ media: "print" });
    for (const title of ["What it rests on", "What is still uncertain?", "Why does it matter?"]) await expect(cell(page, title)).toBeVisible();
    await page.emulateMedia({ media: "screen" });
    // Nothing floats over the first screen.
    await expect(page.getByRole("button", { name: /^Contents\./ })).toBeHidden();
    await page.close();
  });
}

test("tablet: the three answers stand right under the conclusion, before the buttons and the figure", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/");
  for (const title of ["What it rests on", "What is still uncertain?", "Why does it matter?"]) await atOnce(cell(page, title));
  const tops = await page.evaluate(() => [".hero-text", ".hero-cells", ".hero-actions", ".hero-figure"].map((s) => document.querySelector(s)!.getBoundingClientRect().top));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
});

test("a long statement shows its first sentence, and the rest on request", async ({ page }) => {
  await page.setViewportSize(wide);
  const bundle = digested();
  const rest = "Nobody but her was heard, and what she says of him was checked against nothing else. ".repeat(6).trim();
  bundle.digests[0].support.statement = `It rests on one account. ${rest}`;
  bundle.digests[0].conclusion.body = `He has not said it. ${rest}`;
  await openFile(page, bundle);
  const support = cell(page, "What it rests on");
  await atOnce(support.getByText("It rests on one account."));
  const text = support.getByText(rest.slice(0, 40));
  const height = () => text.evaluate((e) => e.closest("p")!.clientHeight);
  const before = await height();
  // What is seen ends where a sentence ends, at every width.
  const seen = () => support.locator(".clamp").evaluate((e) => {
    const copy = e.cloneNode(true) as HTMLElement;
    for (const hidden of copy.querySelectorAll(".clamp-rest")) hidden.remove();
    return copy.textContent.trim();
  });
  for (const width of [1100, 1280, 1920, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(support.getByRole("button", { name: "More", exact: true })).toBeVisible();
    expect(await seen()).toMatch(/else\.$/);
    expect(await support.locator(".clamp").evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  }
  await expect(page.getByRole("heading", { name: "What changed after review" })).toBeInViewport();
  const more = support.getByRole("button", { name: "More", exact: true });
  await more.focus();
  await page.keyboard.press("Enter");
  expect(await height()).toBeGreaterThan(before * 2);
  await expect(support.getByRole("button", { name: "Less", exact: true })).toBeFocused();
  await expect(support.getByRole("button", { name: "Less", exact: true })).toHaveAttribute("aria-expanded", "true");
});

test("the numbers of the page run in reading order, without gaps", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  await expect(page.locator("#deeper")).toBeAttached();
  const numbers = await page.locator("main .cite-number").evaluateAll((all) => all.filter((e) => !e.closest("details")).map((e) => Number(e.textContent)));
  let most = 0;
  for (const n of numbers) {
    expect(n).toBeLessThanOrEqual(most + 1);
    most = Math.max(most, n);
  }
  expect(most).toBeGreaterThan(30);
  expect(numbers.slice(0, 8)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  // Opening a part changes no number.
  await page.locator("#findings details summary").first().click();
  expect(await page.locator("main .cite-number").evaluateAll((all) => all.filter((e) => !e.closest("details")).map((e) => Number(e.textContent)))).toEqual(numbers);
});

test("the figure: what the case turns on, its passages, and the slot that stays empty", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  const figure = page.locator("#summary figure");
  const pivot = digest.pivot!;
  await expect(figure).toContainText(pivot.claim);
  await expect(figure).toContainText("A prediction");
  await expect(figure.locator("li button")).toHaveCount(pivot.sources.length);
  await expect(figure).toContainText(pivot.missing!.label);
  await expect(figure).toContainText("Not in the record");
  await expect(figure).toContainText("What the case turns on, and what the record says about it");
  await figure.locator("li button").first().click();
  await shows(panel(page), pivot.sources[0]!.quote_ref);
});

for (const appearance of ["mono", "glow"] as const) {
  test(`${appearance}: a long claim stays wide in the figure, and the evidence panel has all of it`, async ({ page }) => {
    await page.setViewportSize(wide);
    await page.addInitScript((value) => value === "glow" && localStorage.setItem("tribunal-dashboard:appearance", value), appearance);
    const bundle = digested();
    // As long as the exporter allows.
    const claim = "He will certainly end the relationship within months of the move if she accepts the post, whatever he says about it now.";
    expect(claim.length).toBeLessThanOrEqual(120);
    expect(claim.length).toBeGreaterThan(115);
    bundle.digests[0].pivot!.claim = claim;
    await openFile(page, bundle);
    const box = page.locator(".claim");
    const text = box.getByRole("button", { name: claim });
    await expect(text).toHaveText(claim);
    const [outer, inner] = [(await box.boundingBox())!, (await text.boundingBox())!];
    expect(inner.width).toBeGreaterThan(inner.height);
    expect(outer.height).toBeLessThanOrEqual(outer.width + 1);
    // No line of it runs out of the shape it stands in.
    if (appearance === "mono") {
      const [x, y, r] = [outer.x + outer.width / 2, outer.y + outer.height / 2, outer.width / 2];
      const lines = await text.evaluate((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        return [...range.getClientRects()].map(({ left, right, top, bottom }) => ({ left, right, top, bottom }));
      });
      for (const l of lines) for (const px of [l.left, l.right]) for (const py of [l.top + 3, l.bottom - 3]) expect(Math.hypot(px - x, py - y)).toBeLessThan(r);
    } else expect(inner.y + inner.height).toBeLessThan(outer.y + outer.height);
    await text.click();
    await shows(panel(page), "pivot:en");
    await expect(panel(page).getByRole("heading", { level: 2 })).toContainText(claim);
    await expect(panel(page)).toContainText(bundle.digests[0].pivot!.missing!.note);
    await expect(panel(page).getByText("Written after the run")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(text).toBeFocused();
  });
}

test("nothing of the account is lost", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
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
  // Whole and exact, once the words for screen readers are taken out.
  const words = () => changed.evaluate((section) => {
    const copy = section.cloneNode(true) as HTMLElement;
    for (const e of copy.querySelectorAll(".sr-only")) e.remove();
    return copy.textContent;
  });
  for (const side of [recorded.before, recorded.after]) await expect.poll(words).toContain((side as { text: string }).text);
  await expect(changed).toContainText("Recorded by the run, word for word");
  // It opens on a change whose recorded words can be compared. The plain sentences are two labels, not a struck paragraph.
  await expect(changed.getByText("Struck words went. Marked words are new.")).toBeVisible();
  await expect(changed.locator(".diff-line del")).toHaveCount(0);
  await expect(changed.locator('.diff-line[data-side="before"]')).toContainText("Before");
  await expect(changed).toContainText("11 texts were reworded after a challenge. After the audit, the final answer and 2 findings were reworded, and 1 finding was newly marked as contested.");
  // The final answer was changed in few places, so its words are marked. Both objections that led to it are there.
  await changed.getByRole("navigation", { name: "Recorded changes" }).getByRole("link", { name: /The final answer/ }).click();
  await expect(changed.locator("del.diff-removed, .diff-removed").first()).toBeVisible();
  await expect(changed.locator("ins.diff-added, .diff-added").first()).toBeInViewport();
  await expect(changed.getByText("The reply names the answer as changed too.")).toBeVisible();
  // Two texts that share a stretch of words are marked too, each on its own side.
  await page.goto("/#/reader?change=claude.S13");
  await expect(changed.getByText("Struck words went. Marked words are new.")).toBeVisible();
  await expect(changed.locator("del.diff-removed").first()).toContainText("asks him to take");
  await expect(changed.locator("ins.diff-added").first()).toContainText("might be a wish to have");
});

test("a change that only the reply names has its reason, and says how the two are joined", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/#/reader?change=claude.S5");
  await expect(page.locator("#changes")).toContainText("The reply names this change.");
  await expect(page.locator("#changes")).toContainText("questioned its own wording");
  await expect(page.locator("#changes")).not.toContainText("No challenge is linked");
});

test("a long change shows its changed words at once, and paper has all of it", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/#/reader?change=answer");
  const changed = page.locator("#changes");
  await expect(changed.locator("del.diff-removed").first()).toBeInViewport();
  const after = demo.arms.find((a) => a.id === "D")!.tribunal!.answer.text!;
  await expect(changed.getByText(after.slice(-40)).first()).toBeHidden();
  await page.emulateMedia({ media: "print" });
  const last = changed.locator("p", { hasText: after.slice(-40) }).filter({ visible: true }).first();
  await expect(last).toBeVisible();
  expect(await last.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
});

test("the arrows between changes keep the focus at both ends", async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto("/");
  const next = page.getByRole("button", { name: "Next change" });
  await next.focus();
  for (let i = 0; i < 13; i++) await page.keyboard.press("Enter");
  await expect(page.locator("#changes").getByRole("status").filter({ hasText: "Change 12 of 12" })).toBeAttached();
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute("aria-disabled", "true");
});

test("print leaves the controls out and nothing cut", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("tribunal-dashboard:appearance", "glow"));
  await page.setViewportSize({ width: 794, height: 1100 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.emulateMedia({ media: "print" });
  for (const name of ["Read the findings", "Explore the argument", /^All 5/]) await expect(page.locator("#summary").getByText(name)).toBeHidden();
  await expect(page.locator("#summary figure")).toContainText(digest.pivot!.missing!.note);
  expect(await page.locator(".figure-card[data-empty] .type-small").evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
});

test("phone: what has the focus is never under the button that floats", async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const covered: string[] = [];
  for (let i = 0; i < 90; i++) {
    await page.keyboard.press("Tab");
    const under = await page.evaluate(() => {
      const [on, floats] = [document.activeElement!, document.querySelector('button[aria-label^="Contents."]')!];
      if (on === floats || !floats.checkVisibility({ visibilityProperty: true })) return null;
      const [a, b] = [on.getBoundingClientRect(), floats.getBoundingClientRect()];
      return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top && a.height < 200 ? (on.getAttribute("aria-label") ?? on.textContent) : null;
    });
    if (under) covered.push(under);
  }
  expect(covered).toEqual([]);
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
  // One set of counts in sight; the bookkeeping behind it opens on demand.
  await expect(section).toContainText("4 points in dispute, 1 of them between the models: 1 settled, 2 settled in part, 1 still open.");
  const between = section.getByRole("region", { name: "Between the models" });
  await expect(between.getByRole("article")).toHaveCount(1);
  await expect(between).toContainText("Codex objected to Claude");
  await expect(section.getByRole("region", { name: /^Raised by a model against its own reading/ }).getByRole("article")).toHaveCount(3);
  await expect(section.getByText("Closed by the run's rule").first()).toBeHidden();
  await section.getByRole("heading", { name: "All 35 challenges, and what became of them" }).click();
  await expect(section.getByText("Nobody checked the new wording.").first()).toBeVisible();
  const group = section.locator("details details", { hasText: "Rewritten, still standing" });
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
  await expect(page.locator("#recommendation")).toContainText("All 3 ways of deciding came to the same kind of option. That does not show it is right.");
  // Each condition with its state, and the open one leads to its question.
  const conditions = page.locator("#recommendation").getByRole("region", { name: "It holds only if" });
  await expect(conditions.getByRole("link", { name: "Not established" })).toHaveAttribute("href", "#/reader?part=uncertainty");
  await expect(conditions.getByText("Assumed", { exact: true })).toHaveCount(3);
  const method = page.locator("#method");
  await expect(method).toContainText("A second model checked 14 of the 34 parts of this account. Not checked: the conclusion,");
  await expect(method).toContainText("everything under What it revealed");
  await expect(page.locator("#revealed").getByText("Not checked by a second model")).toBeVisible();
  await expect(page.locator("#recommendation").getByText("Not checked by a second model")).toBeVisible();
  await expect(method).toContainText("The one shown won by half a point");
  await page.locator("#revealed").getByText("What the models said every reading had missed (8, word for word)").click();
  await expect(page.locator("#revealed").getByText("raised this")).toHaveCount(8);
  await expect(method).toContainText("counts as a negative result for the extra effort");
  await expect(method.getByRole("link", { name: /^Compare the answers/ })).toHaveAttribute("href", "#/research/benchmark?tab=answers");
  await method.getByRole("button", { name: "Calls", exact: true }).click();
  await expect(method.getByRole("list", { name: "Calls, for each way of asking" })).toBeVisible();
});

test("phone: one part of a change at a time", async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto("/");
  const parts = page.locator("#changes").getByRole("group", { name: "Part of the change" });
  await parts.getByRole("button", { name: /^Objections?$/ }).click();
  await expect(page.locator("#changes")).toContainText("Codex objected");
  await parts.getByRole("button", { name: "After" }).click();
  await expect(page.locator("#changes").getByText("wrote after review")).toBeVisible();
  await expect(page.locator("#changes").getByText("wrote at first")).toBeHidden();
});

test("a richer account: who could answer, the recorded wording, the advice", async ({ page }) => {
  await page.setViewportSize(phone);
  await openFile(page, digested());
  await atOnce(page.locator("#summary .hero").getByText("It rests on one person's account and one letter."));
  // Its one topic is two readings that nobody put to each other, which is no dispute between the models.
  await expect(page.locator("#disagreements").getByRole("region", { name: "Read differently, but never put to each other" })).toContainText("What the tiredness explains");
  await page.locator("#findings details summary").first().click();
  await expect(page.locator("#findings")).toContainText("Recorded by the run, word for word");
  await expect(page.locator("#uncertainty")).toContainText("Bramwell himself.");
  await expect(page.locator("#recommendation-title")).toHaveText("Ask for more time first.");
  await expect(page.locator("#recommendation")).toContainText("By when, and what can be undone (1 of 2 cannot)");
});

for (const [name, bundle, parts] of [
  ["the runs alone", bare, ["summary", "changes", "findings", "revealed", "disagreements", "interpretations", "uncertainty", "method", "deeper"]],
  ["an analysis but no account", full, ["summary", "changes", "findings", "revealed", "disagreements", "interpretations", "uncertainty", "recommendation", "method", "deeper"]],
] as const) {
  for (const width of [390, 768, 1440, 1920]) {
    test(`complete at ${width} with ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openFile(page, bundle());
      expect(await page.locator("main section[id]").evaluateAll((all) => all.map((s) => s.id))).toEqual([...parts]);
      await expect(page.getByText("The run's own answer", { exact: true })).toBeVisible();
      await expect(page.locator("#summary").getByText(/^Asked: /)).toBeVisible();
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

test("Back returns to the place a jump was made from", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  await expect(page.locator("#deeper")).toBeAttached();
  await page.evaluate(() => window.scrollTo(0, 120));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(120);
  await page.getByRole("link", { name: "All 5 open questions" }).click();
  await expect(page.locator("#uncertainty-title")).toBeInViewport();
  const there = await page.evaluate(() => window.scrollY);
  await page.goBack();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(120);
  await page.goForward();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(there);

  // The same through the list on a phone, from the middle of the page.
  await page.setViewportSize(phone);
  await page.goto("about:blank");
  await page.goto("/");
  await expect(page.locator("#deeper")).toBeAttached();
  await page.evaluate(() => window.scrollTo(0, 4000));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(4000);
  await page.getByRole("button", { name: /^Contents\./ }).click();
  await page.getByRole("dialog", { name: "Contents" }).getByRole("link", { name: "Still uncertain" }).click();
  await expect(page.locator("#uncertainty-title")).toBeInViewport();
  await page.goBack();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(4000);
});

for (const width of [1340, 1440, 1920]) {
  test(`at ${width} the page makes room for the evidence: nothing is under it, and the claim stays where it was`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const cite = page.locator("#summary .panel", { hasText: "What is still uncertain?" }).locator(".cite-number").nth(1);
    const top = () => cite.evaluate((e) => Math.round(e.getBoundingClientRect().top));
    const [before, scroll] = [await top(), await page.evaluate(() => window.scrollY)];
    await cite.click();
    await expect(panel(page)).toBeVisible();
    expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
    await fits(page, "the page beside the panel");
    const covered: string[] = [];
    await cite.focus();
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Tab");
      const under = await page.evaluate(() => {
        const [on, box] = [document.activeElement!, document.querySelector('aside[aria-label="Evidence"]')!];
        if (box.contains(on) || on.closest("header")) return null;
        const [a, b] = [on.getBoundingClientRect(), box.getBoundingClientRect()];
        return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom ? (on.getAttribute("aria-label") ?? on.textContent) : null;
      });
      if (under) covered.push(under);
    }
    expect(covered).toEqual([]);
    // Closed at once, everything is as it was.
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.scrollTo(0, 0));
    await cite.click();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(cite).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  });
}

test("below that width the evidence is a sheet over the page", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.locator("#summary .cite-number").first().click();
  await expect(sheet(page)).toHaveAttribute("data-side", "right");
});

test("an open question says that nothing answers it, and names what else stands behind the sentence", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  await page.locator("#summary .panel", { hasText: "What is still uncertain?" }).locator(".cite-number").first().click();
  const box = panel(page);
  await shows(box, "D:OQ1");
  await expect(box).toContainText("The run recorded this question as open, and names no passage that answers it.");
  await expect(box.locator("mark").first()).toBeInViewport();
  await box.getByRole("button", { name: "What his one reported reply meant cannot be settled from the account." }).click();
  await shows(box, "D:F3");
  await expect(box).toContainText("Evidence 3 of 5");
});

test("paper: the light behind the figure is left out", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".claim")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  const look = await page.evaluate(() => {
    const claim = getComputedStyle(document.querySelector(".claim")!);
    return [claim.boxShadow, claim.backgroundImage, claim.backgroundColor, getComputedStyle(document.querySelector(".wires")!).animationName, getComputedStyle(document.querySelector(".hero")!, "::before").display, getComputedStyle(document.querySelector(".hero-figure")!, "::before").display];
  });
  expect(look).toEqual(["none", "none", "rgb(255, 255, 255)", "none", "none", "none"]);
});

test("with a finger: a number is a target of 32 pixels or more, and keys are not spoken of", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ viewport: phone, hasTouch: true, isMobile: true, baseURL });
  await page.goto("/");
  const target = await page.locator("#summary .cite-number").first().evaluate((e) => {
    const { width, height } = getComputedStyle(e, "::after");
    return [parseFloat(width), parseFloat(height)];
  });
  for (const side of target) expect(side).toBeGreaterThanOrEqual(32);
  await expect(page.locator("#summary kbd").first()).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("switch", { name: "Reduce motion" })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Single-key shortcuts" })).toBeHidden();
  await page.close();
});

test("the advice comes first, then two reasons, and the others open in place", async ({ page }) => {
  await page.setViewportSize(wide);
  await page.goto("/");
  const advice = page.locator("#recommendation");
  const { why, next_steps } = digest.recommendation!;
  const top = (where: Locator) => where.evaluate((e) => e.getBoundingClientRect().top);
  const reasons = advice.getByRole("region", { name: "Why", exact: true });
  for (const name of ["What to do, in order", "It holds only if"]) expect(await top(advice.getByRole("region", { name }))).toBeLessThan(await top(reasons));
  await expect(advice.getByText(next_steps[0]!)).toBeVisible();
  await expect(reasons.getByText(why[1]!)).toBeVisible();
  await expect(reasons.getByText(why[2]!)).toBeHidden();
  await reasons.getByText(`${why.length - 2} more reasons`).click();
  for (const reason of why) await expect(reasons.getByText(reason)).toBeVisible();
});

test("what review changed is the second part, one button away on every screen", async ({ page }) => {
  for (const size of [phone, { width: 768, height: 1024 }, wide]) {
    await page.setViewportSize(size);
    await page.goto("about:blank");
    await page.goto("/");
    await expect(page.locator("#deeper")).toBeAttached();
    const names = await page.locator("main section[id]").evaluateAll((all) => all.map((s) => s.id));
    expect(names.slice(0, 3)).toEqual(["summary", "changes", "findings"]);
    // Its card opens the row under the first screen.
    await expect(page.locator(".swipe > .panel").first()).toContainText("What changed after review");
    await page.locator("#summary").getByRole("button", { name: "What review changed" }).click();
    await expect(page.locator("#changes")).toBeFocused();
    await expect(page.locator("#changes-title")).toBeInViewport();
  }
});

test("a run that stopped is never told as a finished one", async ({ page }) => {
  await page.setViewportSize(wide);
  await openFile(page, stopped());
  const card = cell(page, "What it took");
  await expect(card.locator("[data-stopped]")).toHaveCount(2);
  await expect(card).toContainText("transport: The invented provider reports a usage limit.");
  await expect(card).toContainText("Used until then: 15 min 00 s, 8,100 tokens written (reported for 6 of 12 attempts).");
  const method = page.locator("#method");
  await expect(method).toContainText("stopped after 15 min 00 s");
  await expect(method.getByRole("list", { name: "Runs that stopped" }).getByRole("listitem")).toHaveCount(2);
  await expect(method.locator(".bar-fill[data-stopped]")).toHaveCount(2);
  expect(await method.locator(".bar-fill[data-stopped]").first().evaluate((e) => getComputedStyle(e).borderTopStyle)).toBe("dashed");
  await page.setViewportSize(phone);
  await settles(page, "a page with runs that stopped");
});

test("no text of the page is cut by its lines", async ({ page }) => {
  await page.setViewportSize(wide);
  // The published example, then a bundle without an account. Each has to be drawn before it is looked at.
  for (const own of ["In plain words, written after the run", "The run's own answer"]) {
    if (own.startsWith("In plain")) await page.goto("/");
    else await openFile(page, bare());
    await expect(page.locator("#summary").getByText(own, { exact: true })).toBeVisible();
    await expect(page.locator("#deeper")).toBeAttached();
    expect(await page.locator("main").evaluate((main) => [...main.querySelectorAll("*")].filter((e) => {
      // Its label is the name of a part.
      if (e.closest('button[aria-label^="Contents."]')) return false;
      const { webkitLineClamp, textOverflow } = getComputedStyle(e);
      return webkitLineClamp !== "none" || textOverflow === "ellipsis";
    }).map((e) => e.className))).toEqual([]);
  }
});
