import type { CareerModel } from "../domain/career-model";
import { exportFinancialDetails } from "./financial-redaction";
import type { CareerExporter, ExportArtifact, ExportOptions } from "./types";

export class JsonCareerExporter implements CareerExporter {
  export(model: CareerModel, options: ExportOptions = {}): ExportArtifact {
    const includeSensitiveFinancialValues =
      options.includeSensitiveFinancialValues === true;
    return {
      filename: includeSensitiveFinancialValues
        ? "career-atlas-sensitive.json"
        : "career-atlas.json",
      mediaType: "application/json;charset=utf-8",
      sensitive: includeSensitiveFinancialValues,
      content: JSON.stringify(
        {
          source: model.source,
          years: model.years,
          records: model.records.map((record) => ({
            ...record,
            financialDetails: exportFinancialDetails(
              record.financialDetails,
              includeSensitiveFinancialValues
            )
          }))
        },
        null,
        2
      )
    };
  }
}
