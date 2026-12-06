# Security

## Reporting a vulnerability

Do not include personal career data or a real PDF in a public issue. Report
sensitive vulnerabilities through a
[private GitHub security advisory](https://github.com/sujithq/career/security/advisories/new).
Include reproduction steps, affected versions, and non-personal synthetic
evidence.
The production machine-readable contact is
[/.well-known/security.txt](https://career.quintelier.dev/.well-known/security.txt)
with a root [security.txt](https://career.quintelier.dev/security.txt) copy.

## Threat model

- Career Atlas serves static application assets only; it has no backend that
  can receive a PDF or extracted career data.
- Imported documents are untrusted. The browser rejects files larger than
  25 MB before reading the full buffer and documents with more than 100 pages
  before extracting rows. PDF.js reads text in its local worker with scripting
  and JavaScript evaluation explicitly disabled. The parser validates every
  table, date, count, page, and year relationship before replacing the active
  model.
- Rendered source text is HTML-escaped. CSV exports neutralise
  spreadsheet-formula prefixes.
- Errors and runtime failure banners do not log or expose source row text,
  employer names, owner names, or financial amounts.
- Imported application data does not use browser storage, analytics, XHR,
  beacons, WebSockets, or server upload endpoints. The only Cache Storage
  consumer is the versioned service worker, which accepts same-origin GET
  requests for application files and bundled PDF.js support assets only.
- Reset discards the imported model and renderer references. User-initiated
  sensitive exports intentionally transfer selected values to a local file;
  subsequent device storage and sharing are outside the application's scope.

## Build and delivery controls

- Local `npm ci` uses the lockfile and Microsoft package proxy. GitHub-hosted
  Actions and Dependabot use the public npm registry because the private proxy
  is not egress-accessible to hosted runners.
- ESLint, Prettier, TypeScript, Vitest, Playwright in Chromium, mobile
  Chromium, Firefox, and WebKit, axe, Lighthouse desktop/mobile, the
  production build, dependency audit, and the privacy/artifact scanners run
  before GitHub Pages deployment.
- The Pages workflow deploys only the tested `dist` directory from the same run.
- Production `*.map` files are disabled and checked by the artifact budget.
- GitHub dependency review blocks high/critical vulnerable pull-request
  changes, Dependabot security updates are enabled, and `npm run
audit:dependencies` remains available for an operator-run full-tree audit.
  The configured Microsoft registry currently returns a low-severity build-tool
  advisory for its latest `minimatch`; the advisory is not in the runtime
  artifact, and an automatic "fix" would downgrade to a high-severity range.
  Treat future patched registry releases as update candidates.
- GitHub Actions are pinned to full commit SHAs and use least-privilege
  permissions plus OIDC for Pages deployment.
- The Content Security Policy limits scripts, styles, images, and connections
  to the expected static origin, permits only local manifest/worker resources,
  blocks objects, and blocks application-initiated forms and child frames.
- If framed, the app clears its document before rendering or registering its
  offline worker. `frame-ancestors` itself cannot be set from a static
  meta-CSP; see [HOSTING.md](HOSTING.md) for the response-header limitation.
- `tests/fixtures` contains synthetic redacted extraction data only. Real PDFs
  are ignored and rejected by the privacy gate.
- Dependabot alerts/security updates, secret scanning/push protection, required
  CI status, linear history, CodeQL, CODEOWNERS, and a `main`-only Pages
  environment are configured in GitHub.

## Supported test evidence

`npm run check` is the repository's release gate. It includes the two supported
English PDF layouts, parser fidelity and rejection cases, model and export
privacy behavior, generated-PDF browser imports, sensitive reveal/export/reset
behavior, and the no-storage/no-external-request boundary.
