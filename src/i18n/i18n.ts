import type {
  AnnualStatusKey,
  DescriptionKey,
  FinancialFieldKey,
  PdfLanguage,
  PeriodLabelKey,
  UiLocale,
  WorkTimeKey
} from "../domain/types";
import {
  loadAllMessageCatalogs,
  loadMessageCatalog,
  messageCatalog
} from "./message-catalog";
import type { TranslationKey } from "./messages";

export const DEFAULT_UI_LOCALE: UiLocale = "en-GB";
export const UI_LOCALES: UiLocale[] = ["en-GB", "nl-BE", "fr-BE", "de-BE"];

if (import.meta.env.MODE === "test") {
  await loadAllMessageCatalogs(UI_LOCALES);
} else {
  await loadMessageCatalog(DEFAULT_UI_LOCALE);
}

const sourceLabels: Record<PdfLanguage, string> = {
  en: "English",
  fr: "Français",
  nl: "Nederlands",
  de: "Deutsch"
};

const htmlLocale: Record<UiLocale, string> = {
  "en-GB": "en-GB",
  "fr-BE": "fr-BE",
  "nl-BE": "nl-BE",
  "de-BE": "de-BE"
};

export function isUiLocale(value: string): value is UiLocale {
  return UI_LOCALES.includes(value as UiLocale);
}

export function formatMessage(
  locale: UiLocale,
  key: TranslationKey,
  values: Record<string, string | number> = {}
): string {
  const template =
    messageCatalog(locale)[key] ?? messageCatalog(DEFAULT_UI_LOCALE)[key];
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    String(values[name] ?? `{${name}}`)
  );
}

export const t = formatMessage;

export function localeLabel(
  locale: UiLocale,
  displayLocale: UiLocale = locale
): string {
  const key = `language.${
    locale === "fr-BE"
      ? "fr"
      : locale === "nl-BE"
        ? "nl"
        : locale === "de-BE"
          ? "de"
          : "en"
  }` as TranslationKey;
  return formatMessage(displayLocale, key);
}

export function sourceLanguageLabel(language: PdfLanguage, locale: UiLocale): string {
  const key = `language.${language}` as TranslationKey;
  return messageCatalog(locale)[key] ?? sourceLabels[language];
}

export function documentLanguage(locale: UiLocale): string {
  return htmlLocale[locale];
}

export function formatNumber(
  value: number,
  locale: UiLocale,
  options?: Intl.NumberFormatOptions
): string {
  return new Intl.NumberFormat(locale, options).format(value);
}

