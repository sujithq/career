import type { CareerModel } from "../domain/career-model";
import {
  categoryLabel,
  DEFAULT_UI_LOCALE,
  descriptionsLabel,
  formatDate,
  periodLabel,
  statusLabel,
  t,
  workTimeLabel
} from "../i18n/i18n";
import { financialDetailText } from "./financial-redaction";
import type { CareerExporter, ExportArtifact, ExportOptions } from "./types";

function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (typeof value === "string" && /^\s*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export class CsvCareerExporter implements CareerExporter {
  export(model: CareerModel, options: ExportOptions = {}): ExportArtifact {
    const includeSensitiveFinancialValues =
      options.includeSensitiveFinancialValues === true;
    const locale = options.locale ?? DEFAULT_UI_LOCALE;
    const header = [
      t(locale, "export.rowType"),
      t(locale, "export.year"),
      t(locale, "export.status"),
      t(locale, "export.category"),
      t(locale, "export.employer"),
      t(locale, "export.description"),
      t(locale, "export.from"),
      t(locale, "export.to"),
      t(locale, "export.reportedDays"),
      t(locale, "export.workTime"),
      t(locale, "export.precision"),
      t(locale, "export.periodLabel"),
      t(locale, "export.page"),
      t(locale, "export.rowId"),
      t(locale, "export.flags"),
      t(locale, "export.financial"),
      t(locale, "export.notes")
    ];
    const rows: unknown[][] = [];

    for (const summary of model.years) {
      rows.push([
        t(locale, "export.annualSummary"),
        summary.year,
        statusLabel(summary.statusKey ?? "unknown", locale),
        t(locale, "export.yearSummary"),
        "",
        t(locale, "export.annualStatus"),
        "",
        "",
        "",
        "",
        t(locale, "export.yearOnly"),
        "",
        summary.page,
        `summary-${summary.year}`,
        (summary.flagKeys ?? [])
          .map((keys) => descriptionsLabel(keys, locale))
          .join(" | "),
        "",
        ""
      ]);
      for (const record of model.records.filter(
        (candidate) => candidate.year === summary.year
      )) {
        rows.push([
          t(locale, "export.detail"),
          record.year,
          statusLabel(summary.statusKey ?? "unknown", locale),
          categoryLabel(record.category, locale),
          record.employer,
          descriptionsLabel(record.descriptionKeys, locale),
          formatDate(record.from, locale),
          formatDate(record.to, locale),
          record.reportedDays,
          workTimeLabel(record.workTimeKey, record.workTimeRatio, locale),
          record.precision === "counted"
            ? t(locale, "export.countedPrecision")
            : t(locale, "export.intervalPrecision"),
          periodLabel(record.periodLabelKey, locale),
          record.page,
          record.id,
          "",
          financialDetailText(
            record.financialDetails,
            includeSensitiveFinancialValues,
            locale,
            model.source.language
          ),
          record.notes
            .map((note) =>
              t(
                locale,
                note.includes("Financial values")
                  ? "note.financialValues"
                  : "note.noFinancialValues"
              )
            )
            .join(" | ")
        ]);
      }
    }

    const content = [header, ...rows]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    return {
      filename: includeSensitiveFinancialValues
        ? "career-atlas-sensitive.csv"
        : "career-atlas.csv",
      mediaType: "text/csv;charset=utf-8",
      content: `\ufeff${content}`,
      sensitive: includeSensitiveFinancialValues
    };
  }
}
