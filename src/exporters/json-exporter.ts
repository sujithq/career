import type { CareerModel } from "../domain/career-model";
import {
  categoryLabel,
  DEFAULT_UI_LOCALE,
  descriptionsLabel,
  formatDate,
  periodLabel,
  statusLabel,
  workTimeLabel
} from "../i18n/i18n";
import { exportFinancialDetails } from "./financial-redaction";
import type { CareerExporter, ExportArtifact, ExportOptions } from "./types";

export class JsonCareerExporter implements CareerExporter {
  export(model: CareerModel, options: ExportOptions = {}): ExportArtifact {
    const includeSensitiveFinancialValues =
      options.includeSensitiveFinancialValues === true;
    const locale = options.locale ?? DEFAULT_UI_LOCALE;
    return {
      filename: includeSensitiveFinancialValues
        ? "career-atlas-sensitive.json"
        : "career-atlas.json",
      mediaType: "application/json;charset=utf-8",
      sensitive: includeSensitiveFinancialValues,
      content: JSON.stringify(
        {
          locale,
          source: {
            ...model.source,
            notes: model.getSourceNotes(locale)
          },
          years: model.years.map((year) => ({
            ...year,
            status: statusLabel(year.statusKey ?? "unknown", locale),
            sourceStatus: year.status,
            flags: (year.flagKeys ?? []).map((keys) => descriptionsLabel(keys, locale)),
            sourceFlags: year.flags
          })),
          records: model.records.map((record) => ({
            ...record,
            category: categoryLabel(record.category, locale),
            categoryKey: record.category,
            description: descriptionsLabel(record.descriptionKeys, locale),
            sourceDescription: record.description,
            workTime: workTimeLabel(record.workTimeKey, record.workTimeRatio, locale),
            sourceWorkTime: record.workTime,
            periodLabel:
              record.periodLabelKey === "fullPeriod"
                ? periodLabel("fullPeriod", locale)
                : record.periodLabel,
            fromDisplay: formatDate(record.from, locale),
            toDisplay: formatDate(record.to, locale),
            financialDetails: exportFinancialDetails(
              record.financialDetails,
              includeSensitiveFinancialValues,
              locale,
              model.source.language
            )
          }))
        },
        null,
        2
      )
    };
  }
}