export function formatDate(iso: string, locale: UiLocale): string {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatDateRange(from: string, to: string, locale: UiLocale): string {
  return `${formatDate(from, locale)} – ${formatDate(to, locale)}`;
}

export function categoryLabel(
  category: "employment" | "student" | "leave" | "financial" | "summary",
  locale: UiLocale
): string {
  return t(locale, `category.${category}` as TranslationKey);
}

export function statusLabel(key: AnnualStatusKey, locale: UiLocale): string {
  return t(locale, `status.${key}` as TranslationKey);
}

export function descriptionLabel(key: DescriptionKey, locale: UiLocale): string {
  return t(locale, `description.${key}` as TranslationKey);
}

export function descriptionsLabel(keys: DescriptionKey[], locale: UiLocale): string {
  if (keys.length === 0 || keys.every((key) => key === "unknown")) {
    return t(locale, "description.unknown");
  }
  return Array.from(new Set(keys.filter((key) => key !== "unknown")))
    .map((key) => descriptionLabel(key, locale))
    .concat(keys.includes("unknown") ? [t(locale, "description.unknown")] : [])
    .join(", ");
}

export function workTimeLabel(
  key: WorkTimeKey,
  ratio: string | null,
  locale: UiLocale
): string {
  const base = t(locale, `workTime.${key}` as TranslationKey);
  if (!ratio || key === "fullTime" || key === "unknown") return base;
  return `${base} ${ratio}${t(locale, "workTime.ratioSuffix")}`;
}

export function periodLabel(key: PeriodLabelKey, locale: UiLocale): string {
  return t(locale, `period.${key}` as TranslationKey);
}

export function financialFieldLabel(key: FinancialFieldKey, locale: UiLocale): string {
  return t(locale, `financial.${key}` as TranslationKey);
}

export function parseAmount(
  amount: string
): { currency: string; value: number } | null {
  const currency = /EUR|€/.test(amount)
    ? "EUR"
    : /\bUSD|\$/.test(amount)
      ? "USD"
      : null;
  if (!currency) return null;
  let numeric = amount.replace(/[^\d.,'’\s\u00a0-]/g, "").replace(/['’\s\u00a0]/g, "");
  if (!numeric || !/\d/.test(numeric)) return null;

  const comma = numeric.lastIndexOf(",");
  const dot = numeric.lastIndexOf(".");
  const decimal =
    comma >= 0 && (dot < 0 || comma > dot)
      ? ","
      : dot >= 0 && (comma < 0 || dot > comma)
        ? "."
        : null;
  if (decimal) {
    const trailing = numeric.slice(numeric.lastIndexOf(decimal) + 1);
    if (trailing.length === 2) {
      const grouping = decimal === "," ? "." : ",";
      numeric = numeric.replaceAll(grouping, "").replace(decimal, ".");
    } else {
      numeric = numeric.replace(/[.,]/g, "");
    }
  } else {
    numeric = numeric.replace(/[.,]/g, "");
  }
  const value = Number(numeric);
  return Number.isFinite(value) ? { currency, value } : null;
}

export function formatAmount(
  amount: string,
  _sourceLanguage: PdfLanguage,
  locale: UiLocale
): string {
  const parsed = parseAmount(amount);
  if (!parsed) return formatMessage(locale, "record.financial.redacted");
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: parsed.currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(parsed.value);
}

export function pluralizeUnit(
  count: number,
  singularKey: TranslationKey,
  pluralKey: TranslationKey,
  locale: UiLocale
): string {
  return t(locale, count === 1 ? singularKey : pluralKey);
}

export function applyStaticTranslations(locale: UiLocale): void {
  document.documentElement.lang = documentLanguage(locale);
  document.title = t(locale, "document.title.demo");
  const description = document.querySelector<HTMLMetaElement>(
    'meta[name="description"]'
  );
  if (description) description.content = t(locale, "meta.description");
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifest) {
    manifest.href =
      locale === "en-GB" ? "./site.webmanifest" : `./site.${locale}.webmanifest`;
  }
  const openGraphTitle = document.querySelector<HTMLMetaElement>(
    'meta[property="og:title"]'
  );
  const twitterTitle = document.querySelector<HTMLMetaElement>(
    'meta[name="twitter:title"]'
  );
  const openGraphDescription = document.querySelector<HTMLMetaElement>(
    'meta[property="og:description"]'
  );
  const twitterDescription = document.querySelector<HTMLMetaElement>(
    'meta[name="twitter:description"]'
  );
  if (openGraphTitle) {
    openGraphTitle.content = t(locale, "meta.title");
  }
  if (twitterTitle) {
    twitterTitle.content = t(locale, "meta.title");
  }
  if (openGraphDescription) {
    openGraphDescription.content = t(locale, "meta.description");
  }
  if (twitterDescription) {
    twitterDescription.content = t(locale, "meta.description");
  }
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((element) => {
    const key = element.dataset.i18n as TranslationKey | undefined;
    if (key) element.textContent = t(locale, key);
  });
  document
    .querySelectorAll<HTMLElement>("[data-i18n-placeholder]")
    .forEach((element) => {
      const key = element.dataset.i18nPlaceholder as TranslationKey | undefined;
      if (key) element.setAttribute("placeholder", t(locale, key));
    });
  document
    .querySelectorAll<HTMLElement>("[data-i18n-aria-label]")
    .forEach((element) => {
      const key = element.dataset.i18nAriaLabel as TranslationKey | undefined;
      if (key) element.setAttribute("aria-label", t(locale, key));
    });
}

export function localizedSourceNotes(
  model: {
    source: {
      isDemo: boolean;
      firstYear: number;
      lastYear: number;
    };
    records: Array<{ financialDetails: unknown[] }>;
    years: Array<{ year: number }>;
  },
  locale: UiLocale,
  latestDate?: string | null,
  hasOverlaps = false
): string[] {
  const notes = [
    t(locale, "note.annualStatus"),
    t(locale, "note.countedWindows"),
    t(locale, "note.calendar"),
    t(locale, "note.duplicates"),
    t(locale, "note.financial"),
    t(locale, "note.dayTiles")
  ];
  const yearNumbers = new Set(model.years.map((year) => year.year));
  const missing = [];
  for (let year = model.source.firstYear; year <= model.source.lastYear; year++) {
    if (!yearNumbers.has(year)) missing.push(year);
  }
  if (missing.length) {
    notes.push(t(locale, "note.missingYears", { years: missing.join(", ") }));
  }
  if (latestDate) {
    notes.push(t(locale, "note.latest", { date: formatDate(latestDate, locale) }));
  }
  if (hasOverlaps) {
    notes.push(t(locale, "note.overlaps"));
  }
  return notes;
}
