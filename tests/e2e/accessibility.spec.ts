import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import financialFixture from "../fixtures/financial-layout.pages.json" with { type: "json" };
import { syntheticPdf } from "./helpers/synthetic-pdf";

async function expectNoAxeViolations(page: Page): Promise<void> {
  const result = await new AxeBuilder({ page }).analyze();
  expect(
    result.violations.map((violation) => ({
      id: violation.id,
      count: violation.nodes.length
    }))
  ).toEqual([]);
}

for (const locale of ["en-GB", "nl-BE", "fr-BE", "de-BE"]) {
  test(`${locale} demo and source guide are accessible`, async ({
    browserName,
    page
  }) => {
    test.skip(
      browserName === "firefox",
      "axe-core crashes the Firefox page in Playwright"
    );
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-timeline-ready", "true");
    await page.locator("#app-language").selectOption(locale);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expectNoAxeViolations(page);
    await page.locator("#open-guide").click();
    await expect(page.locator("#source-dialog")).toBeVisible();
    await expectNoAxeViolations(page);
    await page.keyboard.press("Escape");
  });
}

test("imported and sensitive financial states are accessible", async ({
  browserName,
  page
}) => {
  test.skip(
    browserName === "firefox",
    "axe-core crashes the Firefox page in Playwright"
  );
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-timeline-ready", "true");
  await page.locator("#app-language").selectOption("de-BE");
  await page.locator("#pdf-upload").setInputFiles({
    name: financialFixture.filename,
    mimeType: "application/pdf",
    buffer: syntheticPdf(financialFixture.pages)
  });
  await expect(page.locator("#import-status")).toContainText("importiert");
  await expectNoAxeViolations(page);

  const financialCard = page.locator('.record-card[data-category="financial"]').first();
  await financialCard.click();
  await expect(page.locator("#record-inspector .redacted-value")).not.toHaveCount(0);
  await page.locator("[data-toggle-financial]").click();
  await expect(page.locator("#record-inspector .sensitive-value")).not.toHaveCount(0);
  await expectNoAxeViolations(page);
});

test("mobile targets, keyboard operation, and 200 percent reflow remain usable", async ({
  browserName,
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-timeline-ready", "true");
  await page.locator("#app-language").selectOption("nl-BE");
  const touchWidths = await page
    .locator(".overview-year")
    .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
  expect(touchWidths.every((width) => width >= 24)).toBe(true);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.getByLabel("Loopbaan-PDF importeren")).toBeAttached();
  await page.setViewportSize({ width: 720, height: 900 });

  await page.locator("#open-guide").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#source-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#source-dialog")).toBeHidden();

  await page.locator("#timeline-viewport").focus();
  await page.keyboard.press("End");
  await expect(page.locator("#jump-year")).toHaveValue("2025");

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);

  if (browserName !== "firefox") {
    await expectNoAxeViolations(page);
  }
});
