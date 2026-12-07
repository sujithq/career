import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { assertPdfPageCount, assertPdfSize } from "./pdf-limits";
import { PDFJS_SECURITY_OPTIONS } from "./pdf-security";
import type { ExtractedPdfDocument, PdfProgressHandler, PdfReader } from "./types";

export class BrowserPdfReader implements PdfReader {
  async read(
    file: File,
    onProgress: PdfProgressHandler = () => undefined
  ): Promise<ExtractedPdfDocument> {
    assertPdfSize(file.size);
    onProgress({
      message: "Reading the selected PDF",
      code: "reading",
      current: 0,
      total: 0
    });

    const header = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
    if (!new TextDecoder().decode(header).includes("%PDF-")) {
      throw new Error("The selected file does not contain a PDF header");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());

    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const options: Parameters<typeof pdfjs.getDocument>[0] & {
      isEvalSupported: false;
    } = {
      data: bytes,
      ...PDFJS_SECURITY_OPTIONS,
      cMapUrl: new URL("pdfjs/cmaps/", document.baseURI).href,
      cMapPacked: true,
      standardFontDataUrl: new URL("pdfjs/standard_fonts/", document.baseURI).href,
      wasmUrl: new URL("pdfjs/wasm/", document.baseURI).href
    };
    const task = pdfjs.getDocument(options);

    try {
      const pdf = await task.promise;
      assertPdfPageCount(pdf.numPages);
      const pages = [];
      for (let number = 1; number <= pdf.numPages; number++) {
        onProgress({
          message: `Reading PDF page ${number} of ${pdf.numPages}`,
          code: "page",
          current: number,
          total: pdf.numPages
        });
        const page = await pdf.getPage(number);
        const content = await page.getTextContent();
        pages.push({
          number,
          items: content.items
            .filter(
              (
                item
              ): item is typeof item & {
                str: string;
                transform: number[];
                height: number;
              } => "str" in item
            )
            .map((item) => ({
              str: item.str,
              x: item.transform[4] ?? 0,
              y: item.transform[5] ?? 0,
              height: item.height
            }))
        });
        page.cleanup();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      onProgress({
        message: "Validating every career row",
        code: "validating",
        current: pdf.numPages,
        total: pdf.numPages
      });
      return { filename: file.name, pages };
    } finally {
      await task.destroy();
    }
  }
}
