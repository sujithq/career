import type { CareerModel } from "../domain/career-model";
import { CATEGORY_INFO } from "../domain/types";
import { financialDetailText } from "./financial-redaction";
import type { CareerExporter, ExportArtifact, ExportOptions } from "./types";

function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (typeof value === "string" && /^\s*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function sourceDate(iso: string): string {
  return iso.split("-").reverse().join("/");
}

export class CsvCareerExporter implements CareerExporter {
  export(model: CareerModel, options: ExportOptions = {}): ExportArtifact {
    const includeSensitiveFinancialValues =
      options.includeSensitiveFinancialValues === true;
    const header = [
      "Row type",
      "Year",
      "Status",
      "Category",
      "Employer (source wording)",
      "Description (source wording)",
      "From / Between",
      "To / And",
      "Source-reported days",
      "Work time (source wording)",
      "Date precision",
      "Period label (source wording)",
      "PDF page",
      "Source row ID",
      "Annual inactivity / other",
      "Financial fields",
      "Notes"
    ];
    const rows: unknown[][] = [];

    for (const summary of model.years) {
      rows.push([
        "Annual summary",
        summary.year,
        summary.status,
        "Year summary",
        "",
        "Annual status",
        "",
        "",
        "",
        "",
        "Year only",
        "",
        summary.page,
        `summary-${summary.year}`,
        summary.flags.join(" | "),
        "",
        ""
      ]);
      for (const record of model.records.filter(
        (candidate) => candidate.year === summary.year
      )) {
        rows.push([
          "Detail",
          record.year,
          summary.status,
          CATEGORY_INFO[record.category].label,
          record.employer,
          record.description,
          sourceDate(record.from),
          sourceDate(record.to),
          record.reportedDays,
          record.workTime,
          record.precision === "counted"
            ? "BETWEEN / AND: reporting window"
            : "FROM / TO: interval",
          record.periodLabel,
          record.page,
          record.id,
          "",
          financialDetailText(record.financialDetails, includeSensitiveFinancialValues),
          record.notes.join(" | ")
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
