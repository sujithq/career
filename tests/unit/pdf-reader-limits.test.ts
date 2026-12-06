import { describe, expect, it } from "vitest";
import {
  MAX_PDF_BYTES,
  MAX_PDF_PAGES,
  assertPdfPageCount,
  assertPdfSize
} from "../../src/ingestion/pdf-limits";
import { PDFJS_SECURITY_OPTIONS } from "../../src/ingestion/pdf-security";

describe("PDF reader limits", () => {
  it("rejects an oversized file before reading its array buffer", () => {
    expect(() => assertPdfSize(MAX_PDF_BYTES + 1)).toThrow(/too large/i);
    expect(() => assertPdfSize(MAX_PDF_BYTES)).not.toThrow();
  });

  it("rejects documents with too many pages before row extraction", () => {
    expect(() => assertPdfPageCount(MAX_PDF_PAGES + 1)).toThrow(/too many pages/i);
    expect(() => assertPdfPageCount(13)).not.toThrow();
  });

  it("explicitly disables PDF JavaScript evaluation and remote worker fetches", () => {
    expect(PDFJS_SECURITY_OPTIONS).toMatchObject({
      isEvalSupported: false,
      useWorkerFetch: false,
      stopAtErrors: true
    });
  });
});
