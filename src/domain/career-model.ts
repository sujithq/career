import {
  calendarDays,
  formatDate,
  formatRange,
  rangeGeometry,
  uniqueCalendarDays
} from "./dates";
import {
  CATEGORY_INFO,
  type CareerDataset,
  type CareerRecord,
  type CareerStats,
  type EmployerInfo,
  type GroupedCareerRecord,
  type NormalizedCareerRecord,
  type NormalizedCareerSource,
  type Overlap,
  type YearInfo
} from "./types";

export const ILLNESS = "Incapacity for work due to an illness shorter than 1 year";

const EMPLOYER_COLORS = [
  "#486b9a",
  "#74507c",
  "#b35761",
  "#59819b",
  "#397c88",
  "#62755e",
  "#7c6594",
  "#68744c",
  "#a07636",
  "#526c9a",
  "#aa595c",
  "#5d7394",
  "#51816a"
];

function recordKey(record: NormalizedCareerRecord): string {
  return JSON.stringify([
    record.year,
    record.category,
    record.employer,
    record.description,
    record.from,
    record.to,
    record.precision,
    record.reportedDays,
    record.workTime,
    record.periodLabel,
    record.financialDetails.map(({ label, amount }) => [label, amount])
  ]);
}

function cloneRecord(record: CareerRecord): NormalizedCareerRecord {
  return {
    ...record,
    notes: [...record.notes],
    financialDetails: (record.financialDetails ?? []).map((detail) => ({
      ...detail
    }))
  };
}

export function validateCareerDataset(dataset: CareerDataset): void {
  if (
    !dataset.source ||
    !Array.isArray(dataset.years) ||
    dataset.years.length === 0 ||
    !Array.isArray(dataset.records)
  ) {
    throw new Error(
      "Career data requires source information, year summaries, and a records array"
    );
  }

  if (
    !Number.isInteger(dataset.source.pages) ||
    dataset.source.pages < 1 ||
    !dataset.source.filename.trim()
  ) {
    throw new Error("The source must include a filename and a valid page count");
  }

  if (
    dataset.years.some(
      (year) =>
        !Array.isArray(year.flags) ||
        year.flags.some((flag) => typeof flag !== "string")
    ) ||
    dataset.records.some(
      (record) =>
        !Array.isArray(record.notes) ||
        record.notes.some((note) => typeof note !== "string")
    ) ||
    (dataset.source.notes !== undefined &&
      (!Array.isArray(dataset.source.notes) ||
        dataset.source.notes.some((note) => typeof note !== "string")))
  ) {
    throw new Error("Annual flags and record/source notes must be arrays of text");
  }

  const yearNumbers = new Set<number>();
  for (const summary of dataset.years) {
    if (
      !Number.isInteger(summary.year) ||
      yearNumbers.has(summary.year) ||
      !summary.status.trim() ||
      !Number.isInteger(summary.page) ||
      summary.page < 1 ||
      summary.page > dataset.source.pages
    ) {
      throw new Error(`Invalid or repeated annual summary: ${summary.year}`);
    }
    yearNumbers.add(summary.year);
  }

  const ids = new Set<string>();
  for (const record of dataset.records) {
    if (!/^[\w-]+$/.test(record.id) || ids.has(record.id)) {
      throw new Error(`Invalid or repeated source row ID: ${record.id}`);
    }
    ids.add(record.id);
    if (!yearNumbers.has(record.year)) {
      throw new Error(`Missing year summary for ${record.id}`);
    }
    if (!["employment", "student", "leave", "financial"].includes(record.category)) {
      throw new Error(`Unknown category for ${record.id}`);
    }
    if (
      !Number.isInteger(record.page) ||
      record.page < 1 ||
      record.page > dataset.source.pages
    ) {
      throw new Error(`Invalid source page for ${record.id}`);
    }
    if (
      record.employer !== null &&
      (typeof record.employer !== "string" || !record.employer.trim())
    ) {
      throw new Error(`Invalid employer for ${record.id}`);
    }
    if (
      !record.description.trim() ||
      (record.workTime !== null && typeof record.workTime !== "string") ||
      !["interval", "counted"].includes(record.precision)
    ) {
      throw new Error(
        `Invalid description, work time, or date precision for ${record.id}`
      );
    }
    if (
      record.financialDetails !== undefined &&
      (!Array.isArray(record.financialDetails) ||
        record.financialDetails.some(
          (detail) =>
            !detail.label.trim() ||
            !detail.amount.trim() ||
            typeof detail.label !== "string" ||
            typeof detail.amount !== "string"
        ))
    ) {
      throw new Error(`Invalid financial details for ${record.id}`);
    }

    const windowDays = calendarDays(record.from, record.to);
    if (
      Number(record.from.slice(0, 4)) !== record.year ||
      Number(record.to.slice(0, 4)) !== record.year
    ) {
      throw new Error(`Source interval is outside its reporting year: ${record.id}`);
    }
    if (
      record.precision === "counted" &&
      (!Number.isInteger(record.reportedDays) ||
        record.reportedDays === null ||
        record.reportedDays < 1 ||
        record.reportedDays > windowDays)
    ) {
      throw new Error(`Invalid source-reported day count for ${record.id}`);
    }
  }
}

