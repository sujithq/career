# Privacy

Career Atlas is a browser-only viewer. It has no backend, account, analytics,
telemetry, database, cookie use, or application network endpoint.

## PDF data lifecycle

1. Selecting a PDF gives the browser page a reference to the local file.
2. PDF.js reads the file's array buffer and extracts text locally. JavaScript
   evaluation, annotation scripting, and remote PDF resources are not used.
3. The parser creates an in-memory model for the current page session. It
   retains the source filename and wording needed to explain the displayed
   source.
4. Reset, a page reload, or a later successful import drops the prior imported
   model from the session and renderer. The PDF reader destroys its PDF.js task
   after extraction.
5. The fictional demo contains no imported data and is restored after reset.

The running application does not call browser persistence APIs, analytics,
`fetch`, `XMLHttpRequest`, beacons, WebSockets, or an upload endpoint. Static
HTML, JavaScript, styles, and local PDF.js support assets are fetched from the
site like any static page. The selected PDF is not part of those requests.

## Financial values

Salary, premium, early-holiday-pay, and related monetary values supplied by a
PDF are retained only in the active model so they can be displayed when asked.
They are hidden from the inspector and excluded from ordinary exports by
default. Selecting **Reveal values** is an explicit current-session action.

Privacy-safe CSV and JSON files contain labels and `[REDACTED]` placeholders.
The separately labelled **Sensitive** exports contain original amounts only
after that download action is selected. These exports are generated through
the browser's local download mechanism, not uploaded by Career Atlas.

## Local exports

Downloaded CSV/JSON files are outside the application's memory lifecycle.
They can remain on disk, be synchronized by device software, or be shared
after download. Treat sensitive exports as financial and personal data. Delete
them according to the device's policies when no longer needed.

## Tests and fixtures

Automated tests use generated, fictional page text. The synthetic PDF fixtures
are version-controlled as redacted extraction data, not real PDFs. Browser
tests generate PDF bytes in memory and verify that imports do not create
external requests, browser storage, or a server-side upload. A build-time
privacy check rejects tracked PDFs and fixture values in `dist`.
