# Career Atlas

A private, browser-local horizontal timeline viewer for readable Dutch, French,
German, and English mycareer.be career-history PDFs.

## Open and import

Use [Career Atlas](https://career.quintelier.dev/) or run the Vite development
server locally:

```powershell
npm ci
npm run dev
```

The initial timeline is a **fictional demo**. Its names, employers, dates,
durations, and page references are invented; it contains no actual personal
career data.

Choose **Import career PDF** to select a PDF. The browser reads and validates it
with a locally bundled [PDF.js](https://mozilla.github.io/pdf.js/) reader.
Files are limited to 25 MB and 100 pages; oversized inputs are rejected before
the full file is read and page-heavy documents are rejected before row
extraction.
The interface language can be selected independently from the PDF language.
Career Atlas supports English, Dutch, French, and German UI with localized
dates, numbers, currency formatting, exports, metadata, and install manifests.
The preference stays in the current page session and is not stored.

Supported mycareer.be exports in all four source languages are detected by
document headers:

- the standard layout without monetary columns; and
- the salary/premium layout with salary, premium, benefits-in-kind, and
  early-holiday-pay columns.

The importer preserves employers, dates, work-time wording, counted days,
leave, annual status, page references, financial labels, and supplied financial
amounts in the current in-memory model. Invalid, scanned, password-protected, unsupported-language, or unsupported PDFs
produce an explicit error and leave the current timeline unchanged. **Reset to
fictional demo** discards the imported model and imported display state.

The PDF and extracted model are not uploaded, sent to analytics, or stored in
browser storage. Reloading also restores the fictional demo. See
[PRIVACY.md](PRIVACY.md) for the data lifecycle and
[SECURITY.md](SECURITY.md) for the threat model and reporting process.

## Financial information and exports

Financial labels are visible on financial cards and in record details. Amounts
stay hidden by the privacy default until the user explicitly selects **Reveal
values** for the current session. The reveal state resets on another import or
when returning to the demo.

CSV and JSON exports retain all source rows and annual summaries, regardless of
timeline filters:

- **Privacy-safe CSV/JSON** replaces every supplied financial amount with the
  selected locale's explicit redaction placeholder.
- **Sensitive CSV/JSON** includes the financial values only after the user
  chooses the separately labelled sensitive export action.

Files are generated locally with browser download APIs. Downloads are not
uploaded by Career Atlas, but sensitive files remain on the device according
to browser and operating-system settings. Formula-like CSV text is prefixed
with an apostrophe for spreadsheet safety. Exports localize canonical labels,
dates, and amounts for the selected UI locale while retaining source wording in
explicit source fields.

## Explore

- The complete year axis adapts to each PDF. Missing years are marked as absent
  from the source, never as inferred career breaks.
- Drag empty timeline space, swipe horizontally, use Shift + mouse wheel, or
  focus the timeline and press Left/Right. Home/End jump to the first/last year.
- Search employer names, years, work arrangements, leave descriptions, or
  financial-field labels. Category filters apply to cards and related lists.
- Select a record for its dates, work time, source-reported day count, PDF page,
  original wording, source row IDs, and available financial labels.
- Print unfolds the visible timeline into year sections. Reset filters first
  when a complete printed view is needed.

## Overview tiles

The tiles always describe the **full current extract**, regardless of filters.

- **Reported activity / leave days:** supplied BETWEEN/AND day counts.
  Identical rows count once; different rows can cover the same dates.
- **Activity / leave calendar days:** inclusive unique dates covered by FROM/TO
  intervals. Overlaps count once within each category and weekends are included.
- **Years with activity:** years containing employment or student-work detail.
- **Detailed leave types:** distinct source descriptions in leave/other rows.
- **Calendar overlap days:** unique dates shared by supplied activity and leave
  intervals.
- **Years without details:** missing plus annual-status-only years.

A dash means the necessary rows were not supplied, not that the actual measure
is zero. These extracts do not establish an exact worked/not-worked day total, a
working-week calendar, or unemployment.

## Source fidelity

The importer recognises language-specific annual-status blocks and interval or
counted-day tables for activity, student work, inactivity/other, and additional
financial information. It normalizes known source terms to canonical semantic
keys while retaining original wording. It uses PDF text positions to keep
wrapped fields and columns together across localized page markers and repeated
page chrome. Every dated field must map to a supported row; unrecognised dated
text, missing fields, unexpected columns, and invalid dates/counts stop the
import rather than dropping data.

Solid bands represent supplied intervals. Hatched bands represent reporting
windows, not activity on every day in the window. Inclusive calendar-day
calculations are not worked-day counts or career tenure. Annual-only status
does not establish an employer. Overlapping dates are flagged without
correction or subtraction. No job titles, employment continuity, or unreported
financial values are inferred.

## Architecture

The [Vite](https://vite.dev/) and [TypeScript](https://www.typescriptlang.org/)
source is separated by responsibility:

- `src/domain`: validated career model, date calculations, and fictional demo.
- `src/ingestion`: PDF reading, header-based format detection, positional
  parsers, normalization, and ingestion orchestration.
- `src/i18n`: complete UI translation catalogs, locale formatting, localized
  metadata, and manifest selection.
- `src/exporters`: privacy-safe CSV/JSON generation and local download.
- `src/ui`: session state, rendering, controls, and import/export orchestration.
- `src/styles`: application styling.
- `assets/brand`: vector masters for the Career Atlas web icon and social card.
- `tests/fixtures`: synthetic, redacted page fixtures for both layouts in all
  four source languages.

PDF bytes and extracted model references stay in the active browser session.
PDF.js reads text only; JavaScript evaluation and external services are not used.
The build copies the package's local CMap, font, WASM, and license assets into
the output instead of using a CDN.

The production build registers a versioned, static-only service worker. It
pre-caches the application shell and same-origin PDF reader chunks so a
previously loaded installation can reload and import a PDF offline. It ignores
non-GET requests and never receives or caches the selected PDF, imported model,
financial values, or exports. Set `CAREER_ATLAS_DISABLE_SW=1` during a build to
generate an unregistering kill-switch worker that removes static Career Atlas
caches.

Translation catalogs and exporters are code-split. The default English catalog
loads with the application; Dutch, French, German, CSV, and JSON chunks load
only when selected. The artifact gate measures the complete startup graph while
preserving the lazy chunks as separate local files.

## Develop and validate

Use Node.js 24 and npm. The maintainer's local user/global npm configuration
uses the Microsoft package proxy; GitHub-hosted Actions and Dependabot use the
lockfile's public npm URLs because the private proxy is available only on the
maintainer's machine:

```powershell
npm ci
npm run dev
npm run lint
npm run format:check
npm run typecheck
npm test
npm run test:e2e
npm run build
npm run privacy:check
npm run assets:check
npm run artifact:check
npm run lighthouse:check
```

`npm run check` runs the full local quality, browser, build, and privacy gates.
[Playwright](https://playwright.dev/) generates synthetic PDFs from the
version-controlled fixtures; real PDFs are never used in tests.
The browser matrix covers desktop/mobile Chromium, Firefox, and WebKit.
Lighthouse and axe gates cover demo, import, dialog, and financial states; the
build also validates bundle/no-sourcemap budgets. Dependency review and
Dependabot run in GitHub, while `npm run audit:dependencies` is available for a
direct full-tree audit when the configured registry's audit endpoint is not
rate-limited.

## Web assets

The browser and installable-app graphics are generated from the same three-node
timeline mark, purple palette, and neutral paper surfaces used by the UI. The
source masters live in `assets/brand`; `npm run assets:web` uses
[Sharp](https://sharp.pixelplumbing.com/) to create the deployable files in
`public/`:

- multi-resolution `favicon.ico` (16, 32, 48, and 64 pixels);
- scalable `favicon.svg` plus 16- and 32-pixel PNG favicons;
- 180-pixel Apple touch icon;
- 192- and 512-pixel standard app icons plus a safe-zone 512-pixel maskable icon;
- 1200 × 630 Open Graph/social preview; and
- localized `site.webmanifest`, `site.nl-BE.webmanifest`,
  `site.fr-BE.webmanifest`, and `site.de-BE.webmanifest` files for the
  installable web app identity.

Vite copies only deployable files from `public/` into `dist`; the vector masters
and generation scripts are not published. Run `npm run assets:web` after editing
the brand masters. `npm run assets:check` validates the generated dimensions,
ICO frame table, manifest icon links, and production metadata references.

## GitHub Pages

The deployment is served at <https://career.quintelier.dev/>. The GitHub Pages
origin is <https://sujithq.github.io/career/>.

Pushes and pull requests run `Career Atlas CI`. Pushes to `main` and manual
workflow runs execute the same checks, upload only tested `dist/`, and deploy
that exact artifact with the GitHub Pages OIDC deployment token. Workflow
actions are pinned to full commit SHAs and granted least-privilege permissions.
See [HOSTING.md](HOSTING.md) for response-header and cache controls that GitHub
Pages cannot expose, plus the post-deployment verification performed for them.
