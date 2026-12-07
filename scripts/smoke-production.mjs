const requestedUrl = process.env.CAREER_ATLAS_URL ?? "https://career.quintelier.dev/";
const entryResponse = await fetch(requestedUrl);
if (!entryResponse.ok) {
  throw new Error(`Production entry failed: ${entryResponse.status}`);
}
const origin = new URL(entryResponse.url);
const assetPaths = [
  "",
  "favicon.ico",
  "favicon.svg",
  "favicon-16x16.png",
  "favicon-32x32.png",
  "apple-touch-icon.png",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "social-preview.png",
  "site.webmanifest",
  "site.nl-BE.webmanifest",
  "site.fr-BE.webmanifest",
  "site.de-BE.webmanifest",
  "robots.txt",
  "sitemap.xml",
  ".well-known/security.txt",
  "security.txt",
  "sw.js"
];

const responses = [];
for (const assetPath of assetPaths) {
  const response = await fetch(new URL(assetPath, origin));
  if (!response.ok) {
    throw new Error(
      `Production smoke failed: ${assetPath || "/"} returned ${response.status}`
    );
  }
  responses.push({
    path: assetPath || "/",
    status: response.status,
    type: (response.headers.get("content-type") ?? "").split(";")[0]
  });
}

const htmlResponse = await fetch(origin);
const html = await htmlResponse.text();
for (const marker of [
  'rel="manifest"',
  'rel="canonical"',
  'property="og:image"',
  'name="twitter:image"',
  'http-equiv="Content-Security-Policy"',
  'http-equiv="Referrer-Policy"'
]) {
  if (!html.includes(marker)) {
    throw new Error(`Production metadata is missing: ${marker}`);
  }
}

const manifest = await (await fetch(new URL("site.webmanifest", origin))).json();
if (
  manifest.name !== "Career Atlas" ||
  manifest.start_url !== "/" ||
  manifest.scope !== "/" ||
  manifest.display !== "standalone" ||
  manifest.icons?.length !== 3
) {
  throw new Error("The deployed manifest is invalid");
}

const securityText = await (
  await fetch(new URL(".well-known/security.txt", origin))
).text();
if (
  !securityText.includes(
    "Contact: https://github.com/sujithq/career/security/advisories/new"
  ) ||
  !securityText.includes(
    "Canonical: https://career.quintelier.dev/.well-known/security.txt"
  )
) {
  throw new Error("The deployed security.txt is invalid");
}

const headerState = Object.fromEntries(
  [
    "strict-transport-security",
    "x-content-type-options",
    "x-frame-options",
    "referrer-policy",
    "permissions-policy",
    "cross-origin-opener-policy",
    "cross-origin-resource-policy",
    "content-security-policy"
  ].map((name) => [name, htmlResponse.headers.get(name)])
);

console.log(
  JSON.stringify({
    status: "PRODUCTION_SMOKE_PASS",
    origin: origin.origin,
    assets: responses,
    responseHeaders: headerState,
    platformLimitations: Object.entries(headerState)
      .filter(([, value]) => value === null)
      .map(([name]) => name)
  })
);
process.exit(0);
