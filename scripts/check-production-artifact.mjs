import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

async function filesBelow(directory) {
  const output = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) output.push(...(await filesBelow(target)));
    else output.push(target);
  }
  return output;
}

const files = await filesBelow(dist);
const maps = files.filter((filename) => filename.endsWith(".map"));
if (maps.length > 0) {
  throw new Error(`Production sourcemaps must not be emitted: ${maps.length}`);
}

const entryScripts = files.filter((filename) =>
  /[/\\]assets[/\\]index-[^/\\]+\.js$/.test(filename)
);
if (entryScripts.length !== 1) {
  throw new Error(`Expected one initial entry script, found ${entryScripts.length}`);
}
const sourceHtml = await readFile(path.join(dist, "index.html"), "utf8");
const startupScripts = new Set(entryScripts);
for (const match of sourceHtml.matchAll(
  /<link[^>]+rel="modulepreload"[^>]+href="([^"]+\.js)"[^>]*>/g
)) {
  startupScripts.add(path.join(dist, match[1].replace(/^\.?\//, "")));
}
const defaultCatalogs = files.filter((filename) =>
  /[/\\]assets[/\\]messages-en-[^/\\]+\.js$/.test(filename)
);
if (defaultCatalogs.length !== 1) {
  throw new Error(
    `Expected one default locale catalog, found ${defaultCatalogs.length}`
  );
}
startupScripts.add(defaultCatalogs[0]);
const scriptContents = await Promise.all(
  [...startupScripts].map((filename) => readFile(filename))
);
const entryBytes = scriptContents.reduce(
  (total, content) => total + content.byteLength,
  0
);
const entryGzipBytes = scriptContents.reduce(
  (total, content) => total + gzipSync(content).byteLength,
  0
);
if (entryBytes > 100_000 || entryGzipBytes > 32_000) {
  throw new Error(
    `Initial JavaScript budget exceeded: ${entryBytes} bytes, ${entryGzipBytes} gzipped`
  );
}

for (const marker of [
  '<meta name="theme-color"',
  'rel="manifest"',
  'http-equiv="Referrer-Policy"'
]) {
  if (!sourceHtml.includes(marker)) {
    throw new Error(`Production metadata is missing: ${marker}`);
  }
}

const worker = files.find((filename) => filename.endsWith("sw.js"));
if (!worker) throw new Error("A production service worker is required");
const workerSource = await readFile(worker, "utf8");
if (!workerSource.includes('request.method !== "GET"')) {
  throw new Error("The service worker must ignore all non-GET requests");
}
if (!workerSource.includes('url.pathname.includes("/pdfjs/")')) {
  throw new Error(
    "The service worker must limit runtime caching to PDF.js support assets"
  );
}
if (
  !workerSource.includes("self.skipWaiting()") ||
  !workerSource.includes("self.clients.claim()") ||
  !workerSource.includes("caches.delete(name)")
) {
  throw new Error(
    "The service worker update and cache cleanup lifecycle is incomplete"
  );
}
if (!workerSource.includes("bcmap|js|pfb|ttf|wasm")) {
  throw new Error("The PDF.js runtime cache must reject non-support-asset extensions");
}
if (
  workerSource.includes(".pdf") ||
  workerSource.includes("localStorage") ||
  workerSource.includes("indexedDB")
) {
  throw new Error("The service worker must not reference PDFs or user-data storage");
}

console.log(
  `Production artifact passed: no sourcemaps, startup JS ${entryBytes} bytes (${entryGzipBytes} gzipped across ${startupScripts.size} scripts), offline worker present.`
);
