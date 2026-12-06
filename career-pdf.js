(function (root) {
  "use strict";

  const core = typeof module === "object" && module.exports ? require("./career-data.js") : root.CareerData;
  const datePattern = /^\d{2}\/\d{2}\/\d{4}$/;
  const clean = text => text.replace(/\s+/g, " ").trim();
  const financialHeaders = ["SALARY", "PREMIUM", "EARLY HOLIDAY PAY"];

  function linesFor(page) {
    const lines = [];
    const items = page.items.filter(item => item.str.trim() && !/^Page\s+\d+\s*\/\s*\d+$/i.test(item.str.trim()));
    for (const item of [...items].sort((a, b) => (b.y + b.height / 2) - (a.y + a.height / 2) || a.x - b.x)) {
      const center = item.y + item.height / 2;
      let line = lines.find(line => Math.abs(line.center - center) <= Math.max(1, Math.min(line.height, item.height) * .35));
      if (!line) {
        line = { center, height: item.height, items: [] };
        lines.push(line);
      }
      line.items.push(item);
    }
    return lines.map(line => {
      line.items.sort((a, b) => a.x - b.x);
      return { ...line, page: page.number, text: clean(line.items.map(item => item.str).join(" ")) };
    });
  }

  function parsePages(pages, filename) {
    const summaries = new Map();
    const records = [];
    const counters = new Map();
    let person = null;
    let currentYear = null;
    let category = null;
    let table = null;
    let annualFlags = null;
    let dateTokens = 0;
    let detectedFormat = "standard";

    function finishFlags() {
      if (!annualFlags) return;
      const summary = summaries.get(annualFlags.year);
      const flags = clean(annualFlags.text.join(" ")).split(/,\s*/).filter(Boolean);
      summary.flags = Array.from(new Set([...summary.flags, ...flags]));
      annualFlags = null;
    }

    function finishTable() {
      if (!table) return;
      const fields = Object.fromEntries(table.fields);
      for (const [key, parts] of Object.entries(fields)) fields[key] = clean(parts.join(" "));
      const fromText = fields.from;
      const toText = fields.to;
      const period = fields.period || "";
      const body = fields.body;
      const workTime = fields.workTime || "";
      const fail = message => { throw new Error(`PDF page ${table.page}, year ${table.year}: ${message}`); };
      if (!datePattern.test(fromText) || !datePattern.test(toText) || !body) {
        fail("a career row has missing or unrecognised date/description fields; no partial timeline was imported");
      }
      const iso = text => text.split("/").reverse().join("-");
      let rowCategory = table.category;
      let employer = rowCategory === "leave" ? null : body;
      let description = rowCategory === "leave" ? body : rowCategory === "financial" ? "Additional financial information" : "Activity";
      if (rowCategory === "employment" && /^STUDENT WORK\s*[-\u2013\u2014:]/i.test(body)) {
        rowCategory = "student";
        employer = clean(body.replace(/^STUDENT WORK\s*[-\u2013\u2014:]?\s*/i, ""));
        description = "STUDENT WORK";
        if (!employer) fail("the student-work employer is missing");
      }
      const count = /^(\d+)\s+days?$/i.exec(period);
      if (table.precision === "counted" && !count) fail("the reporting-window day count is missing or unrecognised");
      if (table.precision === "interval" && rowCategory !== "financial" && !period) fail("the interval's period label is missing");
      const financialDetails = table.financialColumns.flatMap(column => {
        const amount = fields[column.key];
        return amount ? [{ label: column.label, amount }] : [];
      });
      const prefix = rowCategory === "employment" ? "work" : rowCategory;
      const key = `${table.year}-${prefix}`;
      const ordinal = (counters.get(key) || 0) + 1;
      counters.set(key, ordinal);
      records.push({
        id: `${key}-${ordinal}`, year: table.year, category: rowCategory,
        employer, description, from: iso(fromText), to: iso(toText),
        precision: table.precision,
        reportedDays: table.precision === "counted" ? Number(count[1]) : null,
        workTime: workTime || null,
        periodLabel: table.precision === "interval" && period ? period : null,
        page: table.page,
        financialDetails,
        notes: rowCategory === "financial" ? ["The source supplies no financial amount or payment type."] : []
      });
      records[records.length - 1].notes = financialDetails.length ?
        ["Financial values are source wording and remain only in this browser session. Ordinary exports redact them."] :
        rowCategory === "financial" ? ["The source supplies no financial amount or payment type."] : [];
      table = null;
    }

    for (const page of pages) {
      for (const line of linesFor(page)) {
        dateTokens += (line.text.match(/\d{2}\/\d{2}\/\d{4}/g) || []).length;
        const title = /^CAREER HISTORY OF\s+(.+)$/i.exec(line.text);
        if (title) {
          if (person && person.toLowerCase() !== title[1].toLowerCase()) throw new Error("The PDF contains different career-owner names");
          person = title[1];
          continue;
        }
        const annual = /^(\d{4})\s+STATUS:\s+(.+)$/i.exec(line.text);
        if (annual) {
          finishTable();
          finishFlags();
          currentYear = Number(annual[1]);
          category = null;
          const existing = summaries.get(currentYear);
          if (existing && existing.status !== annual[2]) throw new Error(`Conflicting annual statuses for ${currentYear}`);
          if (!existing) summaries.set(currentYear, { year: currentYear, status: annual[2], page: page.number, flags: [] });
          continue;
        }
        const flags = /^INACTIVITY OR OTHER:\s*(.*)$/i.exec(line.text);
        if (flags && currentYear !== null) {
          finishFlags();
          annualFlags = { year: currentYear, text: [flags[1]] };
          continue;
        }
        if (/^(EMPLOYEE|INACTIVITY OR OTHER|ACTIVITY|ADDITIONAL FINANCIAL INFORMATION)$/i.test(line.text)) {
          finishTable();
          finishFlags();
          const section = line.text.toUpperCase();
          category = section === "ACTIVITY" ? "employment" : section === "INACTIVITY OR OTHER" ? "leave" :
            section === "ADDITIONAL FINANCIAL INFORMATION" ? "financial" : null;
          continue;
        }
        const from = line.items.find(item => /^(FROM|BETWEEN)$/i.test(item.str.trim()));
        const to = line.items.find(item => /^(TO|AND)$/i.test(item.str.trim()));
        const body = line.items.find(item => /^(EMPLOYER|DESCRIPTION)$/i.test(item.str.trim()));
        if (from && to && body) {
          finishTable();
          finishFlags();
          if (currentYear === null || !category) throw new Error(`PDF page ${page.number}: an unsupported career table was found`);
          const number = line.items.find(item => /^NUMBER$/i.test(item.str.trim()));
          const work = line.items.find(item => /^WORK(?: TIME)?$/i.test(item.str.trim()));
          const financialColumns = financialHeaders.flatMap(label => {
            const exact = line.items.find(item => item.str.trim().toUpperCase() === label);
            const startWord = line.items.find(item => item.str.trim().toUpperCase() === label.split(" ")[0]);
            return exact || startWord ? [{
              key: `financial-${label.toLowerCase().replace(/\s+/g, "-")}`,
              label,
              x: (exact || startWord).x
            }] : [];
          });
          if (financialColumns.length) detectedFormat = "salary-premium";
          const counted = /^BETWEEN$/i.test(from.str.trim());
          if (to.str.trim().toUpperCase() !== (counted ? "AND" : "TO") ||
              body.str.trim().toUpperCase() !== (category === "leave" ? "DESCRIPTION" : "EMPLOYER")) {
            throw new Error(`PDF page ${page.number}: unsupported career table labels were found; no partial timeline was imported`);
          }
          if (line.items.some(item => !/^(FROM|TO|BETWEEN|AND|NUMBER|EMPLOYER|DESCRIPTION|WORK(?: TIME)?|TIME|PERIOD|SALARY|PREMIUM|EARLY(?: HOLIDAY PAY)?|HOLIDAY|PAY)$/i.test(item.str.trim()))) {
            throw new Error(`PDF page ${page.number}: unsupported table columns were found; no partial timeline was imported`);
          }
          const columns = [
            { key: "from", x: from.x },
            { key: "to", x: to.x },
            { key: "period", x: number ? number.x : (to.x + body.x) / 2 },
            { key: "body", x: body.x },
            ...(work ? [{ key: "workTime", x: work.x }] : []),
            ...financialColumns
          ].sort((a, b) => a.x - b.x);
          const uniqueColumns = columns.filter((column, index) =>
            index === columns.findIndex(candidate => candidate.key === column.key));
          table = {
            page: page.number, year: currentYear, category,
            precision: counted ? "counted" : "interval",
            columns: uniqueColumns,
            financialColumns,
            fields: uniqueColumns.map(column => [column.key, []])
          };
          continue;
        }
        if (table) {
          for (const item of line.items) {
            let column = table.columns[0];
            for (let index = 1; index < table.columns.length; index++) {
              if (item.x >= table.columns[index].x - 5) column = table.columns[index];
            }
            if (column.key === "from" && !table.fields[0][1].length && datePattern.test(item.str.trim())) table.page = page.number;
            table.fields.find(field => field[0] === column.key)[1].push(item.str);
          }
        } else if (annualFlags) {
          annualFlags.text.push(line.text);
        } else if (/\d{2}\/\d{2}\/\d{4}/.test(line.text)) {
          throw new Error(`PDF page ${page.number}: dated text was found outside a supported career table`);
        }
      }
    }
    finishTable();
    finishFlags();
    if (!person || !summaries.size) {
      throw new Error("No readable English mycareer.be career history was found. Scanned PDFs and other document formats are not supported");
    }
    if (dateTokens !== records.length * 2) throw new Error("Some dated fields could not be mapped. No partial timeline was imported");
    return core.create({
      source: {
        title: `Career history of ${person}`, person, filename,
        publisher: "mycareer.be format", pages: pages.length, isDemo: false,
        format: detectedFormat,
        notes: ["Imported from readable PDF text on this device. Names, employers, work-time wording, reported days, and page references are retained; no career continuity or financial amounts are inferred."]
      },
      years: Array.from(summaries.values()), records
    });
  }

  async function readPdf(file, onProgress = () => {}) {
    if (!root.pdfjsLib || !root.pdfjsWorker?.WorkerMessageHandler) {
      throw new Error("The local PDF reader is missing. Keep the vendor folder beside index.html");
    }
    if (!file.size) throw new Error("The selected file is empty");
    onProgress("Reading the selected PDF", 0, 0);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes("%PDF-")) throw new Error("The selected file does not contain a PDF header");
    const base = new URL("vendor/pdfjs/", document.baseURI);
    root.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.js", base).href;
    const task = root.pdfjsLib.getDocument({
      data: bytes, isEvalSupported: false, disableFontFace: true,
      useSystemFonts: true, useWorkerFetch: false, stopAtErrors: true,
      cMapUrl: new URL("cmaps/", base).href, cMapPacked: true,
      standardFontDataUrl: new URL("standard_fonts/", base).href,
      wasmUrl: new URL("wasm/", base).href
    });
    try {
      const pdf = await task.promise;
      const pages = [];
      for (let number = 1; number <= pdf.numPages; number++) {
        onProgress(`Reading PDF page ${number} of ${pdf.numPages}`, number, pdf.numPages);
        const page = await pdf.getPage(number);
        const content = await page.getTextContent();
        pages.push({
          number,
          items: content.items.filter(item => "str" in item).map(item => ({
            str: item.str, x: item.transform[4], y: item.transform[5], height: item.height
          }))
        });
        page.cleanup();
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      onProgress("Validating every career row", pdf.numPages, pdf.numPages);
      return parsePages(pages, file.name);
    } finally {
      await task.destroy();
    }
  }

  const api = { parsePages, readPdf };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CareerPdf = api;
})(globalThis);
