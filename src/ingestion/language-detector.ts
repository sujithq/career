import type { PdfLanguage } from "../domain/types";
import { normalizeTerm, PDF_LANGUAGE_PROFILES } from "./language-profiles";
import type { ExtractedPdfPage, PdfLanguageDetector, PdfTextItem } from "./types";

function hasTerm(items: PdfTextItem[], terms: string[]): boolean {
  const normalized = items.map((item) => normalizeTerm(item.str));
  return terms.every((term) =>
    normalized.some((value) => value === normalizeTerm(term))
  );
}

function lineGroups(page: ExtractedPdfPage): PdfTextItem[][] {
  const lines: Array<{ center: number; height: number; items: PdfTextItem[] }> = [];
  for (const item of page.items.filter((candidate) => candidate.str.trim())) {
    const center = item.y + item.height / 2;
    let line = lines.find(
      (candidate) =>
        Math.abs(candidate.center - center) <=
        Math.max(1, Math.min(candidate.height, item.height) * 0.35)
    );
    if (!line) {
      line = { center, height: item.height, items: [] };
      lines.push(line);
    }
    line.items.push(item);
  }
  return lines.map((line) => line.items.sort((left, right) => left.x - right.x));
}

export class HeaderPdfLanguageDetector implements PdfLanguageDetector {
  detect(pages: ExtractedPdfPage[]): PdfLanguage {
    const lines = pages.flatMap(lineGroups);
    const scores = Object.values(PDF_LANGUAGE_PROFILES).map((profile) => {
      let score = 0;
      const tableTerms = [
        profile.from,
        profile.to,
        profile.between,
        profile.and,
        profile.number,
        profile.employer,
        profile.description,
        profile.workTime
      ].map(normalizeTerm);
      for (const line of lines) {
        if (
          hasTerm(line, [profile.from, profile.to, profile.employer]) ||
          hasTerm(line, [profile.from, profile.to, profile.description])
        ) {
          score += 10;
        }
        if (hasTerm(line, [profile.between, profile.and, profile.number])) {
          score += 10;
        }
        score += line.filter((item) =>
          tableTerms.includes(normalizeTerm(item.str))
        ).length;
        const text = normalizeTerm(line.map((item) => item.str).join(" "));
        if (
          [
            profile.employeeSection,
            profile.activitySection,
            profile.inactivitySection,
            profile.financialSection
          ].some((section) => text === normalizeTerm(section))
        ) {
          score += 8;
        }
      }
      return { language: profile.language, score };
    });

    scores.sort((left, right) => right.score - left.score);
    const winner = scores[0];
    if (!winner || winner.score < 10) {
      throw new Error(
        "No supported Dutch, French, German, or English mycareer.be layout was detected"
      );
    }
    return winner.language;
  }
}