export class CareerModel {
  readonly source: NormalizedCareerSource;
  readonly years: CareerDataset["years"];
  readonly records: NormalizedCareerRecord[];
  readonly categories = CATEGORY_INFO;
  readonly employers: Record<string, EmployerInfo>;
  readonly latestActivity: NormalizedCareerRecord | null;
  readonly ILLNESS = ILLNESS;

  private readonly overlaps: Overlap[];

  constructor(dataset: CareerDataset) {
    validateCareerDataset(dataset);

    this.years = dataset.years
      .map((year) => ({ ...year, flags: [...year.flags] }))
      .sort((left, right) => left.year - right.year);
    this.records = dataset.records.map(cloneRecord);
    const firstYear = Math.min(...this.years.map((year) => year.year));
    const lastYear = Math.max(...this.years.map((year) => year.year));
    this.source = {
      ...dataset.source,
      firstYear,
      lastYear,
      format: dataset.source.format ?? "standard",
      notes: [...(dataset.source.notes ?? [])]
    };

    const names = Array.from(
      new Set(
        this.records
          .map((record) => record.employer)
          .filter((name): name is string => name !== null)
      )
    );
    this.employers = Object.create(null) as Record<string, EmployerInfo>;
    names.forEach((name, index) => {
      this.employers[name] = {
        name,
        initials: name
          .split(/\s+/)
          .slice(0, 2)
          .map((word) => word[0] ?? "")
          .join("")
          .toUpperCase(),
        color: EMPLOYER_COLORS[index % EMPLOYER_COLORS.length] ?? "#486b9a"
      };
    });

    const activity = this.records.filter((record) =>
      ["employment", "student"].includes(record.category)
    );
    const leave = this.records.filter((record) => record.category === "leave");
    this.latestActivity =
      [...activity].sort(
        (left, right) =>
          right.to.localeCompare(left.to) || right.from.localeCompare(left.from)
      )[0] ?? null;

    this.overlaps = [];
    for (const work of activity.filter((record) => record.precision === "interval")) {
      for (const absence of leave.filter((record) => record.precision === "interval")) {
        if (work.year !== absence.year) continue;
        const from = work.from > absence.from ? work.from : absence.from;
        const to = work.to < absence.to ? work.to : absence.to;
        if (from <= to) {
          this.overlaps.push({
            workId: work.id,
            leaveId: absence.id,
            from,
            to
          });
        }
      }
    }

    this.source.notes.push(
      "Annual status alone does not establish uninterrupted employment, activity dates, or a named employer.",
      "Hatched BETWEEN / AND bands show reporting windows with source-reported day counts, not continuous activity. Exact days are unspecified.",
      "Calendar-day counts are inclusive calculations of supplied intervals, not worked days, pension-credit days, or career tenure.",
      "Identical detail rows are grouped into cards with repetition counts. Every original row remains in CSV and JSON exports.",
      "Financial-information rows are not separate employment intervals. Monetary values, if supplied, remain only in this browser session and are redacted from ordinary exports."
    );
    this.source.notes.push(
      "Day tiles use the full extract. Reported days sum distinct counted rows, including student work or any leave/other description; different rows may cover the same days. Calendar coverage merges overlapping FROM / TO dates within each category, includes weekends, and excludes counted windows and undated annual flags. Identical rows are counted once even across pages. Activity/leave overlaps are retained, not subtracted. These separate totals must not be added together or interpreted as exact worked/not-worked days."
    );

    const yearNumbers = new Set(this.years.map((year) => year.year));
    const missingYears: number[] = [];
    for (let year = firstYear; year <= lastYear; year++) {
      if (!yearNumbers.has(year)) missingYears.push(year);
    }
    if (missingYears.length) {
      this.source.notes.push(
        `Years not listed in this extract: ${missingYears.join(
          ", "
        )}. Missing source years are not evidence of unemployment or career breaks.`
      );
    }
    if (this.overlaps.length) {
      this.source.notes.push(
        "Some supplied activity and leave intervals overlap. Both dates are retained; nothing is automatically corrected or subtracted."
      );
    }
    if (this.latestActivity) {
      this.source.notes.push(
        `The latest detailed activity ends on ${formatDate(
          this.latestActivity.to
        )}. Activity after that date is not established by this extract.`
      );
    }
  }

