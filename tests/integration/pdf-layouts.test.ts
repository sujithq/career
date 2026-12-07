import { describe, expect, it } from "vitest";
import { CareerModel } from "../../src/domain/career-model";
import type { ExtractedPdfPage } from "../../src/ingestion/types";
import { HeaderPdfFormatDetector } from "../../src/ingestion/format-detector";
import { normalizeCareerDataset } from "../../src/ingestion/normalizer";
import {
  SalaryPremiumPdfParser,
  StandardPdfParser
} from "../../src/ingestion/parsers/position-parser";
import financialFixture from "../fixtures/financial-layout.pages.json" with { type: "json" };
import standardFixture from "../fixtures/standard-layout.pages.json" with { type: "json" };

function parse(pages: ExtractedPdfPage[], filename: string): CareerModel {
  const detector = new HeaderPdfFormatDetector();
  const format = detector.detect(pages);
  const parser =
    format === "salary-premium"
      ? new SalaryPremiumPdfParser()
      : new StandardPdfParser();
  return new CareerModel(normalizeCareerDataset(parser.parse(pages, filename)));
}

describe("English mycareer.be layouts", () => {
  it("detects financial columns from headers rather than employer text", () => {
    const pages = standardFixture.pages.map((page) => ({
      ...page,
      items: page.items.map((item) =>
        item.str === "Studio" ? { ...item, str: "SALARY" } : item
      )
    }));

    expect(new HeaderPdfFormatDetector().detect(pages)).toBe("standard");
  });

  it("parses the standard counted-day and leave layout", () => {
    const model = parse(standardFixture.pages, standardFixture.filename);
    const activity = model.records.find((record) => record.category === "employment");
    const leave = model.records.find((record) => record.category === "leave");

    expect(model.source.format).toBe("standard");
    expect(model.years.map(({ year, status }) => ({ year, status }))).toEqual([
      { year: 2018, status: "Employee" },
      { year: 2019, status: "Job seeker" }
    ]);
    expect(activity).toMatchObject({
      employer: "Synthetic Studio",
      from: "2018-01-01",
      to: "2018-03-31",
      reportedDays: 55,
      workTime: "Part-time 24/40h-week"
    });
    expect(leave).toMatchObject({
      description: "Training leave",
      from: "2018-09-01",
      to: "2018-09-14"
    });
  });

  it("detects and parses the 13-page salary and premium layout", () => {
    const model = parse(financialFixture.pages, financialFixture.filename);
    const activity = model.records.find((record) => record.category === "employment");
    const finance = model.records.find((record) => record.category === "financial");

    expect(model.source.format).toBe("salary-premium");
    expect(model.source.pages).toBe(13);
    expect(activity).toMatchObject({
      employer: "Synthetic North Ltd",
      reportedDays: 72,
      workTime: "Part-time 32/40h-week"
    });
    expect(finance).toMatchObject({
      employer: "Synthetic North Ltd",
      from: "2024-01-01",
      to: "2024-12-31"
    });
    expect(finance?.financialDetails).toMatchObject([
      { key: "salary", label: "SALARY", amount: "EUR 32000.00" },
      { key: "premium", label: "PREMIUM", amount: "EUR 1250.50" },
      {
        key: "earlyHolidayPay",
        label: "EARLY HOLIDAY PAY",
        amount: "EUR 300.00"
      }
    ]);
  });

  it("retains an additional redacted synthetic financial column", () => {
    const pages = structuredClone(financialFixture.pages);
    pages[1]?.items.push(
      {
        str: "OTHER FINANCIAL FIELD",
        x: 540,
        y: 715,
        height: 8
      },
      {
        str: "SYNTHETIC REDACTED VALUE",
        x: 540,
        y: 700,
        height: 8
      }
    );

    const model = parse(pages, "redacted-financial-regression.pdf");
    const finance = model.records.find((record) => record.category === "financial");
    expect(finance?.financialDetails).toContainEqual(
      expect.objectContaining({
        label: "OTHER FINANCIAL FIELD",
        amount: "SYNTHETIC REDACTED VALUE"
      })
    );
  });

  it("reconstructs a split early-holiday-pay header as one field", () => {
    const pages = structuredClone(financialFixture.pages);
    const header = pages[1]?.items.find((item) => item.str === "EARLY HOLIDAY PAY");
    if (!header) throw new Error("Synthetic financial header is missing");
    header.str = "EARLY HOLIDAY";
    pages[1]?.items.push({
      str: "PAY",
      x: 535,
      y: header.y,
      height: header.height
    });

    const model = parse(pages, "split-financial-header.synthetic.pdf");
    const finance = model.records.find((record) => record.category === "financial");
    expect(finance?.financialDetails).toContainEqual(
      expect.objectContaining({
        label: "EARLY HOLIDAY PAY",
        amount: "EUR 300.00"
      })
    );
  });

  it("reconstructs a wrapped early-holiday-pay header continuation", () => {
    const pages = structuredClone(financialFixture.pages);
    const header = pages[1]?.items.find((item) => item.str === "EARLY HOLIDAY PAY");
    if (!header) throw new Error("Synthetic financial header is missing");
    header.str = "EARLY HOLIDAY";
    pages[1]?.items.push({
      str: "PAY",
      x: header.x,
      y: header.y - 10,
      height: header.height
    });

    const model = parse(pages, "wrapped-financial-header.synthetic.pdf");
    const finance = model.records.find((record) => record.category === "financial");
    expect(finance?.financialDetails).toContainEqual(
      expect.objectContaining({
        label: "EARLY HOLIDAY PAY",
        amount: "EUR 300.00"
      })
    );
  });
});
