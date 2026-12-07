import type { CareerFormat, PdfLanguage } from "../domain/types";
import { HeaderPdfLanguageDetector } from "./language-detector";
import { PDF_LANGUAGE_PROFILES, normalizeTerm } from "./language-profiles";
import type { ExtractedPdfPage, PdfFormatDetector } from "./types";

export class HeaderPdfFormatDetector implements PdfFormatDetector {
  detect(pages: ExtractedPdfPage[], language?: PdfLanguage): CareerFormat {
    const sourceLanguage = language ?? new HeaderPdfLanguageDetector().detect(pages);
    const profile = PDF_LANGUAGE_PROFILES[sourceLanguage];
    const financialAliases = profile.financialHeaders.flatMap(
      (header) => header.aliases
    );
    const fromHeaders = [profile.from, profile.between].map(normalizeTerm);
    const toHeaders = [profile.to, profile.and].map(normalizeTerm);
    const bodyHeaders = [profile.employer, profile.description].map(normalizeTerm);

    for (const page of pages) {
      for (const candidate of page.items.filter((item) =>
        financialAliases.some((alias) =>
          normalizeTerm(item.str).startsWith(normalizeTerm(alias))
        )
      )) {
        const center = candidate.y + candidate.height / 2;
        const line = page.items.filter((item) => {
          const itemCenter = item.y + item.height / 2;
          const tolerance = Math.max(1, Math.min(item.height, candidate.height) * 0.35);
          return Math.abs(itemCenter - center) <= tolerance;
        });
        if (
          line.some((item) => fromHeaders.includes(normalizeTerm(item.str))) &&
          line.some((item) => toHeaders.includes(normalizeTerm(item.str))) &&
          line.some((item) => bodyHeaders.includes(normalizeTerm(item.str)))
        ) {
          return "salary-premium";
        }
      }
    }
    return "standard";
  }
}
