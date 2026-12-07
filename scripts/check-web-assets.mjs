import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const htmlPath = path.join(dist, "index.html");
const expectedOrigin = "https://career.quintelier.dev/";
const expectedPngs = new Map([
  ["favicon-16x16.png", [16, 16]],
  ["favicon-32x32.png", [32, 32]],
  ["apple-touch-icon.png", [180, 180]],
  ["icon-192.png", [192, 192]],
  ["icon-512.png", [512, 512]],
  ["icon-maskable-512.png", [512, 512]],
  ["social-preview.png", [1200, 630]]
]);
const deployable = [
  "favicon.ico",
  "favicon.svg",
  "site.webmanifest",
  "site.nl-BE.webmanifest",
  "site.fr-BE.webmanifest",
  "site.de-BE.webmanifest",
  "robots.txt",
  "sitemap.xml",
  ".well-known/security.txt",
  "security.txt",
  ...expectedPngs.keys()
];

const exists = async (filename) => {
  await access(path.join(dist, filename));
};

for (const filename of deployable) await exists(filename);

for (const securityFile of [".well-known/security.txt", "security.txt"]) {
  const securityText = await readFile(path.join(dist, securityFile), "utf8");
  if (
    !securityText.includes(
      "Contact: https://github.com/sujithq/career/security/advisories/new"
    ) ||
    !securityText.includes(
      "Canonical: https://career.quintelier.dev/.well-known/security.txt"
    )
  ) {
    throw new Error(`Invalid security.txt metadata: ${securityFile}`);
  }
}

const html = await readFile(htmlPath, "utf8");
const expectedHtmlPatterns = [
  /<link rel="canonical" href="https:\/\/career\.quintelier\.dev\/" \/>/,
  /<link rel="manifest" href="(?:\/|\.\/)site\.webmanifest" \/>/,
  /<link rel="icon" href="(?:\/|\.\/)favicon\.ico" sizes="any" \/>/,
  /<link rel="icon" href="(?:\/|\.\/)favicon\.svg" type="image\/svg\+xml" \/>/,
  /<link rel="apple-touch-icon" href="(?:\/|\.\/)apple-touch-icon\.png" sizes="180x180" \/>/,
  /<meta name="theme-color" content="#7256bb" \/>/,
  /<meta property="og:url" content="https:\/\/career\.quintelier\.dev\/" \/>/,
  /<meta[^>]*property="og:image"[^>]*content="https:\/\/career\.quintelier\.dev\/social-preview\.png"[^>]*\/>/,
  /<meta[^>]*name="twitter:image"[^>]*content="https:\/\/career\.quintelier\.dev\/social-preview\.png"[^>]*\/>/
];
for (const pattern of expectedHtmlPatterns) {
  if (!pattern.test(html)) {
    throw new Error(`Missing web metadata reference: ${pattern}`);
  }
}
const imageUrls = Array.from(
  html.matchAll(
    /<meta[^>]*(?:property|name)="(?:og:image|twitter:image)"[^>]*content="([^"]+)"[^>]*\/>/g
  ),
  (match) => match[1]
);
if (
  imageUrls.length !== 2 ||
  imageUrls.some((url) => !url.startsWith(expectedOrigin))
) {
  throw new Error("Image metadata must use only the Career Atlas origin");
}

for (const [filename, [width, height]] of expectedPngs) {
  const metadata = await sharp(path.join(dist, filename)).metadata();
  if (
    metadata.format !== "png" ||
    metadata.width !== width ||
    metadata.height !== height
  ) {
    throw new Error(`Invalid PNG dimensions or format for ${filename}`);
  }
}

const ico = await readFile(path.join(dist, "favicon.ico"));
if (
  ico.readUInt16LE(0) !== 0 ||
  ico.readUInt16LE(2) !== 1 ||
  ico.readUInt16LE(4) !== 4
) {
  throw new Error("favicon.ico is not a four-frame icon");
}
const frameSizes = [];
for (let index = 0; index < 4; index++) {
  const offset = 6 + 16 * index;
  const width = ico.readUInt8(offset) || 256;
  const height = ico.readUInt8(offset + 1) || 256;
  const byteLength = ico.readUInt32LE(offset + 8);
  const imageOffset = ico.readUInt32LE(offset + 12);
  if (
    width !== height ||
    byteLength === 0 ||
    imageOffset + byteLength > ico.length ||
    ico.subarray(imageOffset, imageOffset + 4).toString("hex") !== "89504e47"
  ) {
    throw new Error(`Invalid favicon.ico frame ${index + 1}`);
  }
  frameSizes.push(width);
}
if (frameSizes.join(",") !== "16,32,48,64") {
  throw new Error("favicon.ico does not contain the required resolutions");
}

const manifest = JSON.parse(
  await readFile(path.join(dist, "site.webmanifest"), "utf8")
);
if (
  manifest.id !== "/" ||
  manifest.name !== "Career Atlas" ||
  manifest.short_name !== "Career Atlas" ||
  manifest.start_url !== "/" ||
  manifest.scope !== "/" ||
  manifest.display !== "standalone" ||
  manifest.background_color !== "#f7f8fa" ||
  manifest.theme_color !== "#7256bb"
) {
  throw new Error("The web app manifest contains unexpected identity fields");
}
const expectedManifestIcons = new Map([
  ["/icon-192.png", ["192x192", "any"]],
  ["/icon-512.png", ["512x512", "any"]],
  ["/icon-maskable-512.png", ["512x512", "maskable"]]
]);
if (!Array.isArray(manifest.icons) || manifest.icons.length !== 3) {
  throw new Error("The web app manifest must contain exactly three icons");
}
for (const icon of manifest.icons) {
  const expected = expectedManifestIcons.get(icon.src);
  if (
    !expected ||
    icon.sizes !== expected[0] ||
    icon.type !== "image/png" ||
    icon.purpose !== expected[1]
  ) {
    throw new Error(`Invalid manifest icon declaration: ${icon.src}`);
  }
  await exists(icon.src.slice(1));
}

for (const locale of ["nl-BE", "fr-BE", "de-BE"]) {
  const localizedManifest = JSON.parse(
    await readFile(path.join(dist, `site.${locale}.webmanifest`), "utf8")
  );
  if (localizedManifest.lang !== locale || localizedManifest.icons.length !== 3) {
    throw new Error(`Invalid localized manifest: ${locale}`);
  }
}

try {
  await access(path.join(dist, "assets", "brand"));
  throw new Error("Source asset masters were copied into dist");
} catch (error) {
  if (error instanceof Error && error.message.includes("Source asset")) throw error;
}

console.log(
  "Web asset check passed: metadata, manifest, MIME-ready files, dimensions, and ICO frames are valid."
);
