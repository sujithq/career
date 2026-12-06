import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { ExtractedPdfDocument, PdfProgressHandler, PdfReader } from "./types";

export class BrowserPdfReader implements PdfReader {
  async read(
    file: File,
    onProgress: PdfProgressHandler = () => undefined
  ): Promise<ExtractedPdfDocument> {
    if (file.size === 0) throw new Error("The selected file is empty");
    onProgress({
      message: "Reading the selected PDF",
      current: 0,
      total: 0
    });

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes("%PDF-")) {
      throw new Error("The selected file does not contain a PDF header");
    }

    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const task = pdfjs.getDocument({
      data: bytes,
      disableFontFace: true,
      useSystemFonts: true,
      useWorkerFetch: false,
      stopAtErrors: true,
      cMapUrl: new URL("pdfjs/cmaps/", document.baseURI).href,
      cMapPacked: true,
      standardFontDataUrl: new URL("pdfjs/standard_fonts/", document.baseURI).href,
      wasmUrl: new URL("pdfjs/wasm/", document.baseURI).href
    });

    try {
      const pdf = await task.promise;
      const pages = [];
      for (let number = 1; number <= pdf.numPages; number++) {
        onProgress({
          message: `Reading PDF page ${number} of ${pdf.numPages}`,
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
        current: pdf.numPages,
        total: pdf.numPages
      });
      return { filename: file.name, pages };
    } finally {
      await task.destroy();
    }
  }
}
