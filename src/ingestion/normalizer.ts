import type { CareerDataset } from "../domain/types";

function cleanText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeCareerDataset(dataset: CareerDataset): CareerDataset {
  return {
    source: {
      ...dataset.source,
      title: cleanText(dataset.source.title),
      person: cleanText(dataset.source.person),
      filename: cleanText(dataset.source.filename),
      publisher: cleanText(dataset.source.publisher),
      language: dataset.source.language,
      notes: (dataset.source.notes ?? []).map(cleanText)
    },
    years: dataset.years.map((year) => ({
      ...year,
      status: cleanText(year.status),
      flags: year.flags.map(cleanText)
    })),
    records: dataset.records.map((record) => ({
      ...record,
      employer: record.employer === null ? null : cleanText(record.employer),
      description: cleanText(record.description),
      descriptionKeys: record.descriptionKeys ? [...record.descriptionKeys] : undefined,
      workTime: record.workTime === null ? null : cleanText(record.workTime),
      periodLabel: record.periodLabel === null ? null : cleanText(record.periodLabel),
      notes: record.notes.map(cleanText),
      financialDetails: record.financialDetails?.map((detail) => ({
        key: detail.key,
        label: cleanText(detail.label),
        amount: cleanText(detail.amount)
      }))
    }))
  };
}
