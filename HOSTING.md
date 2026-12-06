# GitHub Pages hosting controls

Career Atlas is deployed as tested static files to GitHub Pages. The production
origin is HTTPS-only in repository settings and the custom domain has an
approved certificate.

## Controls implemented in the document and application

- A strict CSP served as `<meta http-equiv>` allows scripts, styles, workers,
  manifest data, and connections only from the same origin. Objects, form
  submissions, and child frames are blocked.
- The CSP includes `manifest-src 'self'` and `worker-src 'self'`; browser tests
  assert that no CSP error reaches the console.
- A `strict-origin-when-cross-origin` Referrer-Policy is set as a supported
  meta directive.
- A framed load clears the document before the Career Atlas model or service
  worker starts. A frame cannot consume imported content.
- The static-only service worker caches only GET requests for deployable app
  files and bundled PDF.js support assets. It ignores cross-origin, body,
  non-GET, PDF, imported-model, and export traffic.
- Source maps are not emitted. Hashed JavaScript/CSS assets are lazy-chunked;
  PDF.js is loaded only after file selection.
- Canonical, Open Graph, Twitter, favicon, and manifest metadata all use local
  assets or the canonical HTTPS origin.

## GitHub Pages response-header limitations

GitHub Pages does not accept custom `_headers` files or repository-level
response-header configuration. The static document therefore cannot enforce:

- Strict-Transport-Security (HSTS);
- `X-Content-Type-Options: nosniff`;
- `X-Frame-Options` or CSP `frame-ancestors`;
- `Permissions-Policy`;
- `Cross-Origin-Opener-Policy` or `Cross-Origin-Resource-Policy`;
- Referrer-Policy, CSP, or COEP through response headers rather than meta; or
- server-controlled cache lifetime.

These limitations are reported by the post-deployment smoke script instead of
being represented by ineffective `_headers` files. The current 600-second
response cache is platform-owned. Versioned assets and the versioned static
service worker provide client-side cache reuse, but cannot change the Pages
response header.

HTTPS is enforced at the Pages repository setting. Moving the static artifact
behind Cloudflare, Azure Static Web Apps, Azure Front Door, or another hosting
service would be required to add the response-header controls above. That would
introduce a new account, deployment path, DNS/service configuration, and
possibly cost, and is not part of the current GitHub Pages repository.

## Verification

`scripts/smoke-production.mjs` records which security headers GitHub Pages did
and did not return after each deployment. `scripts/check-lighthouse.mjs`
requires accessibility 100, best practices 100, SEO 100, performance at least
95, LCP at most 2.5 seconds, CLS at most 0.1, at most 100 ms of forced reflow,
and a 3 MB navigation byte budget.
The workflow only succeeds after the tested `dist` artifact is deployed and
the live smoke test passes.
