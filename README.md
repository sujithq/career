# Career Atlas

A private, offline horizontal timeline viewer for readable English
mycareer.be career-history PDFs.

## Open and import

Open `index.html` in the in-app Browser canvas using its clean file URL, or
directly from the project folder. Keep the JavaScript files, `styles.css`,
and the `vendor` folder together. Using the application needs no installation,
server, account, internet connection, or external fonts.

The initial timeline is a **fictional demo**. Its names, employers, dates,
durations, and page references are invented; it contains no actual personal
career data.

Choose **Import career PDF** to select your own mycareer.be export. PDF.js reads
the file locally in the browser. The name, year range, employers, records,
source pages, notes, and exports are replaced by the imported document's data.
Import progress is displayed. Invalid, scanned, password-protected, non-English,
or unsupported PDFs produce an explicit error and leave the current timeline
unchanged. **Reset to fictional demo** discards the imported view.

No PDF or extracted career data is uploaded, stored in browser storage, or sent
to analytics. Reloading restores the fictional demo. CSV/JSON files you
explicitly download contain the current timeline's data; share them only
intentionally.

## GitHub Pages

The static demo is published at
<https://career.quintelier.dev/>. Its GitHub Pages origin is
<https://sujithq.github.io/career/>.

GitHub Actions deploys the repository's static root whenever `main` is updated.
The workflow can also be started manually from the repository's **Actions**
tab. Imported PDFs remain in the browser; the hosted site does not upload them
or send their contents to a server.

## Explore

- The full year axis adapts to each PDF. Missing years are marked as absent from
  the source, never as inferred career breaks.
- Drag empty timeline space, swipe horizontally, use Shift + mouse wheel, or
  focus the timeline and press Left/Right. Home/End jump to the first/last year.
- Use the overview, year selector, First/Latest controls, and zoom.
- Search employer names, years, work arrangements, or source descriptions.
  Category filters apply to cards and related-record lists.
- Select a record for its dates, work time, source-reported day count, PDF page,
  original wording, and source row IDs.
- Close the source guide with its X or Got it button; neither submits a form.
- CSV and JSON downloads always retain all current source rows and annual
  summaries, regardless of filters. Repeated financial rows remain traceable.
  Formula-like CSV text is prefixed with an apostrophe for spreadsheet safety;
  JSON retains the exact source values.
- Print unfolds the visible timeline into year sections. Reset filters first
  when a complete printed view is needed.

## Overview tiles

The tiles always describe the **full current extract**, regardless of timeline
filters, and recalculate after importing a PDF or returning to the demo.

- **Reported activity / leave days:** sums of the supplied BETWEEN/AND day
  counts. Activity includes student work; leave includes every leave/other
  description. Identical rows count once, including repeats across pages.
  Different reporting rows can cover the same days, so these are row-count
  totals, not distinct worked or absent days.
- **Activity / leave calendar days:** inclusive unique dates covered by
  FROM/TO intervals. Overlapping dates within each category count once.
  Weekends are included; counted windows, financial records, and undated
  annual flags are excluded. Activity and leave remain separate; neither
  is subtracted from the other or added to reported-day totals.
- **Years with activity:** years containing employment or student-work detail.
- **Detailed leave types:** distinct source descriptions in leave/other rows,
  not inferred types or a count of leave episodes.
- **Calendar overlap days:** unique dates shared by supplied activity and leave
  intervals, without treating counted windows as continuous coverage.
- **Years without details:** missing years plus annual-status-only years,
  with their separate counts shown. These are not inferred career breaks.

A dash indicates that the necessary counted rows or dated intervals were not
supplied. It does not mean zero actual work or leave. These PDFs do not establish
an exact worked/not-worked day total, a working-week calendar, or unemployment.

## Source fidelity

The importer recognises mycareer.be's English annual-status blocks and
FROM/TO or BETWEEN/AND tables for activity, student work, inactivity/other,
and additional financial information. It uses PDF text positions to keep
wrapped fields and columns together, including work-time ratios. Every dated
field must map to a supported row; unrecognised dated text, missing fields,
unexpected columns, and invalid dates/counts stop the import rather than
silently dropping data.

Solid bands represent supplied intervals. Hatched bands represent reporting
windows with day counts, not activity on every day in those windows. Inclusive
calendar-day calculations are not worked-day counts or total career tenure.
Annual-only status does not establish an employer. Overlapping activity/leave
intervals are flagged without correction or subtraction. No job titles,
salaries, financial amounts, or employment continuity are inferred.

The local PDF reader uses its supported in-document worker handler, so imports
also work from file previews without requiring a cross-origin web worker.
PDF JavaScript/evaluation is not enabled. Only bundled local reader assets
can be requested; no CDN or remote service is used.

## Develop and validate

The local PDF.js bundles are already included in `vendor/pdfjs`. To rebuild
them after changing dependencies, use Node.js and npm:

```powershell
npm install --ignore-scripts --no-fund
node .\build-pdf.mjs
```

Validate the data model, parser, and JavaScript:

```powershell
node --test .\career-data.test.js .\career-pdf.test.js
node --check .\app.js
```

`career-data.js` creates an independent model for each document.
`career-pdf.js` reads and validates PDF tables.
`demo-data.js` contains only fictional sample data.
`app.js` renders the current model and owns the import interface.

PDF.js and its accompanying license/assets are bundled locally from
`pdfjs-dist`; `build-pdf.mjs` uses esbuild to generate classic browser scripts.
