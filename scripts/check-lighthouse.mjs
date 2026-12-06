import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "chrome-launcher";
import lighthouse, { desktopConfig } from "lighthouse";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = "http://127.0.0.1:4173/";
const preview = spawn(
  process.execPath,
  [
    path.join(root, "node_modules", "vite", "bin", "vite.js"),
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    "4173"
  ],
  {
    cwd: root,
    stdio: "ignore"
  }
);

async function waitForPreview() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The server can need a few seconds to bind.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("The production preview did not start");
}

async function audit(mode) {
  const chrome = await launch({
    chromePath: chromium.executablePath(),
    chromeFlags: ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage"]
  });
  try {
    const result = await lighthouse(
      url,
      {
        port: chrome.port,
        output: "json",
        logLevel: "silent",
        onlyCategories: ["accessibility", "best-practices", "performance", "seo"]
      },
      mode === "desktop" ? structuredClone(desktopConfig) : undefined
    );
    if (!result?.lhr) throw new Error(`No Lighthouse result for ${mode}`);
    const { lhr } = result;
    const scores = Object.fromEntries(
      Object.entries(lhr.categories).map(([name, category]) => [
        name,
        Math.round((category.score ?? 0) * 100)
      ])
    );
    const lcp = Number(lhr.audits["largest-contentful-paint"].numericValue ?? Infinity);
    const cls = Number(lhr.audits["cumulative-layout-shift"].numericValue ?? Infinity);
    const bytes = Number(lhr.audits["total-byte-weight"].numericValue ?? Infinity);
    const forcedReflowMs =
      lhr.audits["forced-reflow-insight"]?.details?.items
        ?.flatMap((table) => table.items ?? [])
        .reduce((sum, item) => sum + Number(item.reflowTime ?? 0), 0) ?? 0;
    const domSizeIssues = lhr.audits["dom-size"]?.details?.items?.length ?? 0;
    if (
      scores.accessibility !== 100 ||
      scores["best-practices"] < 100 ||
      scores.performance < 95 ||
      scores.seo !== 100 ||
      lcp > 2500 ||
      cls > 0.1 ||
      bytes > 3_000_000 ||
      forcedReflowMs > 100 ||
      domSizeIssues > 0
    ) {
      throw new Error(
        `Lighthouse budget failed for ${mode}: ${JSON.stringify({
          scores,
          lcp,
          cls,
          bytes,
          forcedReflowMs,
          domSizeIssues
        })}`
      );
    }
    return { mode, scores, lcp, cls, bytes, forcedReflowMs, domSizeIssues };
  } finally {
    await chrome.kill();
  }
}

try {
  await waitForPreview();
  const results = [];
  for (const mode of ["desktop", "mobile"]) {
    results.push(await audit(mode));
  }
  console.log(JSON.stringify({ status: "LIGHTHOUSE_PASS", results }));
} finally {
  preview.kill();
}
