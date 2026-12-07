import type { CareerDataset, CareerFormat } from "../domain/types";
import type { PdfLanguage } from "../domain/types";

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  height: number;
}

export interface ExtractedPdfPage {
  number: number;
  items: PdfTextItem[];
}

export interface ExtractedPdfDocument {
  filename: string;
  pages: ExtractedPdfPage[];
}

export interface PdfReadProgress {
  message: string;
  code?: "reading" | "page" | "validating";
  current: number;
  total: number;
}

export type PdfProgressHandler = (progress: PdfReadProgress) => void;

export interface PdfReader {
  read(file: File, onProgress?: PdfProgressHandler): Promise<ExtractedPdfDocument>;
}

export interface PdfFormatDetector {
  detect(pages: ExtractedPdfPage[], language?: PdfLanguage): CareerFormat;
}

export interface PdfLanguageDetector {
  detect(pages: ExtractedPdfPage[]): PdfLanguage;
}

export interface PdfCareerParser {
  readonly format: CareerFormat;
  readonly language: PdfLanguage;
  parse(pages: ExtractedPdfPage[], filename: string): CareerDataset;
}
