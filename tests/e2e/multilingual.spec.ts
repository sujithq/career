import { expect, test } from "@playwright/test";
import type { PdfLanguage, UiLocale } from "../../src/domain/types";
import { MESSAGES, type TranslationKey } from "../../src/i18n/messages";
import { multilingualFixtures } from "../fixtures/multilingual-pages";
import { syntheticPdf } from "./helpers/synthetic-pdf";

const expected = {
  "en-GB": {
    heading: "Calendar years",
    status: "Employee",
    employment: "Employment",
    financial: "Financial info",
    salary: "Salary",
    reveal: "Reveal values",
    reset: "Reset to fictional demo",
    imported: "Imported "
  },
  "nl-BE": {
    heading: "Kalenderjaren",
    status: "Werknemer",
    employment: "Tewerkstelling",
    financial: "Financiële informatie",
    salary: "Loon",
    reveal: "Waarden tonen",
    reset: "Naar fictieve demo terugzetten",
    imported: " geïmporteerd:"
  },
  "fr-BE": {
    heading: "Années civiles",
    status: "Salarié",
    employment: "Emploi",
    financial: "Informations financières",
    salary: "Salaire",
    reveal: "Afficher les valeurs",
    reset: "Rétablir l’exemple fictif",
    imported: " importé :"
  },
  "de-BE": {
    heading: "Kalenderjahre",
    status: "Arbeitnehmer",
    employment: "Beschäftigung",
    financial: "Finanzinformationen",
    salary: "Lohn",
    reveal: "Werte anzeigen",
    reset: "Auf fiktive Demo zurücksetzen",
    imported: " importiert:"
  }
} as const;

test("all interface locales localize the shell without mixed UI text", async ({
  page
}) => {
  await page.goto("/");
  for (const locale of Object.keys(expected) as UiLocale[]) {
    await page.locator("#app-language").selectOption(locale);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator(".stat-card h2").first()).toHaveText(
      expected[locale].heading
    );
    await expect(page.locator("#load-demo")).toContainText(expected[locale].reset);
    if (locale !== "en-GB") {
      const chrome = await page.locator("body").innerText();
      expect(chrome).not.toContain("Calendar years");
      expect(chrome).not.toContain("Private & local");
      expect(chrome).not.toContain("Reset to fictional demo");
    }
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      locale === "en-GB" ? "./site.webmanifest" : `./site.${locale}.webmanifest`
    );
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      "content",
      MESSAGES[locale]["meta.title"]
    );
    await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute(
      "content",
      MESSAGES[locale]["meta.description"]
    );
    await expect(page.locator("#source-page-count")).toContainText("5");
    await expect(page.locator("#calendar-years-note")).toContainText(/\d/);
    await expect(page.locator("#activity-reported-note")).toContainText(/\d/);
    await expect(page.locator("#leave-calendar-note")).toContainText(/\d/);
    const mismatches = await page.locator("[data-i18n]").evaluateAll(
      (nodes, expectedMessages) =>
        nodes
          .map((node) => {
            const key = (node as HTMLElement).dataset.i18n;
            return {
              key,
              actual: node.textContent?.trim(),
              expected: key
                ? ((expectedMessages as Record<string, string>)[key] ?? null)
                : null
            };
          })
          .filter(
            (item) => item.expected !== null && item.actual !== item.expected.trim()
          ),
      MESSAGES[locale]
    );
    expect(mismatches).toEqual([]);
  }
});

const matrix: Array<{
  ui: UiLocale;
  source: PdfLanguage;
  variant: "standard" | "financial";
}> = [
  { ui: "nl-BE", source: "en", variant: "standard" },
  { ui: "fr-BE", source: "en", variant: "financial" },
  { ui: "de-BE", source: "nl", variant: "standard" },
  { ui: "fr-BE", source: "nl", variant: "financial" },
  { ui: "nl-BE", source: "fr", variant: "standard" },
  { ui: "de-BE", source: "fr", variant: "financial" },
  { ui: "en-GB", source: "de", variant: "standard" },
  { ui: "en-GB", source: "de", variant: "financial" }
];

for (const scenario of matrix) {
  test(`renders ${scenario.source} ${scenario.variant} source in ${scenario.ui}`, async ({
    browserName,
    page
  }) => {
    test.skip(browserName !== "chromium", "Full source/UI language matrix");
    await page.goto("/");
    await page.locator("#app-language").selectOption(scenario.ui);
    const fixture = multilingualFixtures[scenario.source][scenario.variant];
    await page.locator("#pdf-upload").setInputFiles({
      name: fixture.filename,
      mimeType: "application/pdf",
      buffer: syntheticPdf(fixture.pages)
    });
    await expect(page.locator("#import-status")).toContainText(
      expected[scenario.ui].imported
    );
    await expect(page.locator(".card-category").first()).toContainText(
      expected[scenario.ui].employment
    );
    await expect(page.locator(".year-status").first()).toContainText(
      expected[scenario.ui].status
    );
    await expect(page.locator("#source-language-label")).toContainText(
      MESSAGES[scenario.ui][`language.${scenario.source}` as TranslationKey]
    );

    if (scenario.variant === "financial") {
      const financialCards = page.locator('.record-card[data-category="financial"]');
      await expect(financialCards.first()).toContainText(
        expected[scenario.ui].financial
      );
      await expect(financialCards).toHaveCount(4);
      await expect(page.locator(".financial-labels").first()).toContainText(
        expected[scenario.ui].salary
      );
      await financialCards.first().click();
      await expect(page.locator("[data-toggle-financial]")).toContainText(
        expected[scenario.ui].reveal
      );
      await expect(page.locator(".redacted-value").first()).toBeVisible();
    }
  });
}

test("changing UI locale keeps the model, selection, privacy, and source identity", async ({
  browserName,
  page
}) => {
  test.skip(browserName !== "chromium", "Cross-locale interaction matrix");
  await page.goto("/");
  await page.locator("#app-language").selectOption("nl-BE");
  const fixture = multilingualFixtures.fr.financial;
  await page.locator("#pdf-upload").setInputFiles({
    name: fixture.filename,
    mimeType: "application/pdf",
    buffer: syntheticPdf(fixture.pages)
  });
  await expect(page.locator("#import-status")).toContainText(
    expected["nl-BE"].imported
  );
  const financial = page.locator('.record-card[data-category="financial"]').first();
  await financial.click();
  const originalOwner = await page.locator("#owner-name").innerText();
  await page.locator("[data-toggle-financial]").click();
  await expect(page.locator(".sensitive-value").first()).toContainText("€ 32.000,00");

  await page.locator("#app-language").selectOption("de-BE");
  await expect(page.locator("#owner-name")).toHaveText(originalOwner);
  await expect(page.locator(".inspector-category")).toContainText(
    "Finanzinformationen"
  );
  await expect(page.locator(".financial-details dt").first()).toContainText("Lohn");
  await expect(page.locator(".sensitive-value").first()).toContainText("32.000,00");
  await expect(page.locator("#record-inspector")).toContainText("Arbeitnehmer");

  await page.locator("#load-demo").click();
  await expect(page.locator("#owner-name")).toHaveText("Alex Example");
  await expect(page.locator("html")).toHaveAttribute("lang", "de-BE");
  await expect(page.locator(".sensitive-value")).toHaveCount(0);
});
