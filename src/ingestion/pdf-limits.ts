export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const MAX_PDF_PAGES = 100;

export function assertPdfSize(bytes: number): void {
  if (!Number.isInteger(bytes) || bytes < 1) {
    throw new Error("The selected file is empty");
  }
  if (bytes > MAX_PDF_BYTES) {
    throw new Error(
      `The selected PDF is too large; the limit is ${MAX_PDF_BYTES / (1024 * 1024)} MB`
    );
  }
}

export function assertPdfPageCount(pages: number): void {
  if (!Number.isInteger(pages) || pages < 1) {
    throw new Error("The selected PDF has no readable pages");
  }
  if (pages > MAX_PDF_PAGES) {
    throw new Error(
      `The selected PDF has too many pages; the limit is ${MAX_PDF_PAGES} pages`
    );
  }
}
