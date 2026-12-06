"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const standard = require("./tests/fixtures/standard-layout.pages.json");
const financial = require("./tests/fixtures/financial-layout.pages.json");
const { parsePages } = require("./career-pdf.js");

test("the standard English layout preserves activity, counted days, work time, leave, and annual status", () => {
  const career = parsePages(standard.pages, standard.filename);
  const activity = career.records.find(record => record.category === "employment");
  const leave = career.records.find(record => record.category === "leave");

  assert.equal(career.source.format, "standard");
  assert.equal(career.source.person, "RILEY SAMPLE");
  assert.equal(career.source.pages, 2);
  assert.deepEqual(career.years.map(({ year, status }) => ({ year, status })), [
    { year: 2018, status: "Employee" },
    { year: 2019, status: "Job seeker" }
  ]);
  assert.equal(activity.employer, "Synthetic Studio");
  assert.equal(activity.from, "2018-01-01");
  assert.equal(activity.to, "2018-03-31");
  assert.equal(activity.reportedDays, 55);
  assert.equal(activity.workTime, "Part-time 24/40h-week");
  assert.equal(leave.description, "Training leave");
  assert.equal(leave.from, "2018-09-01");
  assert.equal(leave.to, "2018-09-14");
  assert.deepEqual(activity.financialDetails, []);
});

test("the salary and premium layout preserves financial labels and amounts in memory but redacts them in default exports", () => {
  const career = parsePages(financial.pages, financial.filename);
  const activity = career.records.find(record => record.category === "employment");
  const finance = career.records.find(record => record.category === "financial");

  assert.equal(career.source.format, "salary-premium");
  assert.equal(career.source.person, "TAYLOR SYNTHETIC");
  assert.equal(career.source.pages, 13);
  assert.equal(activity.employer, "Synthetic North Ltd");
  assert.equal(activity.reportedDays, 72);
  assert.equal(activity.workTime, "Part-time 32/40h-week");
  assert.equal(finance.employer, "Synthetic North Ltd");
  assert.equal(finance.from, "2024-01-01");
  assert.equal(finance.to, "2024-12-31");
  assert.deepEqual(finance.financialDetails, [
    { label: "SALARY", amount: "EUR 32000.00" },
    { label: "PREMIUM", amount: "EUR 1250.50" },
    { label: "EARLY HOLIDAY PAY", amount: "EUR 300.00" }
  ]);

  const safeJson = career.toJson();
  const safeCsv = career.toCsv();
  assert.doesNotMatch(safeJson, /32000\.00|1250\.50|300\.00/);
  assert.doesNotMatch(safeCsv, /32000\.00|1250\.50|300\.00/);
  assert.match(safeJson, /SALARY/);
  assert.match(safeJson, /REDACTED/);
  assert.match(safeCsv, /SALARY.*REDACTED/);

  assert.match(career.toJson({ includeFinancialValues: true }), /EUR 32000\.00/);
  assert.match(career.toCsv({ includeFinancialValues: true }), /EUR 1250\.50/);
});
