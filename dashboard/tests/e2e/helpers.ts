import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { full } from "../fixtures/bundles";

/** Fails a test on any console message of weight, any page error and any request that leaves the page's own origin. */
export const test = base.extend<{ watched: void }>({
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
export { expect };

/** Nothing sticks out at the side. */
export const fits = async (page: Page, what: string) => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, `${what} is wider than the screen`).toBeLessThanOrEqual(0);
};

/** The same after the window was resized under an open page: the bar changes its form one render later. */
export const settles = (page: Page, what: string) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${what} is wider than the screen`).toBeLessThanOrEqual(0);

/** The evidence panel beside the page, and the same as a sheet on narrow screens. */
export const panel = (page: Page) => page.getByRole("complementary", { name: "Evidence" });
export const sheet = (page: Page) => page.getByRole("dialog", { name: "Evidence" });

/** Which object the panel shows: `D:F1`, `H1`, `context:7`. */
export const shows = (where: Locator, id: string) => expect(where.locator(`[data-object="${id}"]`)).toBeVisible();

export const openFile = async (page: Page, bundle = full()) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.locator("input[type=file]").first().setInputFiles({ name: "full.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(bundle)) });
  // The bar has the name that the account gives the case, or else the title of the file.
  await expect(page.getByRole("banner").getByText(bundle.digests?.[0]?.title ?? bundle.bundle.title)).toBeVisible();
};
