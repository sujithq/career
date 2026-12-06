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
const entryBytes = (await readFile(entryScripts[0])).byteLength;
const entryGzipBytes = gzipSync(await readFile(entryScripts[0])).byteLength;
if (entryBytes > 80_000 || entryGzipBytes > 25_000) {
  throw new Error(
    `Initial JavaScript budget exceeded: ${entryBytes} bytes, ${entryGzipBytes} gzipped`
  );
}

const sourceHtml = await readFile(path.join(dist, "index.html"), "utf8");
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
  `Production artifact passed: no sourcemaps, initial JS ${entryBytes} bytes (${entryGzipBytes} gzipped), offline worker present.`
);
