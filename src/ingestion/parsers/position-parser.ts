import type {
  AnnualSummary,
  CareerDataset,
  CareerFormat,
  CareerRecord,
  DatePrecision,
  RecordCategory
} from "../../domain/types";
import type { ExtractedPdfPage, PdfCareerParser, PdfTextItem } from "../types";

const DATE_PATTERN = /^\d{2}\/\d{2}\/\d{4}$/;
const FINANCIAL_HEADERS = ["SALARY", "PREMIUM", "EARLY HOLIDAY PAY"] as const;
const ALLOWED_HEADER =
  /^(?:FROM|TO|BETWEEN|AND|NUMBER|EMPLOYER|DESCRIPTION|WORK(?: TIME)?|TIME|PERIOD|SALARY|PREMIUM|EARLY(?: HOLIDAY PAY)?|HOLIDAY|PAY)$/i;

interface TextLine {
  page: number;
  text: string;
  items: PdfTextItem[];
}

interface TableColumn {
  key: string;
  x: number;
}

interface FinancialColumn extends TableColumn {
  label: string;
}

interface CareerTable {
  page: number;
  year: number;
  category: RecordCategory;
  precision: DatePrecision;
  columns: TableColumn[];
  financialColumns: FinancialColumn[];
  consumeEarlyHolidayPayContinuation: boolean;
  fields: Map<string, string[]>;
}

