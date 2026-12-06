"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parsePages } = require("./career-pdf.js");

const item = (str, x, y, height = 8) => ({ str, x, y, height });
const annual = (year, y) => [item(String(year), 40, y, 14), item("STATUS:", 147, y + 3.4, 10), item("Employee", 192, y + 3.4, 10)];
function header(y, counted, work = false) {
  return [
    item(counted ? "BETWEEN" : "FROM", 45, y),
    item(counted ? "AND" : "TO", 102, y),
    ...(counted ? [item("NUMBER", 159, y)] : []),
    item("EMPLOYER", 215, y),
    ...(work ? [item("WORK TIME", 386, y)] : [])
  ];
}

function pages() {
  return [
    { number: 1, items: [
      item("CAREER HISTORY OF ROBIN EXAMPLE", 180, 780, 12), item("Page 1/2", 530, 800),
      ...annual(2018, 740), item("EMPLOYEE", 28, 700), item("ACTIVITY", 45, 675),
      ...header(665, true, true),
      item("01/01/2018", 45, 650), item("31/03/2018", 102, 650), item("55 days", 157, 650),
      item("Sample &", 215, 650), item("Company", 215, 640),
      item("Part-time", 386, 650), item("24/40h-week", 386, 640),
      item("ADDITIONAL FINANCIAL INFORMATION", 45, 610), ...header(595, false),
      item("01/07/2018", 45, 580), item("30/09/2018", 102, 580), item("Sample & Company", 215, 580),
      item("ADDITIONAL FINANCIAL INFORMATION", 45, 550), ...header(535, false),
      item("01/07/2018", 45, 520), item("30/09/2018", 102, 520), item("Sample & Company", 215, 520),
      ...annual(2016, 470), item("INACTIVITY OR OTHER:", 147, 450), item("Training leave", 264, 450),
      item("(illustrative)", 147, 438)
    ] },
    { number: 2, items: [
      item("CAREER HISTORY OF ROBIN EXAMPLE", 215, 800), item("Page 2/2", 530, 800),
      item("EMPLOYEE", 28, 750), item("ACTIVITY", 45, 730), ...header(720, false),
      item("Full periode", 159, 714),
      item("01/08/2016", 45, 705), item("31/08/2016", 102, 705),
      item("STUDENT WORK -", 215, 705), item("Sample Town Council", 215, 695),
      item("INACTIVITY OR OTHER", 45, 665),
      item("FROM", 45, 650), item("TO", 102, 650), item("DESCRIPTION", 215, 650),
      item("Full periode", 159, 644),
      item("10/08/2016", 45, 635), item("14/08/2016", 102, 635),
      item("Parental leave", 215, 635), item("(1/5 schedule)", 215, 625)
    ] }
  ];
}

test("PDF columns preserve wrapped names, work ratios, counts, student rows, duplicates, and cross-page summaries", () => {
  const career = parsePages(pages(), "another-report.pdf");
  assert.equal(career.source.person, "ROBIN EXAMPLE");
  assert.equal(career.source.firstYear, 2016);
  assert.equal(career.source.lastYear, 2018);
  assert.equal(career.records.length, 5);
  const work = career.records.find(record => record.id === "2018-work-1");
  assert.equal(work.employer, "Sample & Company");
  assert.equal(work.workTime, "Part-time 24/40h-week");
  assert.equal(work.reportedDays, 55);
  assert.equal(career.periodText(work), "55 reported days");
  const student = career.records.find(record => record.id === "2016-student-1");
  assert.equal(student.employer, "Sample Town Council");
  assert.equal(student.workTime, null);
  assert.equal(student.from, "2016-08-01");
  assert.equal(student.to, "2016-08-31");
  const leave = career.records.find(record => record.id === "2016-leave-1");
  assert.equal(leave.employer, null);
  assert.equal(leave.description, "Parental leave (1/5 schedule)");
  assert.match(career.getOverlapNotes(leave)[0], /10 Aug 2016 - 14 Aug 2016/);
  assert.deepEqual(career.getYearInfo(2016).pages, [1, 2]);
  assert.deepEqual(career.getYearInfo(2016).summary.flags, ["Training leave (illustrative)"]);
  assert.equal(career.getYearInfo(2017).missing, true);
  assert.deepEqual(career.groupRecords().find(record => record.category === "financial").sourceIds, ["2018-financial-1", "2018-financial-2"]);
  assert.equal(JSON.parse(career.toJson()).records.length, 5);
});

