import type { CareerModel } from "../domain/career-model";
import type { UiLocale } from "../domain/types";
import { CATEGORY_INFO, type Category } from "../domain/types";
import { DEFAULT_UI_LOCALE } from "../i18n/i18n";

export const ZOOM_WIDTHS = [260, 340, 440] as const;

export interface TimelineState {
  query: string;
  enabled: Set<Category>;
  year: number;
  recordId: string | null;
  zoom: number;
  financialValuesVisible: boolean;
  locale: UiLocale;
}

export function createTimelineState(
  model: CareerModel,
  locale: UiLocale = DEFAULT_UI_LOCALE
): TimelineState {
  return {
    query: "",
    enabled: new Set(Object.keys(CATEGORY_INFO) as Category[]),
    year: model.source.lastYear,
    recordId:
      model.latestActivity?.year === model.source.lastYear
        ? model.latestActivity.id
        : null,
    zoom: 1,
    financialValuesVisible: false,
    locale
  };
}
