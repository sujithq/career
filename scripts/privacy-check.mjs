import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function filesBelow(directory, suffixes) {
  const output = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      output.push(...(await filesBelow(target, suffixes)));
    } else if (
      suffixes.length === 0 ||
      suffixes.some((suffix) => entry.name.endsWith(suffix))
    ) {
      output.push(target);
    }
  }
  return output;
}

const trackedPdfs = execFileSync("git", ["ls-files", "--", "*.pdf"], {
  cwd: root,
  encoding: "utf8"
})
  .split(/\r?\n/)
  .filter(Boolean);
if (trackedPdfs.length > 0) {
  throw new Error(
    `PDF documents must not be version controlled: ${trackedPdfs.join(", ")}`
  );
}

const sourceFiles = await filesBelow(path.join(root, "src"), [".ts", ".css"]);
const source = (
  await Promise.all(sourceFiles.map((filename) => readFile(filename, "utf8")))
).join("\n");
const forbiddenRuntimeApis = [
  [/\b(?:localStorage|sessionStorage|indexedDB)\b/, "browser persistence"],
  [/\b(?:fetch|XMLHttpRequest|sendBeacon)\s*\(/, "network requests"],
  [/\b(?:console\.(?:log|debug|info|warn|error))\s*\(/, "runtime logging"],
  [/\b(?:WebSocket|EventSource)\b/, "persistent network channels"]
];
for (const [pattern, description] of forbiddenRuntimeApis) {
  if (pattern.test(source)) {
    throw new Error(`src must not use ${description}`);
  }
}

const dist = path.join(root, "dist");
const distTextFiles = await filesBelow(dist, [".html", ".css", ".js", ".mjs"]);
const distText = (
  await Promise.all(distTextFiles.map((filename) => readFile(filename, "utf8")))
).join("\n");
const syntheticMarkers = [
  "RILEY SAMPLE",
  "TAYLOR SYNTHETIC",
  "Synthetic North Ltd",
  "EUR 32000.00",
  "financial-layout.synthetic.pdf",
  "standard-layout.synthetic.pdf"
];
for (const marker of syntheticMarkers) {
  if (distText.includes(marker)) {
    throw new Error(`Synthetic fixture data leaked into dist: ${marker}`);
  }
}

console.log(
  "Privacy check passed: no tracked PDFs, runtime persistence/network/logging, or fixture data in dist."
);
