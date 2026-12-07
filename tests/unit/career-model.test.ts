import { describe, expect, it } from "vitest";
import { CareerModel } from "../../src/domain/career-model";
import type { CareerDataset, CareerRecord } from "../../src/domain/types";
import { CsvCareerExporter } from "../../src/exporters/csv-exporter";
import { JsonCareerExporter } from "../../src/exporters/json-exporter";

function dataset(): CareerDataset {
  const financial: CareerRecord = {
    id: "2020-financial-1",
    year: 2020,
    category: "financial",
    employer: "Sample & Company",
    description: "Additional financial information",
    from: "2020-07-01",
    to: "2020-09-30",
    precision: "interval",
    reportedDays: null,
    workTime: null,
    periodLabel: null,
    page: 1,
    notes: [],
    financialDetails: [{ label: "SALARY", amount: "EUR 42000.00" }]
  };

  return {
    source: {
      title: "Career history of Taylor Example",
      person: "Taylor Example",
      filename: "sample-report.pdf",
      publisher: "Synthetic fixture",
      pages: 3,
      format: "salary-premium",
      isDemo: false,
      notes: []
    },
    years: [
      { year: 2020, status: "Employee", page: 1, flags: [] },
      {
        year: 2018,
        status: "Employee",
        page: 3,
        flags: ["Training leave"]
      }
    ],
    records: [
      {
        id: "2018-work-1",
        year: 2018,
        category: "employment",
        employer: "Sample & Company",
        description: "Activity",
        from: "2018-01-01",
        to: "2018-03-31",
        precision: "counted",
        reportedDays: 55,
        workTime: "Part-time 24/40h-week",
        periodLabel: null,
        page: 3,
        notes: []
      },
      {
        id: "2018-leave-1",
        year: 2018,
        category: "leave",
        employer: null,
        description: "Training leave",
        from: "2018-04-01",
        to: "2018-04-14",
        precision: "interval",
        reportedDays: null,
        workTime: null,
        periodLabel: "Full period",
        page: 3,
        notes: []
      },
      {
        id: "2020-work-1",
        year: 2020,
        category: "employment",
        employer: "Sample & Company",
        description: "Activity",
        from: "2020-01-01",
        to: "2020-12-31",
        precision: "interval",
        reportedDays: null,
        workTime: "Full-time",
        periodLabel: "Full period",
        page: 1,
        notes: []
      },
      financial,
      { ...financial, id: "2020-financial-2" },
      { ...financial, id: "2020-financial-3", page: 2 }
    ]
  };
}

