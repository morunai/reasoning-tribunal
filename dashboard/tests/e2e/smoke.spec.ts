/** The frame of the app: the two halves, the bar, the evidence panel, the palette, and what must never happen anywhere. */
import { bare, digested, full } from "../fixtures/bundles";
import { expect, fits, openFile, panel, sheet, shows, test } from "./helpers";

const TOOLS = ["evidence", "argument", "timeline", "hypotheses", "benchmark", "decision-study", "reports", "provenance"];

for (const [width, height] of [[390, 844], [768, 1024], [1440, 900], [1920, 1080]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`${width}x${height}, ${colorScheme}`, () => {
      test.use({ viewport: { width, height }, colorScheme });

      test("the app opens on the Reader, and nothing sticks out in either half", async ({ page }) => {
        await page.goto("/");
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("She does not know he will leave; by her own account, he has not said so.");
        await expect(page.getByText("Invented example", { exact: true }).first()).toBeVisible();
        await expect(page.getByRole("link", { name: "Reader", exact: true })).toHaveAttribute("aria-current", "page");
        expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(colorScheme === "dark" ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)");
        // Sections and their order; the rail beside them, or the button that opens the same list.
        await expect(page.locator("main section[id]")).toHaveCount(10);
        await expect(page.getByRole("navigation", { name: "Parts of this page" })).toHaveCount(width >= 1100 ? 1 : 0);
        // It comes once the first screen, with buttons of its own, is left.
        const contents = page.getByRole("button", { name: /^Contents\./ });
        await expect(contents).toHaveCount(0);
        await page.evaluate(() => window.scrollTo(0, window.innerHeight));
        await expect(contents).toHaveCount(width >= 1100 ? 0 : 1);
        await fits(page, "the Reader");
        for (const tool of TOOLS) {
          await page.goto(`/#/research/${tool}`);
          await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
          await expect(page.getByRole("navigation", { name: "Research tools" }).locator("[aria-current=page]")).toHaveAttribute("href", `#/research/${tool}`);
          await fits(page, tool);
        }
      });

      test("a citation opens the evidence, and closing it gives back the place and the focus", async ({ page }) => {
        await page.goto("/");
        const cite = page.locator("#findings").getByRole("button", { name: /^Source \d+\. Finding: / }).nth(1);
        await cite.scrollIntoViewIfNeeded();
        await page.evaluate(() => window.scrollBy(0, 40));
        const before = await page.evaluate(() => window.scrollY);
        expect(before).toBeGreaterThan(0);
        await cite.click();
        const box = width >= 1100 ? panel(page) : sheet(page);
        await shows(box, "D:F2");
        await expect(box.getByRole("heading", { level: 2 })).toBeFocused();
        // The claim, its layer and status in words, the exact quotation with source and line, and the way on.
        await expect(box.getByText("Recorded by the run").first()).toBeVisible();
        await expect(box.getByText("Reasoned by the models")).toBeVisible();
        await expect(box.locator("mark").first()).toBeVisible();
        await expect(box.getByText(/^line \d+$/).first()).toBeVisible();
        await expect(box.getByRole("link", { name: "Follow it in Research" })).toHaveAttribute("href", "#/research/argument?focus=F2");
        if (width < 768) {
          await expect(box).toHaveAttribute("data-side", "bottom");
          await box.getByRole("button", { name: "Close evidence" }).click();
        } else await page.keyboard.press("Escape");
        await expect(box).toBeHidden();
        await expect(cite).toBeFocused();
        expect(await page.evaluate(() => window.scrollY)).toBe(before);
      });
    });
  }
}

const KEY = "tribunal-dashboard:appearance";
const GROUND = { "mono-light": "rgb(255, 255, 255)", "mono-dark": "rgb(0, 0, 0)", "glow-light": "rgb(247, 247, 251)", "glow-dark": "rgb(8, 9, 13)" };

