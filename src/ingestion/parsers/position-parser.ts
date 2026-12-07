import type {
  AnnualSummary,
  CareerDataset,
  CareerFormat,
  CareerRecord,
  DatePrecision,
  DescriptionKey,
  PdfLanguage,
  RecordCategory
} from "../../domain/types";
import {
  matchMappedValue,
  normalizeTerm,
  PDF_LANGUAGE_PROFILES,
  type PdfLanguageProfile
} from "../language-profiles";
import type { ExtractedPdfPage, PdfCareerParser, PdfTextItem } from "../types";

const DATE_PATTERN = /^\d{2}\/\d{2}\/\d{4}$/;
const PAGE_MARKER_PATTERN = /^\p{L}+\s+\d+\s*\/\s*\d+$/u;
const PAGE_HEADER_MIN_CENTER = 780;

interface TextLine {
  page: number;
  text: string;
  items: PdfTextItem[];
  center: number;
}

interface TableColumn {
  key: string;
  x: number;
}

interface FinancialColumn extends TableColumn {
  canonicalKey: string;
  label: string;
}

interface FinancialContinuation {
  columnKey: string;
  text: string;
}

interface CareerTable {
  page: number;
  year: number;
  category: RecordCategory;
  precision: DatePrecision;
  columns: TableColumn[];
  financialColumns: FinancialColumn[];
  financialContinuations: FinancialContinuation[];
  fields: Map<string, string[]>;
}

interface AnnualFlags {
  year: number;
  text: string[];
}

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function sentenceCase(text: string): string {
  const lower = text.toLocaleLowerCase();
  return lower ? lower[0]!.toLocaleUpperCase() + lower.slice(1) : lower;
}

function parserError(message: string, code: string): Error {
  const error = new Error(`${message} [${code}]`) as Error & {
    diagnosticCode?: string;
  };
  error.diagnosticCode = code;
  return error;
}

function linesFor(page: ExtractedPdfPage): TextLine[] {
  const lines: Array<{
    center: number;
    height: number;
    items: PdfTextItem[];
  }> = [];
  const items = page.items.filter(
    (item) =>
      item.str.trim() &&
      !(
        PAGE_MARKER_PATTERN.test(item.str.trim()) &&
        item.y + item.height / 2 > PAGE_HEADER_MIN_CENTER
      )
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
      center: line.center,
      items: lineItems,
      text: clean(lineItems.map((item) => item.str).join(" "))
    };
  });
}

function columnPosition(items: PdfTextItem[], label: string): number | undefined {
  const normalizedLabel = normalizeTerm(label);
  const exact = items.find((item) => normalizeTerm(item.str) === normalizedLabel);
  if (exact) return exact.x;

  for (let start = 0; start < items.length; start++) {
    let value = "";
    for (let end = start; end < items.length; end++) {
      value = normalizeTerm(`${value} ${items[end]?.str ?? ""}`);
      if (value === normalizedLabel) return items[start]?.x;
      if (!normalizedLabel.startsWith(value)) break;
    }
  }
  return undefined;
}

