import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(root, "node_modules", "pdfjs-dist");
const output = path.join(root, "public", "pdfjs");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const name of ["cmaps", "standard_fonts", "wasm", "LICENSE"]) {
  await cp(path.join(source, name), path.join(output, name), {
    recursive: true
  });
}
console.log("Copied local PDF.js support assets; no CDN is used.");