  groupRecords(items = this.records): GroupedCareerRecord[] {
    const result = new Map<string, GroupedCareerRecord>();
    for (const record of items) {
      const key = `${recordKey(record)}|${record.page}`;
      const existing = result.get(key);
      if (existing) {
        existing.occurrences += 1;
        existing.sourceIds.push(record.id);
      } else {
        result.set(key, {
          ...record,
          occurrences: 1,
          sourceIds: [record.id]
        });
      }
    }
    return Array.from(result.values());
  }

  recordTitle(record: NormalizedCareerRecord): string {
    if (record.employer)
      return this.employers[record.employer]?.name ?? record.employer;
    if (record.description === ILLNESS) return "Incapacity for work";
    if (/^Carensday\b/.test(record.description)) return "Carensday";
    if (/^Leave without pay\b/.test(record.description)) return "Leave without pay";
    return record.description;
  }

  periodText(record: NormalizedCareerRecord): string {
    const days =
      record.precision === "counted"
        ? record.reportedDays
        : calendarDays(record.from, record.to);
    const safeDays = days ?? 0;
    return `${safeDays} ${
      record.precision === "counted" ? "reported" : "calendar"
    } ${safeDays === 1 ? "day" : "days"}`;
  }

  formatRange(record: NormalizedCareerRecord): string {
    return formatRange(record.from, record.to);
  }

  rangeGeometry(record: NormalizedCareerRecord): {
    left: number;
    width: number;
  } {
    return rangeGeometry(record.year, record.from, record.to);
  }

  matchesYear(summary: CareerDataset["years"][number] | null, query = ""): boolean {
    if (!summary) return false;
    const text = [summary.year, summary.status, ...summary.flags]
      .join(" ")
      .toLowerCase();
    return query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((word) => text.includes(word));
  }

  matchesRecord(record: NormalizedCareerRecord, query = ""): boolean {
    const text = [
      record.year,
      record.employer,
      this.recordTitle(record),
      record.description,
      record.workTime,
      record.from,
      record.to,
      this.formatRange(record),
      CATEGORY_INFO[record.category].label,
      record.reportedDays,
      ...record.financialDetails.map((detail) => detail.label),
      ...record.notes
    ]
      .join(" ")
      .toLowerCase();
    return query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((word) => text.includes(word));
  }

  getYearInfo(year: number): YearInfo {
    const summary = this.years.find((item) => item.year === year) ?? null;
    const records = this.groupRecords(
      this.records.filter((item) => item.year === year)
    );
    return {
      year,
      summary,
      records,
      missing: summary === null,
      summaryOnly: summary !== null && records.length === 0,
      pages: Array.from(
        new Set([
          ...(summary ? [summary.page] : []),
          ...records.map((item) => item.page)
        ])
      ).sort((left, right) => left - right)
    };
  }

  getOverlapNotes(record: NormalizedCareerRecord): string[] {
    return this.overlaps
      .filter(
        (overlap) => overlap.workId === record.id || overlap.leaveId === record.id
      )
      .map(
        (overlap) =>
          `The source activity and leave intervals overlap on ${
            overlap.from === overlap.to
              ? formatDate(overlap.from)
              : formatRange(overlap.from, overlap.to)
          }. Both source intervals are retained.`
      );
  }

  getStats(): CareerStats {
    const calendarYears = this.source.lastYear - this.source.firstYear + 1;
    const activity = this.records.filter((record) =>
      ["employment", "student"].includes(record.category)
    );
    const leave = this.records.filter((record) => record.category === "leave");
    const activityDays = this.dayStats(activity);
    const leaveDays = this.dayStats(leave);

    return {
      calendarYears,
      statusYears: this.years.length,
      employers: Object.keys(this.employers).length,
      sourceRows: this.records.length,
      uniqueRecords: this.groupRecords().length,
      summaryOnlyYears: this.years.filter(
        (year) => !this.records.some((record) => record.year === year.year)
      ).length,
      missingYears: calendarYears - this.years.length,
      activityYears: new Set(activity.map((record) => record.year)).size,
      leaveTypes: new Set(leave.map((record) => record.description)).size,
      activityDays,
      leaveDays,
      overlapDays:
        activityDays.intervalRows && leaveDays.intervalRows
          ? uniqueCalendarDays(this.overlaps)
          : null
    };
  }

  private dayStats(records: NormalizedCareerRecord[]) {
    const distinct = Array.from(
      new Map(records.map((record) => [recordKey(record), record])).values()
    );
    const counted = distinct.filter((record) => record.precision === "counted");
    const intervals = distinct.filter((record) => record.precision === "interval");
    return {
      reportedDays: counted.length
        ? counted.reduce((sum, record) => sum + (record.reportedDays ?? 0), 0)
        : null,
      reportedRows: counted.length,
      calendarDays: intervals.length ? uniqueCalendarDays(intervals) : null,
      intervalRows: intervals.length
    };
  }
}
