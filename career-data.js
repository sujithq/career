(function (root) {
  "use strict";

  const DAY = 86400000;
  const ILLNESS = "Incapacity for work due to an illness shorter than 1 year";
  const REDACTED_FINANCIAL_VALUE = "[REDACTED]";
  const categories = {
    employment: { label: "Employment", short: "Work", icon: "briefcase" },
    student: { label: "Student work", short: "Student", icon: "graduate" },
    leave: { label: "Leave & other", short: "Leave", icon: "pause" },
    financial: { label: "Financial info", short: "Financial", icon: "receipt" },
    summary: { label: "Year summaries", short: "Summary", icon: "document" }
  };
  const colors = ["#486b9a", "#74507c", "#b35761", "#59819b", "#397c88", "#62755e", "#7c6594", "#68744c", "#a07636", "#526c9a", "#aa595c", "#5d7394", "#51816a"];

  function dateUtc(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      throw new Error(`Invalid source date: ${iso}`);
    }
    const [year, month, day] = iso.split("-").map(Number);
    const value = Date.UTC(year, month - 1, day);
    if (new Date(value).toISOString().slice(0, 10) !== iso) {
      throw new Error(`Invalid calendar date: ${iso}`);
    }
    return value;
  }

  function calendarDays(from, to) {
    const days = (dateUtc(to) - dateUtc(from)) / DAY + 1;
    if (days < 1) throw new Error(`Reversed source interval: ${from} - ${to}`);
    return days;
  }

  function uniqueCalendarDays(intervals) {
    let days = 0;
    let coveredUntil = -Infinity;
    for (const interval of [...intervals].sort((a, b) => a.from.localeCompare(b.from))) {
      const from = Math.max(dateUtc(interval.from), coveredUntil + DAY);
      const to = dateUtc(interval.to);
      if (from <= to) days += (to - from) / DAY + 1;
      coveredUntil = Math.max(coveredUntil, to);
    }
    return days;
  }

  function recordKey(record) {
    return JSON.stringify([
      record.year, record.category, record.employer, record.description,
      record.from, record.to, record.precision, record.reportedDays,
      record.workTime, record.periodLabel,
      (record.financialDetails || []).map(detail => [detail.label, detail.amount])
    ]);
  }

  function formatDate(iso) {
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit", month: "short", year: "numeric", timeZone: "UTC"
    }).format(dateUtc(iso));
  }

  function formatRange(record) {
    return `${formatDate(record.from)} - ${formatDate(record.to)}`;
  }

  function periodText(record) {
    const days = record.precision === "counted" ? record.reportedDays : calendarDays(record.from, record.to);
    return `${days} ${record.precision === "counted" ? "reported" : "calendar"} ${days === 1 ? "day" : "days"}`;
  }

  function rangeGeometry(record) {
    const start = Date.UTC(record.year, 0, 1);
    const length = Date.UTC(record.year + 1, 0, 1) - start;
    return {
      left: (dateUtc(record.from) - start) / length,
      width: (dateUtc(record.to) + DAY - dateUtc(record.from)) / length
    };
  }

  function matchesYear(summary, query = "") {
    if (!summary) return false;
    const text = [summary.year, summary.status, ...summary.flags].join(" ").toLowerCase();
    return query.trim().toLowerCase().split(/\s+/).every(word => text.includes(word));
  }

  function csvCell(value) {
    let text = value == null ? "" : String(value);
    if (typeof value === "string" && /^\s*[=+\-@]/.test(text)) text = "'" + text;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function create(dataset) {
    if (!dataset || !dataset.source || !Array.isArray(dataset.years) ||
        !dataset.years.length || !Array.isArray(dataset.records)) {
      throw new Error("Career data requires source information, year summaries, and a records array");
    }
    if (dataset.years.some(year => !year || !Array.isArray(year.flags) || year.flags.some(flag => typeof flag !== "string")) ||
        dataset.records.some(record => !record || !Array.isArray(record.notes) || record.notes.some(note => typeof note !== "string")) ||
        (dataset.source.notes !== undefined && (!Array.isArray(dataset.source.notes) || dataset.source.notes.some(note => typeof note !== "string")))) {
      throw new Error("Annual flags and record/source notes must be arrays of text");
    }
    const years = dataset.years.map(year => ({ ...year, flags: [...year.flags] })).sort((a, b) => a.year - b.year);
    const records = dataset.records.map(record => {
      const normalized = { ...record, notes: [...record.notes] };
      if (record.financialDetails !== undefined) {
        normalized.financialDetails = record.financialDetails.map(detail => ({ ...detail }));
      }
      return normalized;
    });
    const source = {
      ...dataset.source,
      firstYear: Math.min(...years.map(year => year.year)),
      lastYear: Math.max(...years.map(year => year.year)),
      notes: [...(dataset.source.notes || [])]
    };
    const ids = new Set();
    const yearNumbers = new Set();
    if (!Number.isInteger(source.pages) || source.pages < 1 ||
        typeof source.filename !== "string" || !source.filename.trim()) {
      throw new Error("The source must include a filename and a valid page count");
    }
    for (const summary of years) {
      if (!Number.isInteger(summary.year) || yearNumbers.has(summary.year) ||
          typeof summary.status !== "string" || !summary.status.trim() || !Number.isInteger(summary.page) ||
          summary.page < 1 || summary.page > source.pages) {
        throw new Error(`Invalid or repeated annual summary: ${summary.year}`);
      }
      yearNumbers.add(summary.year);
    }
    for (const record of records) {
      if (typeof record.id !== "string" || !/^[\w-]+$/.test(record.id) || ids.has(record.id)) {
        throw new Error(`Invalid or repeated source row ID: ${record.id}`);
      }
      ids.add(record.id);
      if (!yearNumbers.has(record.year)) throw new Error(`Missing year summary for ${record.id}`);
      if (!["employment", "student", "leave", "financial"].includes(record.category)) {
        throw new Error(`Unknown category for ${record.id}`);
      }
      if (!Number.isInteger(record.page) || record.page < 1 || record.page > source.pages) {
        throw new Error(`Invalid source page for ${record.id}`);
      }
      if (record.employer !== null && (typeof record.employer !== "string" || !record.employer.trim())) {
        throw new Error(`Invalid employer for ${record.id}`);
      }
      if (typeof record.description !== "string" || !record.description.trim() ||
          (record.workTime !== null && typeof record.workTime !== "string") ||
          !["interval", "counted"].includes(record.precision)) {
        throw new Error(`Invalid description, work time, or date precision for ${record.id}`);
      }
      if (record.financialDetails !== undefined &&
          (!Array.isArray(record.financialDetails) || record.financialDetails.some(detail =>
            !detail || typeof detail.label !== "string" || !detail.label.trim() ||
            typeof detail.amount !== "string" || !detail.amount.trim()))) {
        throw new Error(`Invalid financial details for ${record.id}`);
      }
      const windowDays = calendarDays(record.from, record.to);
      if (Number(record.from.slice(0, 4)) !== record.year || Number(record.to.slice(0, 4)) !== record.year) {
        throw new Error(`Source interval is outside its reporting year: ${record.id}`);
      }
      if (record.precision === "counted" &&
          (!Number.isInteger(record.reportedDays) || record.reportedDays < 1 || record.reportedDays > windowDays)) {
        throw new Error(`Invalid source-reported day count for ${record.id}`);
      }
    }
    const names = Array.from(new Set(records.filter(record => record.employer).map(record => record.employer)));
    const employers = Object.fromEntries(names.map((name, index) => [name, {
      name,
      initials: name.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase(),
      color: colors[index % colors.length]
    }]));

    function groupRecords(items = records) {
      const result = new Map();
      for (const record of items) {
        const key = `${recordKey(record)}|${record.page}`;
        const existing = result.get(key);
        if (existing) {
          existing.occurrences++;
          existing.sourceIds.push(record.id);
        } else {
          result.set(key, { ...record, occurrences: 1, sourceIds: [record.id] });
        }
      }
      return Array.from(result.values());
    }

    function recordTitle(record) {
      if (record.employer) return employers[record.employer].name;
      if (record.description === ILLNESS) return "Incapacity for work";
      if (/^Carensday\b/.test(record.description)) return "Carensday";
      if (/^Leave without pay\b/.test(record.description)) return "Leave without pay";
      return record.description;
    }

    function matchesRecord(record, query = "") {
      const text = [
        record.year, record.employer, recordTitle(record), record.description,
        record.workTime, record.from, record.to, formatRange(record),
        categories[record.category].label, record.reportedDays,
        ...(record.financialDetails || []).map(detail => detail.label), ...record.notes
      ].join(" ").toLowerCase();
      return query.trim().toLowerCase().split(/\s+/).every(word => text.includes(word));
    }

    function getYearInfo(year) {
      const summary = years.find(item => item.year === year) || null;
      const detail = groupRecords(records.filter(item => item.year === year));
      return {
        year, summary, records: detail,
        missing: summary === null,
        summaryOnly: summary !== null && detail.length === 0,
        pages: Array.from(new Set([
          ...(summary ? [summary.page] : []), ...detail.map(item => item.page)
        ])).sort((a, b) => a - b)
      };
    }

    const activity = records.filter(record => ["employment", "student"].includes(record.category));
    const leave = records.filter(record => record.category === "leave");
    const latestActivity = [...activity].sort((a, b) => b.to.localeCompare(a.to) || b.from.localeCompare(a.from))[0] || null;
    const overlaps = [];
    for (const work of activity.filter(record => record.precision === "interval")) {
      for (const absence of leave.filter(record => record.precision === "interval")) {
        if (work.year !== absence.year) continue;
        const from = work.from > absence.from ? work.from : absence.from;
        const to = work.to < absence.to ? work.to : absence.to;
        if (from <= to) overlaps.push({ workId: work.id, leaveId: absence.id, from, to });
      }
    }
    function getOverlapNotes(record) {
      return overlaps.filter(overlap => overlap.workId === record.id || overlap.leaveId === record.id).map(overlap =>
        `The source activity and leave intervals overlap on ${overlap.from === overlap.to ? formatDate(overlap.from) : formatRange(overlap)}. Both source intervals are retained.`
      );
    }

    function dayStats(items) {
      const distinct = Array.from(new Map(items.map(record => [recordKey(record), record])).values());
      const counted = distinct.filter(record => record.precision === "counted");
      const intervals = distinct.filter(record => record.precision === "interval");
      return {
        reportedDays: counted.length ? counted.reduce((sum, record) => sum + record.reportedDays, 0) : null,
        reportedRows: counted.length,
        calendarDays: intervals.length ? uniqueCalendarDays(intervals) : null,
        intervalRows: intervals.length
      };
    }

    function getStats() {
      const calendarYears = source.lastYear - source.firstYear + 1;
      const activityDays = dayStats(activity);
      const leaveDays = dayStats(leave);
      return {
        calendarYears,
        statusYears: years.length,
        employers: names.length,
        sourceRows: records.length,
        uniqueRecords: groupRecords().length,
        summaryOnlyYears: years.filter(year => !records.some(record => record.year === year.year)).length,
        missingYears: calendarYears - years.length,
        activityYears: new Set(activity.map(record => record.year)).size,
        leaveTypes: new Set(leave.map(record => record.description)).size,
        activityDays,
        leaveDays,
        overlapDays: activityDays.intervalRows && leaveDays.intervalRows ? uniqueCalendarDays(overlaps) : null
      };
    }

    source.notes.push(
      "Annual status alone does not establish uninterrupted employment, activity dates, or a named employer.",
      "Hatched BETWEEN / AND bands show reporting windows with source-reported day counts, not continuous activity. Exact days are unspecified.",
      "Calendar-day counts are inclusive calculations of supplied intervals, not worked days, pension-credit days, or career tenure.",
      "Identical detail rows are grouped into cards with repetition counts. Every original row remains in CSV and JSON exports.",
      "Financial-information rows are not separate employment intervals. Monetary values, if supplied, remain only in this browser session and are redacted from ordinary exports."
    );
    source.notes.push("Day tiles use the full extract. Reported days sum distinct counted rows, including student work or any leave/other description; different rows may cover the same days. Calendar coverage merges overlapping FROM / TO dates within each category, includes weekends, and excludes counted windows and undated annual flags. Identical rows are counted once even across pages. Activity/leave overlaps are retained, not subtracted. These separate totals must not be added together or interpreted as exact worked/not-worked days.");
    const missingYears = [];
    for (let year = source.firstYear; year <= source.lastYear; year++) {
      if (!yearNumbers.has(year)) missingYears.push(year);
    }
    if (missingYears.length) source.notes.push(`Years not listed in this extract: ${missingYears.join(", ")}. Missing source years are not evidence of unemployment or career breaks.`);
    if (overlaps.length) source.notes.push("Some supplied activity and leave intervals overlap. Both dates are retained; nothing is automatically corrected or subtracted.");
    if (latestActivity) source.notes.push(`The latest detailed activity ends on ${formatDate(latestActivity.to)}. Activity after that date is not established by this extract.`);

    function toCsv(options = {}) {
      const includeFinancialValues = options.includeFinancialValues === true;
      const header = [
        "Row type", "Year", "Status", "Category", "Employer (source wording)",
        "Description (source wording)", "From / Between", "To / And",
        "Source-reported days", "Work time (source wording)", "Date precision",
        "Period label (source wording)", "PDF page", "Source row ID",
        "Annual inactivity / other", "Financial fields",
        "Notes"
      ];
      const sourceDate = iso => iso.split("-").reverse().join("/");
      const rows = [];
      for (const summary of years) {
        rows.push([
          "Annual summary", summary.year, summary.status, "Year summary", "", "Annual status",
          "", "", "", "", "Year only", "", summary.page, `summary-${summary.year}`, summary.flags.join(" | "), ""
        ]);
        for (const record of records.filter(record => record.year === summary.year)) {
          rows.push([
            "Detail", record.year, summary.status, categories[record.category].label,
            record.employer, record.description, sourceDate(record.from), sourceDate(record.to),
            record.reportedDays, record.workTime,
            record.precision === "counted" ? "BETWEEN / AND: reporting window" : "FROM / TO: interval",
            record.periodLabel, record.page, record.id, "",
            (record.financialDetails || []).map(detail =>
              `${detail.label}: ${includeFinancialValues ? detail.amount : REDACTED_FINANCIAL_VALUE}`
            ).join(" | "),
            record.notes.join(" | ")
          ]);
        }
      }
      return [header, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n");
    }

    function toJson(options = {}) {
      const includeFinancialValues = options.includeFinancialValues === true;
      return JSON.stringify({
        source,
        years,
        records: records.map(record => {
          const exported = { ...record };
          if (record.financialDetails !== undefined) {
            exported.financialDetails = record.financialDetails.map(detail => ({
              label: detail.label,
              amount: includeFinancialValues ? detail.amount : REDACTED_FINANCIAL_VALUE
            }));
          }
          return exported;
        })
      }, null, 2);
    }

    return {
      source, categories, employers, years, records, ILLNESS, latestActivity,
      dateUtc, calendarDays, formatDate, formatRange, periodText, rangeGeometry,
      groupRecords, recordTitle, matchesRecord, matchesYear, getYearInfo,
      getStats, getOverlapNotes, toCsv,
      toJson
    };
  }

  const api = { create, dateUtc, calendarDays, categories, REDACTED_FINANCIAL_VALUE };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CareerData = api;
})(globalThis);
