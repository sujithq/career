import { describe, expect, it } from "vitest";
import type { UiLocale } from "../../src/domain/types";
import {
  categoryLabel,
  descriptionLabel,
  descriptionsLabel,
  financialFieldLabel,
  formatAmount,
  formatDate,
  statusLabel,
  t,
  UI_LOCALES
} from "../../src/i18n/i18n";
import { MESSAGES } from "../../src/i18n/messages";

describe("translation catalogs", () => {
  it("provides a complete non-empty catalog for every interface locale", () => {
    const englishKeys = Object.keys(MESSAGES["en-GB"]);
    for (const locale of UI_LOCALES) {
      expect(Object.keys(MESSAGES[locale])).toHaveLength(englishKeys.length);
      expect(
        Object.entries(MESSAGES[locale]).filter(([, value]) => !value.trim())
      ).toEqual([]);
    }
  });

  it("localizes canonical career terms without source-language dependence", () => {
    const expected = {
      "en-GB": ["Parental leave", "Part-time", "Salary", "Employee"],
      "fr-BE": ["Congé parental", "Temps partiel", "Salaire", "Salarié"],
      "nl-BE": ["Ouderschapsverlof", "Deeltijds", "Loon", "Werknemer"],
      "de-BE": ["Elternurlaub", "Teilzeit", "Lohn", "Arbeitnehmer"]
    } as const;

    for (const locale of UI_LOCALES) {
      const terms = [
        descriptionLabel("parentalLeave", locale),
        t(locale, "workTime.partTime"),
        financialFieldLabel("salary", locale),
        statusLabel("employee", locale)
      ];
      expect(terms).toEqual(expected[locale]);
    }
  });

  it("keeps explicit unknown-source fallbacks localized", () => {
    for (const locale of UI_LOCALES) {
      expect(descriptionsLabel(["parentalLeave", "unknown"], locale)).toContain(
        descriptionsLabel(["unknown"], locale)
      );
      expect(categoryLabel("financial", locale)).toBeTruthy();
    }
  });

  it.each(["en-GB", "fr-BE", "nl-BE", "de-BE"] satisfies UiLocale[])(
    "formats dates and sensitive amounts for %s",
    (locale) => {
      expect(formatDate("2024-02-29", locale)).toBeTruthy();
      const displayed = formatAmount("EUR 32000.00", "en", locale);
      expect(displayed).toContain("32");
      expect(displayed).toMatch(/€|EUR/);
    }
  );
});