interface AnnualFlags {
  year: number;
  text: string[];
}

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function linesFor(page: ExtractedPdfPage): TextLine[] {
  const lines: Array<{
    center: number;
    height: number;
    items: PdfTextItem[];
  }> = [];
  const items = page.items.filter(
    (item) => item.str.trim() && !/^Page\s+\d+\s*\/\s*\d+$/i.test(item.str.trim())
  );

  for (const item of [...items].sort(
    (left, right) =>
      right.y + right.height / 2 - (left.y + left.height / 2) || left.x - right.x
  )) {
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

  return lines.map((line) => {
    const lineItems = [...line.items].sort((left, right) => left.x - right.x);
    return {
      page: page.number,
      items: lineItems,
      text: clean(lineItems.map((item) => item.str).join(" "))
    };
  });
}

function columnPosition(items: PdfTextItem[], label: string): number | undefined {
  const exact = items.find((item) => clean(item.str).toUpperCase() === label);
  if (exact) return exact.x;

  for (let start = 0; start < items.length; start++) {
    let value = "";
    for (let end = start; end < items.length; end++) {
      value = clean(`${value} ${items[end]?.str ?? ""}`);
      const normalized = value.toUpperCase();
      if (normalized === label) return items[start]?.x;
      if (!label.startsWith(normalized)) break;
    }
  }
  return undefined;
}

function isFinancialHeaderFragment(value: string): boolean {
  const normalized = clean(value).toUpperCase();
  return (
    (normalized.includes("EARLY") && normalized.includes("DAY")) ||
    FINANCIAL_HEADERS.some(
      (header) =>
        header === normalized ||
        header.startsWith(`${normalized} `) ||
        header.endsWith(` ${normalized}`) ||
        header.includes(` ${normalized} `)
    )
  );
}

function uniqueColumns(columns: TableColumn[]): TableColumn[] {
  return columns
    .sort((left, right) => left.x - right.x)
    .filter(
      (column, index) =>
        columns.findIndex((candidate) => candidate.key === column.key) === index
    );
}

function parsePages(
  pages: ExtractedPdfPage[],
  filename: string,
  format: CareerFormat
): CareerDataset {
  const summaries = new Map<number, AnnualSummary>();
  const records: CareerRecord[] = [];
  const counters = new Map<string, number>();
  let person: string | null = null;
  let currentYear: number | null = null;
  let category: RecordCategory | null = null;
  let table: CareerTable | null = null;
  let annualFlags: AnnualFlags | null = null;
  let dateTokens = 0;

  const finishFlags = () => {
    if (!annualFlags) return;
    const summary = summaries.get(annualFlags.year);
    if (!summary) return;
    const flags = clean(annualFlags.text.join(" ")).split(/,\s*/).filter(Boolean);
    summary.flags = Array.from(new Set([...summary.flags, ...flags]));
    annualFlags = null;
  };

  const finishTable = () => {
    if (!table) return;
    const fields = Object.fromEntries(
      [...table.fields].map(([key, parts]) => [key, clean(parts.join(" "))])
    );
    const fromText = fields.from ?? "";
    const toText = fields.to ?? "";
    const period = fields.period ?? "";
    const body = fields.body ?? "";
    const workTime = fields.workTime ?? "";
    const fail = (message: string): never => {
      throw new Error(`PDF page ${table?.page}, year ${table?.year}: ${message}`);
    };

    if (!DATE_PATTERN.test(fromText) || !DATE_PATTERN.test(toText) || !body) {
      fail(
        "a career row has missing or unrecognised date/description fields; no partial timeline was imported"
      );
    }

    const toIso = (value: string) => value.split("/").reverse().join("-");
    let rowCategory = table.category;
    let employer = rowCategory === "leave" ? null : body;
    let description =
      rowCategory === "leave"
        ? body
        : rowCategory === "financial"
          ? "Additional financial information"
          : "Activity";
    if (
      rowCategory === "employment" &&
      /^STUDENT WORK\s*[-\u2013\u2014:]/i.test(body)
    ) {
      rowCategory = "student";
      employer = clean(body.replace(/^STUDENT WORK\s*[-\u2013\u2014:]?\s*/i, ""));
      description = "STUDENT WORK";
      if (!employer) fail("the student-work employer is missing");
    }

    const count = /^(\d+)\s+days?$/i.exec(period);
    if (table.precision === "counted" && !count) {
      fail("the reporting-window day count is missing or unrecognised");
    }
    if (table.precision === "interval" && rowCategory !== "financial" && !period) {
      fail("the interval's period label is missing");
    }

    const financialDetails = table.financialColumns.flatMap((column) => {
      const amount = fields[column.key];
      return amount ? [{ label: column.label, amount }] : [];
    });
    const prefix =
      rowCategory === "employment"
        ? "work"
        : rowCategory === "student"
          ? "student"
          : rowCategory;
    const key = `${table.year}-${prefix}`;
    const ordinal = (counters.get(key) ?? 0) + 1;
    counters.set(key, ordinal);
    const record: CareerRecord = {
      id: `${key}-${ordinal}`,
      year: table.year,
      category: rowCategory,
      employer,
      description,
      from: toIso(fromText),
      to: toIso(toText),
      precision: table.precision,
      reportedDays: table.precision === "counted" ? Number(count?.[1]) : null,
      workTime: workTime || null,
      periodLabel: table.precision === "interval" && period ? period : null,
      page: table.page,
      notes:
        financialDetails.length > 0
          ? [
              "Financial values are source wording and remain only in this browser session. Ordinary exports redact them."
            ]
          : rowCategory === "financial"
            ? ["The source supplies no financial amount or payment type."]
            : [],
      financialDetails
    };
    records.push(record);
    table = null;
  };

  for (const page of pages) {
    for (const line of linesFor(page)) {
      dateTokens += (line.text.match(/\d{2}\/\d{2}\/\d{4}/g) ?? []).length;
      const title = /^CAREER HISTORY OF\s+(.+)$/i.exec(line.text);
      if (title?.[1]) {
        if (person && person.toLowerCase() !== title[1].toLowerCase()) {
          throw new Error("The PDF contains different career-owner names");
        }
        person = title[1];
        continue;
      }

      const annual = /^(\d{4})\s+STATUS:\s+(.+)$/i.exec(line.text);
      if (annual?.[1] && annual[2]) {
        finishTable();
        finishFlags();
        currentYear = Number(annual[1]);
        category = null;
        const existing = summaries.get(currentYear);
        if (existing && existing.status !== annual[2]) {
          throw new Error(`Conflicting annual statuses for ${currentYear}`);
        }
        if (!existing) {
          summaries.set(currentYear, {
            year: currentYear,
            status: annual[2],
            page: line.page,
            flags: []
          });
        }
        continue;
      }

      const flags = /^INACTIVITY OR OTHER:\s*(.*)$/i.exec(line.text);
      if (flags && currentYear !== null) {
        finishFlags();
        annualFlags = { year: currentYear, text: [flags[1] ?? ""] };
        continue;
      }

      if (
        /^(EMPLOYEE|INACTIVITY OR OTHER|ACTIVITY|ADDITIONAL FINANCIAL INFORMATION)$/i.test(
          line.text
        )
      ) {
        finishTable();
        finishFlags();
        const section = line.text.toUpperCase();
        category =
          section === "ACTIVITY"
            ? "employment"
            : section === "INACTIVITY OR OTHER"
              ? "leave"
              : section === "ADDITIONAL FINANCIAL INFORMATION"
                ? "financial"
                : null;
        continue;
      }

      const from = line.items.find((item) => /^(FROM|BETWEEN)$/i.test(item.str.trim()));
      const to = line.items.find((item) => /^(TO|AND)$/i.test(item.str.trim()));
      const body = line.items.find((item) =>
        /^(EMPLOYER|DESCRIPTION)$/i.test(item.str.trim())
      );
      if (from && to && body) {
        finishTable();
        finishFlags();
        if (currentYear === null || category === null) {
          throw new Error(
            `PDF page ${line.page}: an unsupported career table was found`
          );
        }

        const number = line.items.find((item) => /^NUMBER$/i.test(item.str.trim()));
        const work = line.items.find((item) =>
          /^WORK(?: TIME)?$/i.test(item.str.trim())
        );
        const knownFinancialColumns: FinancialColumn[] = FINANCIAL_HEADERS.flatMap(
          (label) => {
            const x = columnPosition(line.items, label);
            if (x === undefined) return [];
            return [
              {
                key: `financial-${label.toLowerCase().replace(/\s+/g, "-")}`,
                label,
                x
              }
            ];
          }
        );
        const additionalFinancialColumns: FinancialColumn[] =
          format === "salary-premium"
            ? line.items.flatMap((item, index) => {
                const label = clean(item.str);
                if (
                  !label ||
                  ALLOWED_HEADER.test(label) ||
                  isFinancialHeaderFragment(label)
                ) {
                  return [];
                }
                return [
                  {
                    key: `financial-extra-${index}`,
                    label,
                    x: item.x
                  }
                ];
              })
            : [];
        const financialColumns = [
          ...knownFinancialColumns,
          ...additionalFinancialColumns
        ];
        const wrappedEarlyHolidayHeader = line.items.find((item) => {
          const text = clean(item.str).toUpperCase();
          return (
            text.includes("EARLY") && text.includes("DAY") && !text.includes("PAY")
          );
        });
        const hasEarlyHolidayPayColumn = financialColumns.some(
          (column) => column.label === "EARLY HOLIDAY PAY"
        );
        const consumeEarlyHolidayPayContinuation =
          format === "salary-premium" &&
          wrappedEarlyHolidayHeader !== undefined &&
          !hasEarlyHolidayPayColumn;
        if (consumeEarlyHolidayPayContinuation) {
          financialColumns.push({
            key: "financial-early-holiday-pay",
            label: "EARLY HOLIDAY PAY",
            x: wrappedEarlyHolidayHeader.x
          });
        }
        if (financialColumns.length > 0 && format !== "salary-premium") {
          throw new Error(
            `PDF page ${line.page}: financial columns require the salary/premium parser`
          );
        }

        const counted = /^BETWEEN$/i.test(from.str.trim());
        if (
          to.str.trim().toUpperCase() !== (counted ? "AND" : "TO") ||
          body.str.trim().toUpperCase() !==
            (category === "leave" ? "DESCRIPTION" : "EMPLOYER")
        ) {
          throw new Error(
            `PDF page ${line.page}: unsupported career table labels were found; no partial timeline was imported`
          );
        }
        if (
          format !== "salary-premium" &&
          line.items.some((item) => !ALLOWED_HEADER.test(item.str.trim()))
        ) {
          throw new Error(
            `PDF page ${line.page}: unsupported table columns were found; no partial timeline was imported`
          );
        }

        const columns = uniqueColumns([
          { key: "from", x: from.x },
          { key: "to", x: to.x },
          {
            key: "period",
            x: number?.x ?? (to.x + body.x) / 2
          },
          { key: "body", x: body.x },
          ...(work ? [{ key: "workTime", x: work.x }] : []),
          ...financialColumns
        ]);
        table = {
          page: line.page,
          year: currentYear,
          category,
          precision: counted ? "counted" : "interval",
          columns,
          financialColumns,
          consumeEarlyHolidayPayContinuation,
          fields: new Map(columns.map((column) => [column.key, []]))
        };
        continue;
      }

      if (table) {
        if (
          table.consumeEarlyHolidayPayContinuation &&
          line.items.length === 1 &&
          /^PAY$/i.test(line.items[0]?.str.trim() ?? "")
        ) {
          table.consumeEarlyHolidayPayContinuation = false;
          continue;
        }
        if (line.items.some((item) => DATE_PATTERN.test(item.str.trim()))) {
          table.consumeEarlyHolidayPayContinuation = false;
        }
        for (const item of line.items) {
          let column = table.columns[0];
          if (!column) continue;
          for (let index = 1; index < table.columns.length; index++) {
            const candidate = table.columns[index];
            if (candidate && item.x >= candidate.x - 5) column = candidate;
          }
          if (
            column.key === "from" &&
            (table.fields.get("from")?.length ?? 0) === 0 &&
            DATE_PATTERN.test(item.str.trim())
          ) {
            table.page = line.page;
          }
          table.fields.get(column.key)?.push(item.str);
        }
      } else if (annualFlags) {
        annualFlags.text.push(line.text);
      } else if (/\d{2}\/\d{2}\/\d{4}/.test(line.text)) {
        throw new Error(
          `PDF page ${line.page}: dated text was found outside a supported career table`
        );
      }
    }
  }

  finishTable();
  finishFlags();
  if (!person || summaries.size === 0) {
    throw new Error(
      "No readable English mycareer.be career history was found. Scanned PDFs and other document formats are not supported"
    );
  }
  if (dateTokens !== records.length * 2) {
    throw new Error(
      "Some dated fields could not be mapped. No partial timeline was imported"
    );
  }

  return {
    source: {
      title: `Career history of ${person}`,
      person,
      filename,
      publisher: "mycareer.be format",
      pages: pages.length,
      isDemo: false,
      format,
      notes: [
        "Imported from readable PDF text on this device. Names, employers, work-time wording, reported days, and page references are retained; no career continuity or unreported financial values are inferred."
      ]
    },
    years: Array.from(summaries.values()),
    records
  };
}

export class PositionPdfParser implements PdfCareerParser {
  constructor(readonly format: CareerFormat) {}

  parse(pages: ExtractedPdfPage[], filename: string): CareerDataset {
    return parsePages(pages, filename, this.format);
  }
}

export class StandardPdfParser extends PositionPdfParser {
  constructor() {
    super("standard");
  }
}

export class SalaryPremiumPdfParser extends PositionPdfParser {
  constructor() {
    super("salary-premium");
  }
}