for (const appearance of ["mono", "glow"] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const [width, height] of [[1440, 900], [390, 844]] as const) {
      test(`${appearance}, ${colorScheme}, ${width}: the first screen and a tool of Research`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme });
        await page.addInitScript(([key, value]) => value === "glow" && localStorage.setItem(key!, value), [KEY, appearance]);
        await page.goto("/");
        const claim = page.locator(".claim");
        await expect(claim).toHaveAttribute("data-shape", appearance === "mono" ? "circle" : "card");
        await expect(page.locator("html")).toHaveAttribute("data-appearance", appearance);
        expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(GROUND[`${appearance}-${colorScheme}`]);
        // The one gradient in text. In Mono all of its stops are one colour.
        const stops = await page.locator(".headline-turn").evaluate((e) => new Set(getComputedStyle(e).backgroundImage.match(/rgba?\([^)]*\)/g)).size);
        expect(stops).toBe(appearance === "mono" ? 1 : 3);
        await fits(page, "the Reader");
        await page.goto("/#/research/benchmark");
        await expect(page.getByRole("heading", { level: 1, name: "Benchmark" })).toBeVisible();
        await fits(page, "the benchmark");
      });
    }
  }
}

test("the appearance: chosen in the menu or the palette, kept on reload, and nothing else is stored", async ({ page }) => {
  await openFile(page, digested());
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-appearance", "mono");
  await page.getByRole("button", { name: "Settings" }).click();
  const choice = page.getByRole("group", { name: "Appearance" });
  await choice.getByRole("button", { name: "Glow" }).click();
  await expect(choice.getByRole("button", { name: "Glow" })).toHaveAttribute("aria-pressed", "true");
  await expect(root).toHaveAttribute("data-appearance", "glow");
  await page.keyboard.press("Escape");
  const stored = () => page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
  expect(await stored()).toEqual({ local: { [KEY]: "glow" }, session: {} });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(root).toHaveAttribute("data-appearance", "glow");
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("switch to mono");
  await expect(page.getByRole("dialog", { name: "Find" }).getByRole("option").first()).toContainText("Switch to Mono");
  await page.keyboard.press("Enter");
  await expect(root).toHaveAttribute("data-appearance", "mono");
  // The default is not stored.
  expect(await stored()).toEqual({ local: {}, session: {} });
});

test("forced colours: the words of the headline are seen, and charts keep their marks", async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, "glow"), KEY);
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  const turn = page.locator(".headline-turn");
  await expect(turn).toBeVisible();
  const look = await turn.evaluate((e) => ({ color: getComputedStyle(e).color, image: getComputedStyle(e).backgroundImage }));
  expect(look.image).toBe("none");
  expect(look.color).not.toMatch(/^rgba\(.*, 0\)$/);
  const [unit, ground] = await page.evaluate(() => [getComputedStyle(document.querySelector('.unit[data-fill="solid"]')!).backgroundColor, getComputedStyle(document.body).backgroundColor]);
  expect(unit).not.toBe(ground);
});

test("the halves keep their places: scroll, filters and open parts", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator("#uncertainty-title").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 137));
  const place = await page.evaluate(() => window.scrollY);
  await page.getByRole("link", { name: "Research", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Argument" })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole("navigation", { name: "Research tools" }).getByRole("link", { name: "Evidence" }).click();
  await page.getByRole("searchbox", { name: "Text contains" }).fill("museum");
  await page.evaluate(() => window.scrollTo(0, 60));
  const inResearch = await page.evaluate(() => window.scrollY);

  await page.getByRole("link", { name: "Reader", exact: true }).click();
  await expect(page.locator("#uncertainty-title")).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(place);
  // The hidden half is out of reach.
  await expect(page.getByRole("navigation", { name: "Research tools" })).toHaveCount(0);

  await page.getByRole("link", { name: "Research", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Text contains" })).toHaveValue("museum");
  expect(await page.evaluate(() => window.scrollY)).toBe(inResearch);
  // The browser's own way back does the same.
  await page.goBack();
  await expect(page.locator("#uncertainty-title")).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(place);
});

test("R keeps the keyboard's place in each half", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const cite = page.locator("#summary .cite-number").nth(2);
  await cite.focus();
  await page.keyboard.press("r");
  await expect(page.getByRole("heading", { level: 1, name: "Argument" })).toBeVisible();
  await expect(page.locator("main")).toBeFocused();
  const card = page.locator('[data-graph-node="finding:F2"]');
  await card.focus();
  await page.keyboard.press("r");
  await expect(cite).toBeFocused();
  await page.keyboard.press("r");
  await expect(card).toBeFocused();
  // A change made in the bar leaves the focus there.
  const reader = page.getByRole("link", { name: "Reader", exact: true });
  await reader.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#summary")).toBeVisible();
  await expect(reader).toBeFocused();
});

test("the argument survives being hidden", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/research/argument");
  const card = page.locator('[data-graph-node="finding:F2"]');
  await expect(card).toBeVisible();
  await page.keyboard.press("r");
  await expect(page.locator("#findings-title")).toBeAttached();
  await expect(card).toBeHidden();
  await page.keyboard.press("r");
  await expect(card).toBeVisible();
  await card.click();
  await shows(panel(page), "D:F2");
});