describe("CareerModel", () => {
  it("builds an independent source-derived axis and retains source wording", () => {
    const input = dataset();
    const model = new CareerModel(input);

    expect(model.source.firstYear).toBe(2018);
    expect(model.source.lastYear).toBe(2020);
    expect(model.getStats().calendarYears).toBe(3);
    expect(model.getYearInfo(2019).missing).toBe(true);
    expect(model.getYearInfo(2018).summary?.flags).toEqual(["Training leave"]);
    expect(model.records[0]?.workTime).toBe("Part-time 24/40h-week");

    input.records[0]!.notes.push("input changed");
    expect(model.records[0]?.notes).toEqual([]);
  });

  it("keeps counted day semantics separate from calendar coverage", () => {
    const model = new CareerModel(dataset());
    const counted = model.records[0]!;

    expect(model.periodText(counted)).toBe("55 reported days");
    expect(model.records[1] && model.periodText(model.records[1])).toBe(
      "14 calendar days"
    );
    expect(() => {
      const invalid = dataset();
      invalid.records[0]!.from = "2021-02-29";
      new CareerModel(invalid);
    }).toThrow(/Invalid calendar date/);
  });

  it("retains inclusive leap days and supplied interval endpoints", () => {
    const model = new CareerModel(dataset());
    expect(model.records[2] && model.periodText(model.records[2])).toBe(
      "366 calendar days"
    );
    expect(model.records[2] && model.rangeGeometry(model.records[2])).toEqual({
      left: 0,
      width: 1
    });
    expect(model.records[1] && model.periodText(model.records[1])).toBe(
      "14 calendar days"
    );
    expect(
      () =>
        new CareerModel({
          ...dataset(),
          records: dataset().records.map((record, index) =>
            index === 0 ? { ...record, from: "2018-02-31" } : record
          )
        })
    ).toThrow(/Invalid calendar date/);
  });

  it("groups identical rows without discarding their IDs or pages", () => {
    const model = new CareerModel(dataset());
    const repeated = model
      .groupRecords()
      .find((record) => record.id === "2020-financial-1");
    expect(repeated?.occurrences).toBe(2);
    expect(repeated?.sourceIds).toEqual(["2020-financial-1", "2020-financial-2"]);
    expect(
      model.groupRecords().find((record) => record.id === "2020-financial-3")?.page
    ).toBe(2);
    const exported = JSON.parse(new JsonCareerExporter().export(model).content) as {
      records: Array<{ id: string; financialDetails: unknown[] }>;
    };
    expect(exported.records.map((record) => record.id)).toContain("2020-financial-3");
  });

  it("derives overlap annotations only from supplied intervals", () => {
    const input = dataset();
    input.records[1]!.from = "2018-02-01";
    input.records[1]!.to = "2018-02-14";
    const counted = new CareerModel(input);
    expect(counted.getOverlapNotes(counted.records[0]!)).toEqual([]);

    input.records[0]!.precision = "interval";
    input.records[0]!.reportedDays = null;
    const intervals = new CareerModel(input);
    expect(intervals.getOverlapNotes(intervals.records[1]!)[0]).toMatch(
      /01 Feb 2018 . 14 Feb 2018/
    );
  });

  it("rejects invalid imported dates, counts, IDs, and page references", () => {
    const cases: Array<[keyof CareerRecord, unknown, RegExp]> = [
      ["from", "2018-02-31", /Invalid calendar date/],
      ["reportedDays", 91, /Invalid source-reported day count/],
      ["page", 4, /Invalid source page/],
      ["id", 'bad"><img>', /Invalid or repeated source row ID/]
    ];
    for (const [field, value, message] of cases) {
      const input = dataset();
      Object.assign(input.records[0]!, { [field]: value });
      expect(() => new CareerModel(input)).toThrow(message);
    }
  });

  it("treats property-like employer names as ordinary values", () => {
    const input = dataset();
    input.records[0]!.employer = "__proto__";
    const model = new CareerModel(input);

    expect(Object.hasOwn(model.employers, "__proto__")).toBe(true);
    expect(model.recordTitle(model.records[0]!)).toBe("__proto__");
  });

  it("rejects invalid counted days without mutating a previous model", () => {
    const first = new CareerModel(dataset());
    const invalid = dataset();
    invalid.records[0]!.reportedDays = 91;
    expect(() => new CareerModel(invalid)).toThrow(/Invalid source-reported day count/);
    expect(first.records[0]?.reportedDays).toBe(55);
  });

  it("does not mutate a prior model when the next source changes", () => {
    const input = dataset();
    const first = new CareerModel(input);
    input.records[0]!.notes.push("A later note");
    input.years[0]!.flags.push("A later flag");
    const second = new CareerModel(input);

    expect(first.records[0]?.notes).toEqual([]);
    expect(first.years.find((year) => year.year === 2020)?.flags).toEqual([]);
    expect(second.records[0]?.notes).toEqual(["A later note"]);
  });

  it("keeps formula-like CSV text inert while JSON preserves the wording", () => {
    const input = dataset();
    input.records[0]!.employer = "=1+1";
    const model = new CareerModel(input);
    const csv = new CsvCareerExporter().export(model).content;
    const json = new JsonCareerExporter().export(model).content;

    expect(csv).toContain("'=1+1");
    expect(JSON.parse(json)).toMatchObject({
      records: expect.arrayContaining([expect.objectContaining({ employer: "=1+1" })])
    });
  });

  it("separates reported day totals, calendar coverage, and distinct rows", () => {
    const input = dataset();
    const work = input.records[0]!;
    const leave: CareerRecord = {
      ...input.records[1]!,
      id: "2018-leave-2",
      description: "Leave without pay",
      from: "2018-01-01",
      to: "2018-03-31",
      precision: "counted",
      reportedDays: 3,
      periodLabel: null
    };
    input.records.push(
      {
        ...work,
        id: "2018-student-1",
        category: "student",
        employer: "Sample Council",
        description: "STUDENT WORK",
        reportedDays: 7,
        workTime: null
      },
      {
        ...work,
        id: "2018-work-2",
        employer: "Another Sample Employer",
        reportedDays: 5
      },
      { ...work, id: "2018-work-3", page: 2 },
      leave,
      { ...leave, id: "2018-leave-3", page: 1 }
    );
    const stats = new CareerModel(input).getStats();

    expect(stats.activityDays).toEqual({
      reportedDays: 67,
      reportedRows: 3,
      calendarDays: 366,
      intervalRows: 1
    });
    expect(stats.leaveDays).toEqual({
      reportedDays: 3,
      reportedRows: 1,
      calendarDays: 14,
      intervalRows: 1
    });
    expect(stats.activityYears).toBe(2);
    expect(stats.leaveTypes).toBe(2);
    expect(stats.missingYears).toBe(1);
    expect(stats.overlapDays).toBe(0);
  });

  it("merges nested and adjacent interval dates without subtracting leave", () => {
    const input = dataset();
    const work = input.records[2]!;
    const leave = { ...input.records[1]!, year: 2020, page: 1 };
    input.records = [
      { ...work, from: "2020-02-28", to: "2020-03-02" },
      {
        ...work,
        id: "2020-work-2",
        employer: "Another Sample Employer",
        from: "2020-02-29",
        to: "2020-03-04"
      },
      {
        ...work,
        id: "2020-work-3",
        from: "2020-03-05",
        to: "2020-03-06"
      },
      {
        ...leave,
        id: "2020-leave-1",
        from: "2020-02-29",
        to: "2020-03-02"
      },
      {
        ...leave,
        id: "2020-leave-2",
        from: "2020-03-02",
        to: "2020-03-07"
      },
      {
        ...leave,
        id: "2020-leave-3",
        description: "Parental leave",
        from: "2020-03-03",
        to: "2020-03-04"
      },
      {
        ...work,
        id: "2020-work-4",
        precision: "counted",
        reportedDays: 50,
        periodLabel: null
      },
      {
        ...input.records[3]!,
        from: "2020-01-01",
        to: "2020-12-31"
      }
    ];
    const stats = new CareerModel(input).getStats();
    expect(stats.activityDays.calendarDays).toBe(8);
    expect(stats.leaveDays.calendarDays).toBe(8);
    expect(stats.overlapDays).toBe(7);
    expect(stats.activityDays.reportedDays).toBe(50);
    expect(stats.leaveDays.reportedDays).toBeNull();
  });

  it("does not turn annual-only flags into inferred activity days", () => {
    const input = dataset();
    input.records = [];
    input.years[0]!.flags = ["Parental leave"];
    const model = new CareerModel(input);
    const stats = model.getStats();
    expect(stats.activityDays).toEqual({
      reportedDays: null,
      reportedRows: 0,
      calendarDays: null,
      intervalRows: 0
    });
    expect(stats.leaveDays).toEqual({
      reportedDays: null,
      reportedRows: 0,
      calendarDays: null,
      intervalRows: 0
    });
    expect(stats.overlapDays).toBeNull();
    expect(stats.activityYears).toBe(0);
    expect(stats.leaveTypes).toBe(0);
    expect(stats.summaryOnlyYears).toBe(2);
    expect(stats.missingYears).toBe(1);
  });
});

