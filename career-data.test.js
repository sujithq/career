"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("./career-data.js");

function dataset() {
  const financial = {
    id: "2020-financial-1", year: 2020, category: "financial", employer: "Sample & Company",
    description: "Additional financial information", from: "2020-07-01", to: "2020-09-30",
    precision: "interval", reportedDays: null, workTime: null, periodLabel: null, page: 1, notes: []
  };
  return {
    source: { person: "Taylor Example", filename: "sample-report.pdf", pages: 3, notes: [] },
    years: [
      { year: 2020, status: "Employee", page: 1, flags: [] },
      { year: 2018, status: "Employee", page: 3, flags: ["Training leave"] }
    ],
    records: [
      { id: "2018-work-1", year: 2018, category: "employment", employer: "Sample & Company",
        description: "Activity", from: "2018-01-01", to: "2018-03-31", precision: "counted",
        reportedDays: 55, workTime: "Part-time 24/40h-week", periodLabel: null, page: 3, notes: [] },
      { id: "2018-leave-1", year: 2018, category: "leave", employer: null,
        description: "Training leave", from: "2018-04-01", to: "2018-04-14", precision: "interval",
        reportedDays: null, workTime: null, periodLabel: "Full periode", page: 3, notes: [] },
      { id: "2020-work-1", year: 2020, category: "employment", employer: "Sample & Company",
        description: "Activity", from: "2020-01-01", to: "2020-12-31", precision: "interval",
        reportedDays: null, workTime: "Full-time", periodLabel: "Full periode", page: 1, notes: [] },
      financial,
      { ...financial, id: "2020-financial-2" },
      { ...financial, id: "2020-financial-3", page: 2 }
    ]
  };
}

test("each document has independent data and a source-derived axis, with no inferred missing-year employer", () => {
  const first = core.create(dataset());
  const other = dataset();
  other.source.person = "Morgan Example";
  other.years = [{ year: 2005, status: "Employee", page: 1, flags: [] }];
  other.records = [];
  const second = core.create(other);
  assert.equal(first.source.firstYear, 2018);
  assert.equal(first.source.lastYear, 2020);
  assert.equal(first.getStats().calendarYears, 3);
  assert.equal(second.source.firstYear, 2005);
  assert.equal(second.source.lastYear, 2005);
  assert.equal(second.getYearInfo(2005).summaryOnly, true);
  assert.deepEqual(second.getYearInfo(2005).records, []);
  assert.equal(first.source.person, "Taylor Example");
  assert.equal(first.getYearInfo(2019).missing, true);
  assert.deepEqual(first.getYearInfo(2019).records, []);
  assert.deepEqual(first.getYearInfo(2020).pages, [1, 2]);
});

test("reporting windows preserve day counts and work-time ratios instead of substituting calendar lengths", () => {
  const career = core.create(dataset());
  const quarter = career.records[0];
  assert.equal(career.periodText(quarter), "55 reported days");
  assert.equal(career.calendarDays(quarter.from, quarter.to), 90);
  assert.equal(quarter.workTime, "Part-time 24/40h-week");
  assert.equal(career.matchesRecord(quarter, "24/40h-week"), true);
  assert.equal(career.matchesRecord(quarter, "part-time 2018"), true);
  assert.equal(career.matchesYear(career.getYearInfo(2018).summary, "training"), true);
});

test("calendar bands retain inclusive leap days and supplied interval endpoints", () => {
  const career = core.create(dataset());
  assert.equal(career.calendarDays("2020-02-28", "2020-03-01"), 3);
  assert.equal(career.periodText(career.records[2]), "366 calendar days");
  assert.deepEqual(career.rangeGeometry(career.records[2]), { left: 0, width: 1 });
  assert.equal(career.periodText(career.records[1]), "14 calendar days");
  assert.throws(() => career.calendarDays("2021-02-29", "2021-03-01"), /Invalid calendar date/);
  assert.throws(() => career.calendarDays("2020-04-01", "2020-03-01"), /Reversed source interval/);
});

test("duplicates preserve all row IDs and pages while exports remain lossless", () => {
  const career = core.create(dataset());
  const repeated = career.groupRecords().find(record => record.id === "2020-financial-1");
  assert.equal(repeated.occurrences, 2);
  assert.deepEqual(repeated.sourceIds, ["2020-financial-1", "2020-financial-2"]);
  assert.equal(career.groupRecords().find(record => record.id === "2020-financial-3").page, 2);
  const json = JSON.parse(career.toJson());
  assert.deepEqual(json.records, career.records);
  assert.deepEqual(json.years, career.years);
  assert.equal(json.source.filename, "sample-report.pdf");
  const csv = career.toCsv();
  assert.equal(csv.split("\r\n").length, 9);
  assert.ok(csv.includes("Part-time 24/40h-week"));
  for (const id of ["2020-financial-1", "2020-financial-2", "2020-financial-3"]) assert.ok(csv.includes(id));
});

test("overlap annotations are derived from supplied intervals, not hard-coded years or counted windows", () => {
  const input = dataset();
  input.records[1].from = "2018-02-01";
  input.records[1].to = "2018-02-14";
  const counted = core.create(input);
  assert.deepEqual(counted.getOverlapNotes(counted.records[0]), []);
  input.records[0].precision = "interval";
  input.records[0].reportedDays = null;
  const intervals = core.create(input);
  assert.match(intervals.getOverlapNotes(intervals.records[1])[0], /01 Feb 2018 - 14 Feb 2018/);
  assert.equal(intervals.records[0].to, "2018-03-31");
  assert.equal(intervals.records[1].from, "2018-02-01");
});

