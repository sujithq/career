import type { ExtractedPdfPage } from "../../../src/ingestion/types";

function pdfEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function pageStream(page: ExtractedPdfPage): string {
  return page.items
    .map(
      (item) =>
        `BT /F1 ${Math.max(6, item.height)} Tf 1 0 0 1 ${item.x} ${item.y} Tm (${pdfEscape(
          item.str
        )}) Tj ET`
    )
    .join("\n");
}

export function syntheticPdf(pages: ExtractedPdfPage[]): Buffer {
  const fontNumber = pages.length * 2 + 3;
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages
      .map((_, index) => `${3 + index * 2} 0 R`)
      .join(" ")}] >>`
  ];

  for (const [index, page] of pages.entries()) {
    const pageNumber = 3 + index * 2;
    const streamNumber = pageNumber + 1;
    const stream = pageStream(page);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 ${fontNumber} 0 R >> >> /Contents ${streamNumber} 0 R >>`
    );
    objects.push(
      `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`
    );
  }
  objects.push(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
  );

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${
    objects.length + 1
  } /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "ascii");
}
