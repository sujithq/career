import type { ExtractedPdfPage, PdfTextItem } from "../../src/ingestion/types";

export function pdfItem(str: string, x: number, y: number, height = 8): PdfTextItem {
  return { str, x, y, height };
}

function annual(year: number, y: number): PdfTextItem[] {
  return [
    pdfItem(String(year), 40, y, 14),
    pdfItem("STATUS:", 147, y + 3.4, 10),
    pdfItem("Employee", 192, y + 3.4, 10)
  ];
}

function header(y: number, counted: boolean, work = false): PdfTextItem[] {
  return [
    pdfItem(counted ? "BETWEEN" : "FROM", 45, y),
    pdfItem(counted ? "AND" : "TO", 102, y),
    ...(counted ? [pdfItem("NUMBER", 159, y)] : []),
    pdfItem("EMPLOYER", 215, y),
    ...(work ? [pdfItem("WORK TIME", 386, y)] : [])
  ];
}

export function parserPages(): ExtractedPdfPage[] {
  return [
    {
      number: 1,
      items: [
        pdfItem("CAREER HISTORY OF ROBIN EXAMPLE", 180, 780, 12),
        pdfItem("Page 1/2", 530, 800),
        ...annual(2018, 740),
        pdfItem("EMPLOYEE", 28, 700),
        pdfItem("ACTIVITY", 45, 675),
        ...header(665, true, true),
        pdfItem("01/01/2018", 45, 650),
        pdfItem("31/03/2018", 102, 650),
        pdfItem("55 days", 157, 650),
        pdfItem("Sample &", 215, 650),
        pdfItem("Company", 215, 640),
        pdfItem("Part-time", 386, 650),
        pdfItem("24/40h-week", 386, 640),
        pdfItem("ADDITIONAL FINANCIAL INFORMATION", 45, 610),
        ...header(595, false),
        pdfItem("01/07/2018", 45, 580),
        pdfItem("30/09/2018", 102, 580),
        pdfItem("Sample & Company", 215, 580),
        pdfItem("ADDITIONAL FINANCIAL INFORMATION", 45, 550),
        ...header(535, false),
        pdfItem("01/07/2018", 45, 520),
        pdfItem("30/09/2018", 102, 520),
        pdfItem("Sample & Company", 215, 520),
        ...annual(2016, 470),
        pdfItem("INACTIVITY OR OTHER:", 147, 450),
        pdfItem("Training leave", 264, 450),
        pdfItem("(illustrative)", 147, 438)
      ]
    },
    {
      number: 2,
      items: [
        pdfItem("CAREER HISTORY OF ROBIN EXAMPLE", 215, 800),
        pdfItem("Page 2/2", 530, 800),
        pdfItem("EMPLOYEE", 28, 750),
        pdfItem("ACTIVITY", 45, 730),
        ...header(720, false),
        pdfItem("Full periode", 159, 714),
        pdfItem("01/08/2016", 45, 705),
        pdfItem("31/08/2016", 102, 705),
        pdfItem("STUDENT WORK -", 215, 705),
        pdfItem("Sample Town Council", 215, 695),
        pdfItem("INACTIVITY OR OTHER", 45, 665),
        pdfItem("FROM", 45, 650),
        pdfItem("TO", 102, 650),
        pdfItem("DESCRIPTION", 215, 650),
        pdfItem("Full period", 159, 644),
        pdfItem("10/08/2016", 45, 635),
        pdfItem("14/08/2016", 102, 635),
        pdfItem("Parental leave", 215, 635),
        pdfItem("(1/5 schedule)", 215, 625)
      ]
    }
  ];
}
