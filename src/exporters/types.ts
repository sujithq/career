import type { CareerModel } from "../domain/career-model";

export interface ExportOptions {
  includeSensitiveFinancialValues?: boolean;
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
