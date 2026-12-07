import { expect, test } from "@playwright/test";
import financialFixture from "../fixtures/financial-layout.pages.json" with { type: "json" };
import standardFixture from "../fixtures/standard-layout.pages.json" with { type: "json" };
import { syntheticPdf } from "./helpers/synthetic-pdf";

test("CSP permits local manifest and worker resources without console issues", async ({
  page
}) => {
  const securityConsole: string[] = [];
  page.on("console", (message) => {
    if (/content security policy|securityerror/i.test(message.text())) {
      securityConsole.push(message.text());
    }
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-timeline-ready", "true");
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    .toBe(true);
  expect(securityConsole).toEqual([]);
});

test("embedded deployment renders no application content", async ({ page }) => {
  await page.setContent(
    `<iframe title="Career Atlas frame" src="http://127.0.0.1:4173/"></iframe>`
  );
  const frame = page.frames()[1];
  if (!frame) throw new Error("Frame was not created");
  await frame.waitForLoadState("domcontentloaded");
  await expect(frame.locator("#main-content")).toHaveCount(0);
});

test("malformed and over-page PDFs leave the current model unchanged", async ({
  page
}) => {
  await page.goto("/");
  await page.locator("#pdf-upload").setInputFiles({
    name: financialFixture.filename,
    mimeType: "application/pdf",
    buffer: syntheticPdf(financialFixture.pages)
  });
  await expect(page.locator("#import-status")).toContainText(
    "Imported financial-layout.synthetic.pdf"
  );
  await page
    .locator('.record-card[data-category="financial"]:has(.financial-labels)')
    .first()
    .click();
  await page.locator("[data-toggle-financial]").click();
  await expect(page.locator("#record-inspector .sensitive-value")).not.toHaveCount(0);
  const initialRange = await page.locator("#range-first").innerText();
  await page.locator("#pdf-upload").setInputFiles({
    name: "malformed.synthetic",
    mimeType: "application/pdf",
    buffer: Buffer.from("not a pdf")
  });
  await expect(page.locator("#import-error")).toBeVisible();
  await expect(page.locator("#range-first")).toHaveText(initialRange);
  await expect(page.locator("#record-inspector .sensitive-value")).toHaveCount(0);

  const pages = Array.from({ length: 101 }, (_, index) => ({
    number: index + 1,
    items: index === 0 ? standardFixture.pages[0]!.items : []
  }));
  await page.locator("#pdf-upload").setInputFiles({
    name: "too-many-pages.synthetic.pdf",
    mimeType: "application/pdf",
    buffer: syntheticPdf(pages)
  });
  await expect(page.locator("#import-error")).toContainText(/too many pages/i);
  await expect(page.locator("#range-first")).toHaveText(initialRange);
  await expect(page.locator("#record-inspector .sensitive-value")).toHaveCount(0);
});

test("installed static caches support offline reload and PDF import", async ({
  browserName,
  context,
  page
}) => {
  test.skip(browserName !== "chromium", "Offline service worker lifecycle check");
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), {
          once: true
        });
      });
    }
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-timeline-ready", "true");
  await page.locator("#pdf-upload").setInputFiles({
    name: standardFixture.filename,
    mimeType: "application/pdf",
    buffer: syntheticPdf(standardFixture.pages)
  });
  await expect(page.locator("#import-status")).toContainText(
    "Imported standard-layout.synthetic.pdf"
  );
  await page.locator("#app-language").selectOption("nl-BE");
  await expect(page.locator("html")).toHaveAttribute("lang", "nl-BE");
  await page.locator("#export-menu > summary").click();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#export-json").click();
  await expect
    .poll(async () => (await downloadPromise).suggestedFilename())
    .toBe("career-atlas.json");

  const cacheReport = await page.evaluate(async () => {
    const cacheNames = await caches.keys();
    const entries = (
      await Promise.all(
        cacheNames.map(async (cacheName) => {
          const cache = await caches.open(cacheName);
          return (await cache.keys()).map((request) => request.url);
        })
      )
    ).flat();
    return { cacheNames, entries };
  });
  expect(cacheReport.cacheNames.length).toBeGreaterThan(0);
  expect(
    cacheReport.entries.every(
      (url) =>
        new URL(url).origin === new URL(page.url()).origin &&
        !url.endsWith(".pdf") &&
        !url.includes("standard-layout.synthetic")
    )
  ).toBe(true);
  expect(cacheReport.entries.some((url) => /\/assets\/pdf-.*\.js$/.test(url))).toBe(
    true
  );
});
