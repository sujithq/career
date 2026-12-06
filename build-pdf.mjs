import { build } from "esbuild";
import { cp, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(root, "node_modules", "pdfjs-dist");
const output = path.join(root, "vendor", "pdfjs");
await mkdir(output, { recursive: true });

for (const [entry, filename, globalName] of [
  ["pdf.mjs", "pdf.min.js", "pdfjsLib"],
  ["pdf.worker.mjs", "pdf.worker.min.js", "pdfjsWorker"]
]) {
  await build({
    entryPoints: [path.join(source, "build", entry)],
    outfile: path.join(output, filename),
    bundle: true,
    format: "iife",
    globalName,
    platform: "browser",
    target: "es2022",
    minify: true,
    charset: "ascii",
    legalComments: "eof",
    define: { "import.meta.url": "__pdfAssetUrl" },
    banner: {
      js: "(() => { const __pdfAssetUrl = typeof document === 'object' && document.currentScript ? document.currentScript.src : globalThis.location.href;"
    },
    footer: { js: `globalThis.${globalName} = ${globalName}; })();` }
  });
}

for (const name of ["cmaps", "standard_fonts", "wasm", "LICENSE"]) {
  await cp(path.join(source, name), path.join(output, name), { recursive: true });
}
console.log("Built the local PDF reader and worker; no CDN is used.");
