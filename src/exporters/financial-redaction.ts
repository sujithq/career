import type { FinancialDetail } from "../domain/types";

export const REDACTED_FINANCIAL_VALUE = "[REDACTED]";

export function exportFinancialDetails(
  details: FinancialDetail[],
  includeSensitiveFinancialValues: boolean
): FinancialDetail[] {
  return details.map((detail) => ({
    label: detail.label,
    amount: includeSensitiveFinancialValues ? detail.amount : REDACTED_FINANCIAL_VALUE
  }));
}

export function financialDetailText(
  details: FinancialDetail[],
  includeSensitiveFinancialValues: boolean
): string {
  return exportFinancialDetails(details, includeSensitiveFinancialValues)
    .map((detail) => `${detail.label}: ${detail.amount}`)
    .join(" | ");
}