describe("privacy-safe exporters", () => {
  it("redacts financial values by default and requires an explicit sensitive option", () => {
    const model = new CareerModel(dataset());
    const json = new JsonCareerExporter();
    const csv = new CsvCareerExporter();

    const safeJson = json.export(model).content;
    const safeCsv = csv.export(model).content;
    expect(safeJson).not.toContain("42000.00");
    expect(safeCsv).not.toContain("42000.00");
    expect(safeJson).toContain("SALARY");
    expect(safeJson).toContain("[REDACTED]");
    expect(safeCsv).toContain("Salary: [REDACTED]");

    expect(
      json.export(model, { includeSensitiveFinancialValues: true }).content
    ).toContain("€42,000.00");
    const sensitive = csv.export(model, {
      includeSensitiveFinancialValues: true
    });
    expect(sensitive.sensitive).toBe(true);
    expect(sensitive.content).toContain("€42,000.00");
  });

  it("exports localized terms and dates independently of source language", () => {
    const model = new CareerModel(dataset());
    const csv = new CsvCareerExporter().export(model, {
      locale: "nl-BE"
    }).content;
    const json = JSON.parse(
      new JsonCareerExporter().export(model, { locale: "fr-BE" }).content
    ) as {
      locale: string;
      years: Array<{ status: string }>;
      records: Array<{
        category: string;
        description: string;
        fromDisplay: string;
        workTime: string;
      }>;
    };

    expect(csv).toContain("Tewerkstelling");
    expect(csv).toContain("Activiteit");
    expect(csv).toContain("Werknemer");
    expect(json.locale).toBe("fr-BE");
    expect(json.years[0]?.status).toBe("Salarié");
    expect(json.records.some((record) => record.category === "Emploi")).toBe(true);
    expect(json.records.some((record) => record.description === "Activité")).toBe(true);
    expect(json.records.some((record) => record.fromDisplay.includes("2020"))).toBe(
      true
    );
    expect(
      json.records.some((record) => record.workTime === "Temps partiel 24/40h/semaine")
    ).toBe(true);
  });
});
