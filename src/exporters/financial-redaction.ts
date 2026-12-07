import type { FinancialDetail, PdfLanguage, UiLocale } from "../domain/types";
import { DEFAULT_UI_LOCALE, financialFieldLabel, formatAmount, t } from "../i18n/i18n";

export const REDACTED_FINANCIAL_VALUE = "[REDACTED]";

export function exportFinancialDetails(
  details: FinancialDetail[],
  includeSensitiveFinancialValues: boolean,
  locale: UiLocale = DEFAULT_UI_LOCALE,
  sourceLanguage: PdfLanguage = "en"
): FinancialDetail[] {
  return details.map((detail) => ({
    key: detail.key,
    label: detail.label,
    amount: includeSensitiveFinancialValues
      ? formatAmount(detail.amount, sourceLanguage, locale)
      : t(locale, "record.financial.redacted")
  }));
}

export function financialDetailText(
  details: FinancialDetail[],
  includeSensitiveFinancialValues: boolean,
  locale: UiLocale = DEFAULT_UI_LOCALE,
  sourceLanguage: PdfLanguage = "en"
): string {
  return exportFinancialDetails(
    details,
    includeSensitiveFinancialValues,
    locale,
    sourceLanguage
  )
    .map(
      (detail) =>
        `${detail.key ? financialFieldLabel(detail.key, locale) : detail.label}: ${
          detail.amount
        }`
    )
    .join(" | ");
}