function repeatedTopPageText(pages: ExtractedPdfPage[]): Set<string> {
  const pageNumbers = new Map<string, Set<number>>();

  for (const page of pages) {
    for (const line of linesFor(page)) {
      if (line.center <= PAGE_HEADER_MIN_CENTER || line.items.length !== 1) continue;
      const text = normalizeTerm(line.text);
      if (!text || /^\d{4}$/.test(text)) continue;
      const occurrences = pageNumbers.get(text) ?? new Set<number>();
      occurrences.add(page.number);
      pageNumbers.set(text, occurrences);
    }
  }

  return new Set(
    [...pageNumbers]
      .filter(([, occurrences]) => occurrences.size >= 2)
      .map(([text]) => text)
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

function termMatches(item: PdfTextItem, term: string): boolean {
  return normalizeTerm(item.str) === normalizeTerm(term);
}

function mappedDescriptions(
  text: string,
  profile: PdfLanguageProfile
): DescriptionKey[] {
  return profile.descriptions
    .filter(({ pattern }) => pattern.test(text))
    .map(({ key }) => key);
}

function uniqueMappedDescriptions(
  text: string,
  profile: PdfLanguageProfile
): DescriptionKey[] {
  const keys = mappedDescriptions(text, profile);
  return keys.length > 0 ? Array.from(new Set(keys)) : ["unknown"];
}

function profileAllowedHeader(item: PdfTextItem, profile: PdfLanguageProfile): boolean {
  const terms = [
    profile.from,
    profile.to,
    profile.between,
    profile.and,
    profile.number,
    profile.employer,
    profile.description,
    profile.workTime,
    ...profile.financialHeaders.flatMap((header) => header.aliases)
  ];
  const normalized = normalizeTerm(item.str);
  return terms.some(
    (term) =>
      normalizeTerm(term) === normalized ||
      normalizeTerm(term).split(" ").includes(normalized) ||
      normalized
        .split(" ")
        .every((part) => normalizeTerm(term).split(" ").includes(part))
  );
}

function parsePages(
  pages: ExtractedPdfPage[],
  filename: string,
  format: CareerFormat,
  profile: PdfLanguageProfile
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
  const repeatedPageHeaders = repeatedTopPageText(pages);

  const finishFlags = () => {
    if (!annualFlags) return;
    const summary = summaries.get(annualFlags.year);
    if (!summary) return;
    const flags = clean(annualFlags.text.join(" ")).split(/,\s*/).filter(Boolean);
    summary.flags = Array.from(new Set([...summary.flags, ...flags]));
    summary.flagKeys = summary.flags.map((flag) =>
      uniqueMappedDescriptions(flag, profile)
    );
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
      const missing = [
        !DATE_PATTERN.test(fromText) ? "from" : null,
        !DATE_PATTERN.test(toText) ? "to" : null,
        !body ? "body" : null
      ].filter(Boolean);
      const error = parserError(
        "a career row has missing or unrecognised date/description fields; no partial timeline was imported",
        `row-missing-${missing.join("-")}`
      );
      throw error;
    }

    const toIso = (value: string) => value.split("/").reverse().join("-");
    let rowCategory = table.category;
    let employer = rowCategory === "leave" ? null : body;
    let description =
      rowCategory === "leave"
        ? body
        : rowCategory === "financial"
          ? sentenceCase(profile.financialSection)
          : sentenceCase(profile.activitySection);
    let descriptionKeys: DescriptionKey[];

    if (rowCategory === "employment" && profile.studentMarker.test(body)) {
      rowCategory = "student";
      employer = clean(body.replace(profile.studentMarker, ""));
      description = body.match(profile.studentMarker)?.[0].trim() ?? "Student work";
      descriptionKeys = ["studentWork"];
      if (!employer) fail("the student-work employer is missing");
    } else if (rowCategory === "employment") {
      descriptionKeys = ["activity"];
    } else if (rowCategory === "financial") {
      descriptionKeys = ["additionalFinancialInformation"];
    } else {
      descriptionKeys = uniqueMappedDescriptions(description, profile);
    }

    const count = profile.dayPattern.exec(period);
    if (table.precision === "counted" && !count) {
      throw parserError(
        "the reporting-window day count is missing or unrecognised",
        "row-count-missing"
      );
    }
    if (table.precision === "interval" && rowCategory !== "financial" && !period) {
      throw parserError("the interval's period label is missing", "row-period-missing");
    }

    const financialDetails = table.financialColumns.flatMap((column) => {
      const amount = fields[column.key];
      return amount
        ? [
            {
              key: column.canonicalKey as
                | "salary"
                | "premium"
                | "benefitsInKind"
                | "earlyHolidayPay"
                | "other",
              label: column.label,
              amount
            }
          ]
        : [];
    });
    const workTimeKey = matchMappedValue(workTime, profile.workTimes) ?? "unknown";
    const workTimeRatio =
      /\d+\s*\/\s*\d+/.exec(workTime)?.[0]?.replace(/\s+/g, "") ?? null;
    const periodLabelKey = profile.fullPeriod.test(period) ? "fullPeriod" : "unknown";
    const prefix =
      rowCategory === "employment"
        ? "work"
        : rowCategory === "student"
          ? "student"
          : rowCategory;
    const key = `${table.year}-${prefix}`;
    const ordinal = (counters.get(key) ?? 0) + 1;
    counters.set(key, ordinal);
    records.push({
      id: `${key}-${ordinal}`,
      year: table.year,
      category: rowCategory,
      employer,
      description,
      descriptionKey: descriptionKeys[0] ?? "unknown",
      descriptionKeys,
      from: toIso(fromText),
      to: toIso(toText),
      precision: table.precision,
      reportedDays: table.precision === "counted" ? Number(count?.[1]) : null,
      workTime: workTime || null,
      workTimeKey,
      workTimeRatio,
      periodLabel: table.precision === "interval" && period ? period : null,
      periodLabelKey:
        table.precision === "interval" && period ? periodLabelKey : "unknown",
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
    });
    table = null;
  };

  for (const page of pages) {
    for (const line of linesFor(page)) {
      dateTokens += (line.text.match(/\d{2}\/\d{2}\/\d{4}/g) ?? []).length;
      const exactTitle =
        line.items.length === 1 ? profile.titleFromLine(line.text) : null;
      const titleWords = line.text.trim().split(/\s+/);
      const repeatedPageHeader =
        line.items.length === 1 &&
        line.center > PAGE_HEADER_MIN_CENTER &&
        (line.items[0]?.height ?? 0) < 11 &&
        repeatedPageHeaders.has(normalizeTerm(line.text));
      const title =
        exactTitle ??
        (!repeatedPageHeader &&
        line.items.length === 1 &&
        (line.items[0]?.height ?? 0) >= 11 &&
        line.center > 720 &&
        titleWords.length >= 3
          ? titleWords.slice(-2).join(" ")
          : null);
      if (title) {
        if (person && person.toLocaleLowerCase() !== title.toLocaleLowerCase()) {
          throw new Error("The PDF contains different career-owner names");
        }
        person = title;
        continue;
      }

      const yearItem = line.items.find((item) => /^\d{4}$/.test(item.str.trim()));
      const statusLabel = line.items.find(
        (item) =>
          termMatches(item, profile.statusLabel) ||
          normalizeTerm(item.str).replace(/\s*:\s*.*$/, "") ===
            normalizeTerm(profile.statusLabel)
      );
      if (yearItem && statusLabel) {
        const labelLength = profile.statusLabel.length;
        const combinedStatus = statusLabel.str
          .slice(labelLength)
          .replace(/^\s*:\s*/, "")
          .trim();
        const statusItem = line.items
          .filter((item) => item !== yearItem && item !== statusLabel)
          .sort((left, right) => left.x - right.x)[0];
        const status = combinedStatus || (statusItem ? clean(statusItem.str) : "");
        if (!status) {
          throw new Error(`PDF page ${line.page}: the annual status value is missing`);
        }
        finishTable();
        finishFlags();
        currentYear = Number(yearItem.str);
        category = null;
        const existing = summaries.get(currentYear);
        if (existing && existing.status !== status) {
          throw new Error(`Conflicting annual statuses for ${currentYear}`);
        }
        if (!existing) {
          summaries.set(currentYear, {
            year: currentYear,
            status,
            statusKey: profile.status[normalizeTerm(status)] ?? "unknown",
            page: line.page,
            flags: [],
            flagKeys: []
          });
        }
        continue;
      }

      const normalizedLine = normalizeTerm(line.text);
      const normalizedInactivity = normalizeTerm(profile.inactivitySection);
      const annualFlagPrefix = `${normalizedInactivity}:`;
      if (normalizedLine.startsWith(annualFlagPrefix) && currentYear !== null) {
        finishFlags();
        const colon = line.text.indexOf(":");
        annualFlags = {
          year: currentYear,
          text: [colon >= 0 ? line.text.slice(colon + 1).trim() : ""]
        };
        continue;
      }

      const section = [
        [profile.activitySection, "employment"],
        [profile.inactivitySection, "leave"],
        [profile.financialSection, "financial"]
      ] as const;
      const sectionHit = section.find(
        ([label]) => normalizedLine === normalizeTerm(label)
      );
      if (normalizedLine === normalizeTerm(profile.employeeSection)) {
        finishTable();
        finishFlags();
        category = null;
        continue;
      }
      if (sectionHit) {
        finishTable();
        finishFlags();
        category = sectionHit[1];
        continue;
      }
      if (repeatedPageHeader) continue;

      const intervalFrom = line.items.find((item) => termMatches(item, profile.from));
      const countedFrom = line.items.find((item) => termMatches(item, profile.between));
      const from = countedFrom ?? intervalFrom;
      const to =
        from === countedFrom
          ? line.items.find((item) => termMatches(item, profile.and))
          : line.items.find((item) => termMatches(item, profile.to));
      const body = line.items.find(
        (item) =>
          termMatches(item, profile.employer) || termMatches(item, profile.description)
      );
      if (from && to && body) {
        finishTable();
        finishFlags();
        if (currentYear === null || category === null) {
          throw parserError(
            `PDF page ${line.page}: an unsupported career table was found`,
            currentYear === null ? "table-year-missing" : "table-category-missing"
          );
        }

        const number = line.items.find((item) => termMatches(item, profile.number));
        const work = line.items.find((item) => termMatches(item, profile.workTime));
        const financialColumns: FinancialColumn[] = [];
        const financialContinuations: FinancialContinuation[] = [];
        for (const financialHeader of profile.financialHeaders) {
          const aliases = [...financialHeader.aliases].sort(
            (left, right) => right.length - left.length
          );
          let matched = false;
          for (const alias of aliases) {
            const x = columnPosition(line.items, alias);
            if (x === undefined) continue;
            const key = `financial-${financialHeader.key}`;
            const fullAlias = aliases.find((candidate) =>
              normalizeTerm(candidate).startsWith(`${normalizeTerm(alias)} `)
            );
            financialColumns.push({
              key,
              canonicalKey: financialHeader.key,
              label: fullAlias ?? alias,
              x
            });
            if (fullAlias && normalizeTerm(fullAlias) !== normalizeTerm(alias)) {
              financialContinuations.push({
                columnKey: key,
                text: normalizeTerm(fullAlias).slice(normalizeTerm(alias).length).trim()
              });
            }
            matched = true;
            break;
          }
          if (matched) continue;
          for (const alias of aliases) {
            const normalizedAlias = normalizeTerm(alias);
            const partial = line.items.find((item) => {
              const normalizedItem = normalizeTerm(item.str);
              return (
                normalizedAlias.length > normalizedItem.length &&
                normalizedAlias.startsWith(`${normalizedItem} `)
              );
            });
            if (!partial) continue;
            const key = `financial-${financialHeader.key}`;
            financialColumns.push({
              key,
              canonicalKey: financialHeader.key,
              label: alias,
              x: partial.x
            });
            financialContinuations.push({
              columnKey: key,
              text: normalizedAlias.slice(normalizeTerm(partial.str).length).trim()
            });
            break;
          }
        }

        if (financialColumns.length > 0 && format !== "salary-premium") {
          throw new Error(
            `PDF page ${line.page}: financial columns require the salary/premium parser`
          );
        }

        const counted = from === countedFrom;
        const expectedBody =
          category === "leave" ? profile.description : profile.employer;
        if (!termMatches(body, expectedBody)) {
          throw new Error(
            `PDF page ${line.page}: unsupported career table labels were found; no partial timeline was imported`
          );
        }
        const allKnown = line.items.every((item) =>
          profileAllowedHeader(item, profile)
        );
        if (format !== "salary-premium" && !allKnown) {
          throw new Error(
            `PDF page ${line.page}: unsupported table columns were found; no partial timeline was imported`
          );
        }
        if (format === "salary-premium") {
          for (const [index, item] of line.items.entries()) {
            if (
              profileAllowedHeader(item, profile) ||
              financialContinuations.some((continuation) =>
                normalizeTerm(item.str).startsWith(
                  normalizeTerm(continuation.text.split(" ")[0] ?? "")
                )
              )
            ) {
              continue;
            }
            financialColumns.push({
              key: `financial-other-${index}`,
              canonicalKey: "other",
              label: clean(item.str),
              x: item.x
            });
          }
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
          financialContinuations,
          fields: new Map(columns.map((column) => [column.key, []]))
        };
        continue;
      }

      if (table) {
        const continuation = table.financialContinuations.find(
          (candidate) =>
            normalizeTerm(line.text) === candidate.text && line.items.length <= 2
        );
        if (continuation) continue;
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
      "No readable supported mycareer.be career history was found. Scanned PDFs and other document formats are not supported"
    );
  }
  if (dateTokens !== records.length * 2) {
    throw new Error(
      "Some dated fields could not be mapped. No partial timeline was imported"
    );
  }

  return {
    source: {
      title: `${sentenceCase(profile.language)} career history of ${person}`,
      person,
      filename,
      publisher: "mycareer.be format",
      pages: pages.length,
      isDemo: false,
      format,
      language: profile.language,
      notes: []
    },
    years: Array.from(summaries.values()),
    records
  };
}

export class PositionPdfParser implements PdfCareerParser {
  private readonly profile: PdfLanguageProfile;

  constructor(
    readonly language: PdfLanguage,
    readonly format: CareerFormat
  ) {
    this.profile = PDF_LANGUAGE_PROFILES[language];
  }

  parse(pages: ExtractedPdfPage[], filename: string): CareerDataset {
    return parsePages(pages, filename, this.format, this.profile);
  }
}

export function createPdfParser(
  language: PdfLanguage,
  format: CareerFormat
): PdfCareerParser {
  return new PositionPdfParser(language, format);
}

export class StandardPdfParser extends PositionPdfParser {
  constructor(language: PdfLanguage = "en") {
    super(language, "standard");
  }
}

export class SalaryPremiumPdfParser extends PositionPdfParser {
  constructor(language: PdfLanguage = "en") {
    super(language, "salary-premium");
  }
}
