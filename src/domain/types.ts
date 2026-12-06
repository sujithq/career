export const CATEGORY_INFO = {
  employment: { label: "Employment", short: "Work", icon: "briefcase" },
  student: { label: "Student work", short: "Student", icon: "graduate" },
  leave: { label: "Leave & other", short: "Leave", icon: "pause" },
  financial: { label: "Financial info", short: "Financial", icon: "receipt" },
  summary: { label: "Year summaries", short: "Summary", icon: "document" }
} as const;

export const RECORD_CATEGORY_ORDER = [
  "employment",
  "student",
  "leave",
  "financial"
] as const;

export type RecordCategory = (typeof RECORD_CATEGORY_ORDER)[number];
export type Category = RecordCategory | "summary";
export type CareerFormat = "standard" | "salary-premium";
export type DatePrecision = "interval" | "counted";

export interface FinancialDetail {
  label: string;
  amount: string;
}

export interface CareerRecord {
  id: string;
  year: number;
  category: RecordCategory;
  employer: string | null;
  description: string;
  from: string;
  to: string;
  precision: DatePrecision;
  reportedDays: number | null;
  workTime: string | null;
  periodLabel: string | null;
  page: number;
  notes: string[];
  financialDetails?: FinancialDetail[];
}

export interface AnnualSummary {
  year: number;
  status: string;
  page: number;
  flags: string[];
}

export interface CareerSource {
  title: string;
  person: string;
  filename: string;
  publisher: string;
  pages: number;
  isDemo: boolean;
  format?: CareerFormat;
  notes?: string[];
  firstYear?: number;
  lastYear?: number;
}

export interface CareerDataset {
  source: CareerSource;
  years: AnnualSummary[];
  records: CareerRecord[];
}

export interface NormalizedCareerSource extends CareerSource {
  notes: string[];
  firstYear: number;
  lastYear: number;
  format: CareerFormat;
}

export interface NormalizedCareerRecord extends CareerRecord {
  financialDetails: FinancialDetail[];
}

export interface GroupedCareerRecord extends NormalizedCareerRecord {
  occurrences: number;
  sourceIds: string[];
}

export interface EmployerInfo {
  name: string;
  initials: string;
  color: string;
}

export interface DayStats {
  reportedDays: number | null;
  reportedRows: number;
  calendarDays: number | null;
  intervalRows: number;
}

export interface CareerStats {
  calendarYears: number;
  statusYears: number;
  employers: number;
  sourceRows: number;
  uniqueRecords: number;
  summaryOnlyYears: number;
  missingYears: number;
  activityYears: number;
  leaveTypes: number;
  activityDays: DayStats;
  leaveDays: DayStats;
  overlapDays: number | null;
}

export interface YearInfo {
  year: number;
  summary: AnnualSummary | null;
  records: GroupedCareerRecord[];
  missing: boolean;
  summaryOnly: boolean;
  pages: number[];
}

export interface Overlap {
  workId: string;
  leaveId: string;
  from: string;
  to: string;
}
