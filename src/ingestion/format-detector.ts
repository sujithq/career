import type { CareerFormat } from "../domain/types";
import type { ExtractedPdfPage, PdfFormatDetector } from "./types";

const FINANCIAL_HEADER = /^(?:SALARY|PREMIUM|EARLY(?: HOLIDAY PAY)?)$/i;
const FROM_HEADER = /^(?:FROM|BETWEEN)$/i;
const TO_HEADER = /^(?:TO|AND)$/i;
const BODY_HEADER = /^(?:EMPLOYER|DESCRIPTION)$/i;

export class HeaderPdfFormatDetector implements PdfFormatDetector {
  detect(pages: ExtractedPdfPage[]): CareerFormat {
    for (const page of pages) {
      for (const candidate of page.items.filter((item) =>
        FINANCIAL_HEADER.test(item.str.replace(/\s+/g, " ").trim())
      )) {
        const center = candidate.y + candidate.height / 2;
        const line = page.items.filter((item) => {
          const itemCenter = item.y + item.height / 2;
          const tolerance = Math.max(1, Math.min(item.height, candidate.height) * 0.35);
          return Math.abs(itemCenter - center) <= tolerance;
        });
        if (
          line.some((item) => FROM_HEADER.test(item.str.trim())) &&
          line.some((item) => TO_HEADER.test(item.str.trim())) &&
          line.some((item) => BODY_HEADER.test(item.str.trim()))
        ) {
          return "salary-premium";
        }
      }
    }
    return "standard";
  }
}