test("the palette opens with the keyboard and jumps to a section, a tool and an object", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const palette = page.getByRole("dialog", { name: "Find" });
  await page.keyboard.press("ControlOrMeta+k");
  await expect(palette.getByRole("combobox")).toBeFocused();
  await expect(palette.getByRole("option", { name: "Summary" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await expect(palette.getByRole("option", { name: "What review changed" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.type("still uncertain");
  await expect(palette.getByRole("option").first()).toContainText("Still uncertain");
  await page.keyboard.press("Enter");
  await expect(palette).toBeHidden();
  await expect(page.locator("#uncertainty")).toBeFocused();
  await expect(page.locator("#uncertainty-title")).toBeInViewport();

  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("provenance");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Provenance" })).toBeVisible();

  // An exact reference comes first, whatever else has the letters.
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("claude.r1.X2");
  await expect(palette.getByRole("group").first()).toHaveAccessibleName("Challenges, recorded by the run");
  await page.keyboard.press("Enter");
  await shows(panel(page), "D:claude.r1.X2");
  await expect(panel(page).getByText("yes: nobody checked the new wording")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
  // Escape was meant for the palette only.
  await expect(panel(page)).toBeVisible();
});

test("the palette says how many results there are, and keeps every kind", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("the");
  const palette = page.getByRole("dialog", { name: "Find" });
  await expect(palette.getByText(/^\d+ of \d{3} results; type more/)).toBeVisible();
  for (const name of ["Findings, recorded by the run", "Other explanations, written after the run", "Passages of the input, recorded by the run"]) await expect(palette.getByRole("group", { name })).toBeAttached();
  await expect(palette.getByText("Contested").first()).toBeAttached();
  await page.keyboard.type("zzz");
  await expect(palette.getByText("Nothing in this bundle contains “thezzz”.")).toBeVisible();
});

test("old addresses lead to their new homes, and the way back does not trap", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (const [old, now, title] of [
    ["overview", "#/reader", null],
    ["evidence?cited=D%3AF1", "#/research/evidence?cited=D%3AF1", "Evidence"],
    ["graph", "#/research/argument", "Argument"],
    ["timeline", "#/research/timeline", "Timeline"],
    ["hypotheses?layout=board&h=H2", "#/research/hypotheses?layout=board&h=H2", "Hypotheses"],
    ["decision", "#/research/decision-study?tab=recommendation", "Decision study"],
    ["benchmark?tab=record", "#/research/benchmark?tab=record", "Benchmark"],
    ["benchmark?tab=study", "#/research/decision-study?tab=study", "Decision study"],
  ] as const) {
    await page.goto(`/#/${old}`);
    await expect.poll(() => page.evaluate(() => window.location.hash)).toBe(now);
    if (title) await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    else await expect(page.locator("#summary")).toBeVisible();
  }
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Benchmark", exact: true })).toBeVisible();
});

test("by keyboard alone: skip link, bar, citation, sources one after the other", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  const reached: string[] = [];
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press("Tab");
    reached.push(await page.evaluate(() => document.activeElement!.getAttribute("aria-label") ?? document.activeElement!.textContent!.trim()));
  }
  expect(reached.slice(0, 6)).toEqual(["Reader", "Research", "Find a claim, a passage or a tool", "Open bundle", expect.stringMatching(/ theme$/), "Settings"]);
  expect(reached[6]).toMatch(/^Source 1\. /);
  await page.keyboard.press("Enter");
  const box = panel(page);
  await shows(box, "D:answer");
  await box.getByRole("button", { name: "Next source" }).focus();
  await page.keyboard.press("Enter");
  await shows(box, "D:F1");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /^Source 1\. / }).first()).toBeFocused();
});