test("a second person's PDF has independent names, year bounds, and record IDs", () => {
  const original = parsePages(pages(), "first.pdf");
  const otherPages = pages();
  for (const page of otherPages) {
    for (const text of page.items) {
      text.str = text.str.replace("ROBIN EXAMPLE", "CASEY SAMPLE").replaceAll("2018", "2024").replaceAll("2016", "2022");
    }
  }
  const other = parsePages(otherPages, "second.pdf");
  assert.equal(other.source.person, "CASEY SAMPLE");
  assert.equal(other.source.firstYear, 2022);
  assert.equal(other.source.lastYear, 2024);
  assert.equal(other.records.find(record => record.category === "employment").id, "2024-work-1");
  assert.equal(original.source.person, "ROBIN EXAMPLE");
  assert.equal(original.source.firstYear, 2016);
});

test("scanned and unrelated PDFs are rejected rather than producing an empty successful import", () => {
  assert.throws(() => parsePages([{ number: 1, items: [] }], "scan.pdf"), /No readable English mycareer/);
  assert.throws(() => parsePages([{ number: 1, items: [item("Meeting notes", 40, 700)] }], "notes.pdf"), /No readable English mycareer/);
});

test("unknown dated text and unsupported columns cannot silently lose source data", () => {
  const unmapped = pages();
  unmapped[1].items.push(item("07/07/2014", 300, 600));
  assert.throws(() => parsePages(unmapped, "unmapped.pdf"), /Some dated fields could not be mapped/);
  const columns = pages();
  columns[0].items.push(item("AMOUNT", 480, 595));
  assert.throws(() => parsePages(columns, "columns.pdf"), /unsupported table columns/);
});

test("invalid calendar dates and impossible reported-day counts stop PDF imports", () => {
  const dates = pages();
  dates[0].items.find(text => text.str === "01/01/2018").str = "31/02/2018";
  assert.throws(() => parsePages(dates, "dates.pdf"), /Invalid calendar date/);
  const counts = pages();
  counts[0].items.find(text => text.str === "55 days").str = "500 days";
  assert.throws(() => parsePages(counts, "counts.pdf"), /Invalid source-reported day count/);
});

test("a conflicting owner name across PDF pages is not merged into one person's career", () => {
  const input = pages();
  input[1].items.find(text => text.str.startsWith("CAREER HISTORY")).str = "CAREER HISTORY OF DIFFERENT PERSON";
  assert.throws(() => parsePages(input, "mixed.pdf"), /different career-owner names/);
});

test("a row whose table header is on the previous page references the page containing its dates", () => {
  const input = pages();
  const previousPageHeaders = input[1].items.filter(text => text.y >= 720 && text.y <= 750);
  input[1].items = input[1].items.filter(text => text.y < 720 || text.y > 750);
  input[0].items.push(...previousPageHeaders.map(text => ({ ...text, y: text.y - 340 })));
  const career = parsePages(input, "continued.pdf");
  assert.equal(career.records.find(record => record.id === "2016-student-1").page, 2);
  assert.deepEqual(career.getYearInfo(2016).pages, [1, 2]);
});

test("an employer whose name starts with Student Work is not mistaken for the source's student-work marker", () => {
  const input = pages();
  input[0].items.find(text => text.str === "Sample &").str = "STUDENT WORK SERVICES";
  input[0].items = input[0].items.filter(text => !(text.str === "Company" && text.y === 640));
  const career = parsePages(input, "employer-name.pdf");
  const work = career.records.find(record => record.id === "2018-work-1");
  assert.equal(work.category, "employment");
  assert.equal(work.employer, "STUDENT WORK SERVICES");
});
