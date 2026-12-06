# Security

## Reporting a vulnerability

Do not include personal career data or a real PDF in a public issue. Report
sensitive vulnerabilities through a
[private GitHub security advisory](https://github.com/sujithq/career/security/advisories/new).
Include reproduction steps, affected versions, and non-personal synthetic
evidence.

## Threat model

- Career Atlas serves static application assets only; it has no backend that
  can receive a PDF or extracted career data.
- Imported documents are untrusted. PDF.js reads text in its local worker with
  scripting and JavaScript evaluation disabled. The parser validates every
  table, date, count, page, and year relationship before replacing the active
  model.
- Rendered source text is HTML-escaped. CSV exports neutralise
  spreadsheet-formula prefixes.
- Errors and runtime failure banners do not log or expose source row text,
  employer names, owner names, or financial amounts.
- Application code does not use browser storage, analytics, `fetch`, XHR,
  beacons, WebSockets, or server upload endpoints.
- Reset discards the imported model and renderer references. User-initiated
  sensitive exports intentionally transfer selected values to a local file;
  subsequent device storage and sharing are outside the application's scope.

## Build and delivery controls

- `npm ci` uses the lockfile and the configured Microsoft package proxy.
- ESLint, Prettier, TypeScript, Vitest, Playwright, a production build, and the
  privacy scanner run before GitHub Pages deployment.
- The Pages workflow deploys only the tested `dist` directory from the same run.
- GitHub Actions are pinned to full commit SHAs and use least-privilege
  permissions plus OIDC for Pages deployment.
- The Content Security Policy limits scripts, styles, images, and connections
  to the expected static origin and blocks form submissions.
- `tests/fixtures` contains synthetic redacted extraction data only. Real PDFs
  are ignored and rejected by the privacy gate.

## Supported test evidence

`npm run check` is the repository's release gate. It includes the two supported
English PDF layouts, parser fidelity and rejection cases, model and export
privacy behavior, generated-PDF browser imports, sensitive reveal/export/reset
behavior, and the no-storage/no-external-request boundary.