test("J and K go through the parts, and the letters can be switched off", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("#summary").getByRole("button", { name: "What review changed" }).locator("kbd")).toHaveText("J");
  await page.keyboard.press("j");
  await expect(page.locator("#changes")).toBeFocused();
  await page.keyboard.press("j");
  await expect(page.locator("#findings")).toBeFocused();
  await expect(page.getByRole("navigation", { name: "Parts of this page" }).getByRole("link", { name: "Key findings" })).toHaveAttribute("aria-current", "location");
  await page.keyboard.press("j");
  await expect(page.locator("#revealed")).toBeFocused();
  await page.keyboard.press("k");
  await expect(page.locator("#findings")).toBeFocused();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("switch", { name: "Single-key shortcuts" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("r");
  await expect(page.locator("#findings")).toBeVisible();
  expect(await page.evaluate(() => window.location.hash)).toContain("reader");
});

test("less motion: by the system, and by the switch", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  const toggle = page.getByRole("switch", { name: "Reduce motion" });
  const still = () => page.evaluate(() => document.documentElement.dataset.motion === "reduced");
  await expect(toggle).not.toBeChecked();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(toggle).toBeChecked();
  expect(await still()).toBe(true);
  await toggle.click();
  expect(await still()).toBe(false);
  await toggle.click();
  await page.keyboard.press("Escape");
  await page.locator(".cite-number").first().click();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--dur-panel"))).toMatch(/^0m?s$/);
});

test("phone: the bar, the contents and the menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("banner").getByText("The job, the bench and the man at the gate")).toBeVisible();
  await page.locator("#findings").evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 700));
  await page.getByRole("button", { name: /^Contents\. You are at / }).click();
  const contents = page.getByRole("dialog", { name: "Contents" });
  await contents.getByRole("link", { name: "What review changed" }).click();
  await expect(contents).toBeHidden();
  await expect(page.locator("#changes-title")).toBeInViewport();
  await expect(page.getByRole("button", { name: /^Contents\. You are at What review changed/ })).toBeVisible();

  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(menu.getByRole("button", { name: "Open bundle" })).toBeVisible();
  await menu.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await menu.getByRole("button", { name: "Find a claim, a passage or a tool" }).click();
  await expect(menu).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Find" }).getByRole("combobox")).toBeFocused();
});

test("phone: the sheet can be pulled down by its handle", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".cite-number").first().click();
  const box = sheet(page);
  await expect(box).toBeVisible();
  await page.waitForTimeout(400);
  const { x, y, width } = (await box.boundingBox())!;
  await page.mouse.move(x + width / 2, y + 12);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y + 420, { steps: 6 });
  await page.mouse.up();
  await expect(box).toBeHidden();
});

test("a bundle without an account, an analysis or a study still reads", async ({ page }) => {
  await openFile(page, bare());
  await expect(page.locator("main section[id]")).toHaveCount(9);
  await expect(page.locator("#recommendation")).toHaveCount(0);
  // A tool without material is no way deeper. Research still has it, and says that it is empty.
  await expect(page.locator("#deeper").getByRole("link", { name: /^Evidence/ })).toBeVisible();
  await expect(page.locator("#deeper").getByRole("link", { name: /^Hypotheses/ })).toHaveCount(0);
});

test("a bundle with an account speaks in its words and in its languages", async ({ page }) => {
  const bundle = digested();
  await openFile(page, bundle);
  const [first, second] = bundle.digests;
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(first.conclusion.headline);
  await expect(page.getByText("In plain words, written after the run", { exact: true })).toBeVisible();
  await page.getByRole("group", { name: "Language of the account" }).getByRole("button").last().click();
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(second.conclusion.headline);
  expect(await heading.evaluate((h) => h.closest("[lang]")!.getAttribute("lang"))).toBe(second.lang);
  await fits(page, "the Vietnamese account");
});

test("the claim in the panel follows the language of the account", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const bundle = digested();
  await openFile(page, bundle);
  await page.locator(".claim-text").click();
  await shows(panel(page), "pivot:en");
  await page.getByRole("group", { name: "Language of the account" }).getByRole("button").last().click();
  await shows(panel(page), "pivot:vi");
  await expect(panel(page).getByRole("heading", { level: 2 })).toContainText(bundle.digests[1].pivot!.claim);
});

