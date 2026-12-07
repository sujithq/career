import { describe, expect, it } from "vitest";
import type { CareerModel } from "../../src/domain/career-model";
import { CareerModel as Model } from "../../src/domain/career-model";
import { HeaderPdfFormatDetector } from "../../src/ingestion/format-detector";
import { normalizeCareerDataset } from "../../src/ingestion/normalizer";
import {
  SalaryPremiumPdfParser,
  StandardPdfParser
} from "../../src/ingestion/parsers/position-parser";
import type { ExtractedPdfPage } from "../../src/ingestion/types";
import { parserPages, pdfItem } from "../fixtures/parser-pages";

function parse(pages: ExtractedPdfPage[], filename = "fixture.pdf"): CareerModel {
  const format = new HeaderPdfFormatDetector().detect(pages);
  const parser =
    format === "salary-premium"
      ? new SalaryPremiumPdfParser()
      : new StandardPdfParser();
  return new Model(normalizeCareerDataset(parser.parse(pages, filename)));
}

describe("position-based PDF parser", () => {
  it("preserves wrapped values, duplicates, work ratios, counts, student rows, and cross-page summaries", () => {
    const career = parse(parserPages(), "another-report.pdf");
    const work = career.records.find((record) => record.id === "2018-work-1");
    const student = career.records.find((record) => record.id === "2016-student-1");
    const leave = career.records.find((record) => record.id === "2016-leave-1");

    expect(career.source.person).toBe("ROBIN EXAMPLE");
    expect(career.source.firstYear).toBe(2016);
    expect(career.source.lastYear).toBe(2018);
    expect(career.records).toHaveLength(5);
    expect(work).toMatchObject({
      employer: "Sample & Company",
      workTime: "Part-time 24/40h-week",
      reportedDays: 55
    });
    expect(work && career.periodText(work)).toBe("55 reported days");
    expect(student).toMatchObject({
      employer: "Sample Town Council",
      workTime: null,
      from: "2016-08-01",
      to: "2016-08-31"
    });
    expect(leave).toMatchObject({
      description: "Parental leave (1/5 schedule)",
      from: "2016-08-10",
      to: "2016-08-14"
    });
    expect(leave && career.getOverlapNotes(leave)[0]).toMatch(
      /10 Aug 2016 . 14 Aug 2016/
    );
    expect(career.getYearInfo(2016).pages).toEqual([1, 2]);
    expect(career.getYearInfo(2016).summary?.flags).toEqual([
      "Training leave (illustrative)"
    ]);
    expect(career.getYearInfo(2017).missing).toBe(true);
    expect(
      career.groupRecords().find((record) => record.category === "financial")?.sourceIds
    ).toEqual(["2018-financial-1", "2018-financial-2"]);
  });

  it("keeps a second PDF independent from the first", () => {
    const original = parse(parserPages(), "first.pdf");
    const otherPages = parserPages();
    for (const page of otherPages) {
      for (const text of page.items) {
        text.str = text.str
          .replace("ROBIN EXAMPLE", "CASEY SAMPLE")
          .replaceAll("2018", "2024")
          .replaceAll("2016", "2022");
      }
    }
    const other = parse(otherPages, "second.pdf");

    expect(other.source.person).toBe("CASEY SAMPLE");
    expect(other.source.firstYear).toBe(2022);
    expect(other.source.lastYear).toBe(2024);
    expect(other.records.find((record) => record.category === "employment")?.id).toBe(
      "2024-work-1"
    );
    expect(original.source.person).toBe("ROBIN EXAMPLE");
  });

  it("rejects scanned and unrelated PDFs", () => {
    expect(() => parse([{ number: 1, items: [] }], "scan.pdf")).toThrow(
      /No readable supported mycareer|No supported .* mycareer/i
    );
    expect(() =>
      parse([{ number: 1, items: [pdfItem("Meeting notes", 40, 700)] }], "notes.pdf")
    ).toThrow(/No readable supported mycareer|No supported .* mycareer/i);
  });

  it("rejects unmapped dates and unsupported columns", () => {
    const unmapped = parserPages();
    unmapped[1]!.items.push(pdfItem("07/07/2014", 300, 600));
    expect(() => parse(unmapped, "unmapped.pdf")).toThrow(
      /dated text was found outside|Some dated fields could not be mapped/
    );

    const columns = parserPages();
    columns[0]!.items.push(pdfItem("AMOUNT", 480, 595));
    expect(() => parse(columns, "columns.pdf")).toThrow(/unsupported table columns/);
  });

  it("rejects impossible dates and counted-day values", () => {
    const dates = parserPages();
    dates[0]!.items.find((text) => text.str === "01/01/2018")!.str = "31/02/2018";
    expect(() => parse(dates, "dates.pdf")).toThrow(/Invalid calendar date/);

    const counts = parserPages();
    counts[0]!.items.find((text) => text.str === "55 days")!.str = "500 days";
    expect(() => parse(counts, "counts.pdf")).toThrow(
      /Invalid source-reported day count/
    );
  });

  it("rejects conflicting owner names", () => {
    const input = parserPages();
    input[1]!.items.find((text) => text.str.startsWith("CAREER HISTORY"))!.str =
      "CAREER HISTORY OF DIFFERENT PERSON";
    expect(() => parse(input, "mixed.pdf")).toThrow(/different career-owner names/);
  });

  it("uses the page containing continued-row dates", () => {
    const input = parserPages();
    const headers = input[1]!.items.filter((text) => text.y >= 720 && text.y <= 750);
    input[1]!.items = input[1]!.items.filter((text) => text.y < 720 || text.y > 750);
    input[0]!.items.push(...headers.map((text) => ({ ...text, y: text.y - 340 })));
    const career = parse(input, "continued.pdf");
    expect(career.records.find((record) => record.id === "2016-student-1")?.page).toBe(
      2
    );
    expect(career.getYearInfo(2016).pages).toEqual([1, 2]);
  });

  it("does not treat an employer beginning with Student Work as a marker", () => {
    const input = parserPages();
    input[0]!.items.find((text) => text.str === "Sample &")!.str =
      "STUDENT WORK SERVICES";
    input[0]!.items = input[0]!.items.filter(
      (text) => !(text.str === "Company" && text.y === 640)
    );
    const career = parse(input, "employer-name.pdf");
    expect(career.records.find((record) => record.id === "2018-work-1")).toMatchObject({
      category: "employment",
      employer: "STUDENT WORK SERVICES"
    });
  });
});