test("invalid imported dates, counts, IDs, and page references cannot become a valid timeline", () => {
  for (const [field, value, message] of [
    ["from", "2018-02-31", /Invalid calendar date/],
    ["reportedDays", 91, /Invalid source-reported day count/],
    ["page", 4, /Invalid source page/],
    ["id", 'bad"><img>', /Invalid or repeated source row ID/]
  ]) {
    const input = dataset();
    input.records[0][field] = value;
    assert.throws(() => core.create(input), message);
  }
});

test("employer names that resemble object properties remain ordinary source names", () => {
  const input = dataset();
  input.records[0].employer = "__proto__";
  const career = core.create(input);
  assert.equal(Object.hasOwn(career.employers, "__proto__"), true);
  assert.equal(career.recordTitle(career.records[0]), "__proto__");
  assert.equal(Object.getPrototypeOf(career.employers), Object.prototype);
});

test("recreating a dataset cannot accumulate notes or mutate a previously loaded model", () => {
  const input = dataset();
  const first = core.create(input);
  input.records[0].notes.push("A note in the next source");
  input.years[0].flags.push("A flag in the next source");
  const second = core.create(input);
  assert.deepEqual(first.records[0].notes, []);
  assert.deepEqual(first.years.find(year => year.year === 2020).flags, []);
  assert.deepEqual(second.records[0].notes, ["A note in the next source"]);
  assert.equal(first.source.notes.length, second.source.notes.length);
  input.records[0].notes = "not an array";
  assert.throws(() => core.create(input), /must be arrays of text/);
});

test("formula-like imported text is inert in CSV while JSON preserves the source value", () => {
  const input = dataset();
  input.records[0].employer = "=1+1";
  const career = core.create(input);
  assert.ok(career.toCsv().includes("'=1+1"));
  assert.equal(JSON.parse(career.toJson()).records[0].employer, "=1+1");
});

test("day tiles separate reported counts from calendar coverage and count duplicate rows only once across pages", () => {
  const input = dataset();
  const work = input.records[0];
  const countedLeave = {
    ...input.records[1], id: "2018-leave-2", description: "Leave without pay",
    from: "2018-01-01", to: "2018-03-31", precision: "counted", reportedDays: 3, periodLabel: null
  };
  input.records.push(
    { ...work, id: "2018-student-1", category: "student", employer: "Sample Council", description: "STUDENT WORK", reportedDays: 7, workTime: null },
    { ...work, id: "2018-work-2", employer: "Another Sample Employer", reportedDays: 5 },
    { ...work, id: "2018-work-3", page: 2 },
    countedLeave,
    { ...countedLeave, id: "2018-leave-3", page: 1 }
  );
  const career = core.create(input);
  const stats = career.getStats();
  assert.deepEqual(stats.activityDays, { reportedDays: 67, reportedRows: 3, calendarDays: 366, intervalRows: 1 });
  assert.deepEqual(stats.leaveDays, { reportedDays: 3, reportedRows: 1, calendarDays: 14, intervalRows: 1 });
  assert.equal(stats.activityYears, 2);
  assert.equal(stats.leaveTypes, 2);
  assert.equal(stats.missingYears, 1);
  assert.equal(stats.overlapDays, 0);
  assert.equal(stats.sourceRows, 11);
  assert.deepEqual(JSON.parse(career.toJson()).records, input.records);
});

test("calendar tiles merge nested, adjacent, and overlapping dates with leap days without subtracting leave", () => {
  const input = dataset();
  const work = input.records[2];
  const leave = { ...input.records[1], year: 2020, page: 1 };
  input.records = [
    { ...work, from: "2020-02-28", to: "2020-03-02" },
    { ...work, id: "2020-work-2", employer: "Another Sample Employer", from: "2020-02-29", to: "2020-03-04" },
    { ...work, id: "2020-work-3", from: "2020-03-05", to: "2020-03-06" },
    { ...leave, id: "2020-leave-1", from: "2020-02-29", to: "2020-03-02" },
    { ...leave, id: "2020-leave-2", from: "2020-03-02", to: "2020-03-07" },
    { ...leave, id: "2020-leave-3", description: "Parental leave", from: "2020-03-03", to: "2020-03-04" },
    { ...work, id: "2020-work-4", precision: "counted", reportedDays: 50, periodLabel: null },
    { ...input.records[3], from: "2020-01-01", to: "2020-12-31" }
  ];
  const career = core.create(input);
  const before = career.toJson();
  const stats = career.getStats();
  assert.equal(stats.activityDays.calendarDays, 8);
  assert.equal(stats.leaveDays.calendarDays, 8);
  assert.equal(stats.overlapDays, 7);
  assert.equal(stats.activityDays.reportedDays, 50);
  assert.equal(stats.leaveDays.reportedDays, null);
  assert.equal(stats.summaryOnlyYears, 1);
  assert.equal(career.toJson(), before);
});

test("annual flags and missing details do not become inferred days or zero work/leave totals", () => {
  const input = dataset();
  input.records = [];
  input.years[0].flags = ["Parental leave"];
  const stats = core.create(input).getStats();
  assert.deepEqual(stats.activityDays, { reportedDays: null, reportedRows: 0, calendarDays: null, intervalRows: 0 });
  assert.deepEqual(stats.leaveDays, { reportedDays: null, reportedRows: 0, calendarDays: null, intervalRows: 0 });
  assert.equal(stats.overlapDays, null);
  assert.equal(stats.activityYears, 0);
  assert.equal(stats.leaveTypes, 0);
  assert.equal(stats.summaryOnlyYears, 2);
  assert.equal(stats.missingYears, 1);
  assert.equal(core.create(dataset()).getStats().activityDays.reportedDays, 55);
});