for (const width of [1440, 390]) {
  test(`at ${width}: going through the bar by keyboard does not move the page`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.locator("#uncertainty-title").scrollIntoViewIfNeeded();
    const place = await page.evaluate(() => window.scrollY);
    expect(place).toBeGreaterThan(1000);
    const bar = page.getByRole("banner");
    await bar.getByRole("link", { name: "Reader", exact: true }).focus();
    const reached = new Set<string>();
    while (await bar.locator(":focus").count()) {
      reached.add(await bar.locator(":focus").evaluate((e) => e.getAttribute("aria-label") ?? e.textContent!));
      expect(await page.evaluate(() => window.scrollY)).toBe(place);
      await page.keyboard.press("Tab");
    }
    expect(reached.size).toBeGreaterThanOrEqual(3);
  });
}

test("what a sentence rests on: exact words first, identifiers behind the record details", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.locator("#summary .cite-number").first().click();
  const box = panel(page);
  await expect(box).toContainText(/Evidence 1 of \d/);
  await expect(box.locator("mark").first()).toBeInViewport();
  const details = box.locator("details", { hasText: "Record details" }).first();
  await expect(details).not.toHaveAttribute("open");
  expect(await box.locator("[data-object]").innerText()).not.toMatch(/\b(?:F|OQ)\d+\b|claude\.|codex\./);
  await details.locator("summary").first().click();
  await expect(details).toContainText("On record as");
});

test("a file that does not match the format is explained", async ({ page }) => {
  // So that the part opened below has its full height at once.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // The open bundle stays as it is behind the message: its place, its open parts, and the control that was used.
  await page.locator("#findings details summary").first().click();
  await page.locator("#uncertainty-title").scrollIntoViewIfNeeded();
  const place = await page.evaluate(() => window.scrollY);
  const opener = page.getByRole("button", { name: "Open bundle" });
  await opener.focus();
  await page.locator("input[type=file]").first().setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"schema_version":"1.0","bundle":{}}') });
  const message = page.getByRole("alertdialog", { name: "The bundle could not be opened" });
  await expect(message.getByRole("heading", { name: "The bundle could not be opened" })).toBeFocused();
  await expect(message.getByText("must have required property 'arms'")).toBeVisible();
  await message.getByRole("button", { name: "Back to the open bundle" }).click();
  await expect(message).toBeHidden();
  await expect(opener).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(place);
  await expect(page.locator("#findings details").first()).toHaveAttribute("open");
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
  await expect(page.getByText("Private, on this device", { exact: true })).toBeVisible();
  await expect(page).not.toHaveTitle(/Crossroads/);
  await page.getByRole("button", { name: "Dark theme" }).click();
  // Reading, searching and looking at evidence leave nothing behind either.
  await page.locator(".cite-number").first().click();
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("Bramwell");
  await page.keyboard.press("Escape");
  const stored = await page.evaluate(async () => ({ local: { ...localStorage }, session: { ...sessionStorage }, databases: (await indexedDB.databases()).length, caches: (await caches.keys()).length, hash: location.hash }));
  expect(stored).toEqual({ local: { "tribunal-dashboard:theme": "dark" }, session: {}, databases: 0, caches: 0, hash: "" });
  expect(await context.cookies()).toEqual([]);
  await page.reload();
  await expect(page.getByText("Invented example", { exact: true })).toBeVisible();
});

test("recorded words are drawn letter by letter", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const [shown, plain] = await page.evaluate(() =>
    ["", "none"].map((ligatures) => {
      const span = document.body.appendChild(Object.assign(document.createElement("span"), { textContent: "(c) -- != =>" }));
      span.style.fontVariantLigatures = ligatures;
      const { width } = span.getBoundingClientRect();
      span.remove();
      return width;
    }),
  );
  expect(shown).toBe(plain);
  // Bundled fonts are used, Vietnamese included.
  expect(await page.evaluate(async () => (await document.fonts.load('600 40px "Geist Variable"', "ắệộữ")).length)).toBeGreaterThan(0);
});
