import { describe, expect, it } from "vitest";
import type { PdfLanguage } from "../../src/domain/types";
import { HeaderPdfFormatDetector } from "../../src/ingestion/format-detector";
import { HeaderPdfLanguageDetector } from "../../src/ingestion/language-detector";
import { normalizeCareerDataset } from "../../src/ingestion/normalizer";
import { createPdfParser } from "../../src/ingestion/parsers/position-parser";
import { CareerModel } from "../../src/domain/career-model";
import { multilingualFixtures } from "../fixtures/multilingual-pages";

const languages: PdfLanguage[] = ["en", "fr", "nl", "de"];

function parse(language: PdfLanguage, variant: "standard" | "financial") {
  const fixture = multilingualFixtures[language][variant];
  const detectedLanguage = new HeaderPdfLanguageDetector().detect(fixture.pages);
  const format = new HeaderPdfFormatDetector().detect(fixture.pages, detectedLanguage);
  const parser = createPdfParser(detectedLanguage, format);
  return new CareerModel(
    normalizeCareerDataset(parser.parse(fixture.pages, fixture.filename))
  );
}

describe.each(languages)("%s multilingual PDF profile", (language) => {
  it("detects source language from headers, never the filename", () => {
    const fixture = multilingualFixtures[language].standard;
    fixture.filename = "misleading-filename.pdf";
    expect(new HeaderPdfLanguageDetector().detect(fixture.pages)).toBe(language);
    expect(new HeaderPdfFormatDetector().detect(fixture.pages, language)).toBe(
      "standard"
    );
  });

  it("normalizes standard activity, status, leave, work-time, and period terms", () => {
    const model = parse(language, "standard");
    const activity = model.records.find((record) => record.category === "employment");
    const leave = model.records.find((record) => record.category === "leave");
    const student = model.records.find((record) => record.category === "student");

    expect(model.source.language).toBe(language);
    expect(model.years[0]?.statusKey).toBe("employee");
    expect(activity).toMatchObject({
      employer: "Synthetic Studio",
      descriptionKey: "activity",
      workTimeKey: "partTime"
    });
    expect(leave).toMatchObject({
      descriptionKey: "parentalLeave",
      periodLabelKey: "fullPeriod"
    });
    expect(leave?.financialDetails).toEqual([]);
    expect(student).toMatchObject({
      category: "student",
      descriptionKey: "studentWork"
    });
  });

  it("normalizes all financial labels while retaining source amounts privately", () => {
    const model = parse(language, "financial");
    const details = model.records
      .filter((record) => record.category === "financial")
      .flatMap((record) => record.financialDetails);

    expect(model.source.format).toBe("salary-premium");
    expect(details.map((detail) => detail.key)).toEqual([
      "salary",
      "premium",
      "benefitsInKind",
      "earlyHolidayPay"
    ]);
    expect(details.map((detail) => detail.amount)).toEqual([
      "EUR 32000.00",
      "EUR 1250.50",
      "EUR 400.00",
      "EUR 300.00"
    ]);
  });
});

it.each([
  ["nl", "1 dag"],
  ["de", "1 Tag"]
] as const)("parses singular counted days in %s", (language, countText) => {
  const fixture = structuredClone(multilingualFixtures[language].standard);
  const count = fixture.pages[0]?.items.find(
    (item) => item.x === 159 && item.y === 650 && /\d/.test(item.str)
  );
  expect(count).toBeDefined();
  count!.str = countText;
  const detectedLanguage = new HeaderPdfLanguageDetector().detect(fixture.pages);
  const format = new HeaderPdfFormatDetector().detect(fixture.pages, detectedLanguage);
  const model = new CareerModel(
    normalizeCareerDataset(
      createPdfParser(detectedLanguage, format).parse(fixture.pages, fixture.filename)
    )
  );
  expect(
    model.records.find((record) => record.category === "employment")?.reportedDays
  ).toBe(1);
});

it("does not attach a repeated page heading to an open counted table", () => {
  const fixture = structuredClone(multilingualFixtures.de.standard);
  fixture.pages.forEach((page, index) => {
    page.items.push({
      str: "Repeated synthetic document heading",
      x: 186.6,
      y: 800.1,
      height: 9
    });
    page.items.push({
      str: `Seite ${index + 1}/2`,
      x: 530.9,
      y: 800.1,
      height: 8
    });
  });

  const detectedLanguage = new HeaderPdfLanguageDetector().detect(fixture.pages);
  const format = new HeaderPdfFormatDetector().detect(fixture.pages, detectedLanguage);
  const model = new CareerModel(
    normalizeCareerDataset(
      createPdfParser(detectedLanguage, format).parse(fixture.pages, fixture.filename)
    )
  );

  expect(model.records).toHaveLength(3);
  expect(model.records.map((record) => record.reportedDays)).toEqual([55, null, 20]);
});

it("retains a large first-page title when repeated page chrome is smaller", () => {
  const fixture = structuredClone(multilingualFixtures.de.standard);
  fixture.pages.forEach((page, index) => {
    page.items = page.items.filter((item) => item.y !== 780);
    page.items.push({
      str: "Repeated synthetic document heading",
      x: 153.9,
      y: 810,
      height: index === 0 ? 12 : 9
    });
  });

  const detectedLanguage = new HeaderPdfLanguageDetector().detect(fixture.pages);
  const format = new HeaderPdfFormatDetector().detect(fixture.pages, detectedLanguage);
  const model = new CareerModel(
    normalizeCareerDataset(
      createPdfParser(detectedLanguage, format).parse(fixture.pages, fixture.filename)
    )
  );

  expect(model.source.person).toBe("document heading");
  expect(model.records).toHaveLength(3);
});

it("keeps repeated period cells near the top of a data page", () => {
  const fixture = structuredClone(multilingualFixtures.de.standard);
  fixture.pages[0]!.items.push({
    str: "Ganzer Zeitraum",
    x: 159,
    y: 716,
    height: 10
  });
  fixture.pages[1] = {
    number: 2,
    items: [
      { str: "Page 2/2", x: 530, y: 800, height: 10 },
      {
        str: "BERUFSLAUFBAHN VON RILEY EXAMPLE",
        x: 150,
        y: 780,
        height: 12
      },
      { str: "2025", x: 40, y: 760, height: 14 },
      { str: "STATUS:", x: 147, y: 763.4, height: 10 },
      { str: "Arbeitnehmer", x: 198, y: 763.4, height: 10 },
      { str: "INAKTIVITÄT UND/ODER ANDERE", x: 45, y: 740, height: 10 },
      { str: "VON", x: 45, y: 725, height: 10 },
      { str: "BIS", x: 102, y: 725, height: 10 },
      { str: "BESCHREIBUNG", x: 215, y: 725, height: 10 },
      { str: "Ganzer Zeitraum", x: 159, y: 716, height: 10 },
      { str: "01/09/2025", x: 45, y: 710, height: 10 },
      { str: "14/09/2025", x: 102, y: 710, height: 10 },
      { str: "Elternurlaub", x: 215, y: 710, height: 10 }
    ]
  };

  const detectedLanguage = new HeaderPdfLanguageDetector().detect(fixture.pages);
  const format = new HeaderPdfFormatDetector().detect(fixture.pages, detectedLanguage);
  const model = new CareerModel(
    normalizeCareerDataset(
      createPdfParser(detectedLanguage, format).parse(fixture.pages, fixture.filename)
    )
  );

  expect(model.records).toHaveLength(4);
  expect(model.records.at(-1)).toMatchObject({
    category: "leave",
    periodLabel: "Ganzer Zeitraum"
  });
});
