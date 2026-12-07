import type { CareerModel } from "../domain/career-model";
import type { UiLocale } from "../domain/types";

export interface ExportOptions {
  includeSensitiveFinancialValues?: boolean;
  locale?: UiLocale;
}

export interface ExportArtifact {
  filename: string;
  mediaType: string;
  content: string;
  sensitive: boolean;
}

export interface CareerExporter {
  export(model: CareerModel, options?: ExportOptions): ExportArtifact;
}
