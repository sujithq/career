import type { CareerModel } from "../domain/career-model";
import { CATEGORY_INFO, type Category } from "../domain/types";

export const ZOOM_WIDTHS = [260, 340, 440] as const;

export interface TimelineState {
  query: string;
  enabled: Set<Category>;
  year: number;
  recordId: string | null;
  zoom: number;
  financialValuesVisible: boolean;
}

export function createTimelineState(model: CareerModel): TimelineState {
  return {
    query: "",
    enabled: new Set(Object.keys(CATEGORY_INFO) as Category[]),
    year: model.source.lastYear,
    recordId:
      model.latestActivity?.year === model.source.lastYear
        ? model.latestActivity.id
        : null,
    zoom: 1,
    financialValuesVisible: false
  };
}
