import { expect, test } from "@playwright/test";
import financialFixture from "../fixtures/financial-layout.pages.json" with { type: "json" };
import standardFixture from "../fixtures/standard-layout.pages.json" with { type: "json" };
import { syntheticPdf } from "./helpers/synthetic-pdf";

test("imports the standard synthetic layout and retains the local-data boundary", async ({
  page
}) => {
  const externalRequests: string[] = [];
  const writes: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== "http://127.0.0.1:4173") {
      externalRequests.push(request.url());
    }
    if (request.method() !== "GET" && request.method() !== "HEAD") {
      writes.push(request.method());
    }
  });

  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-timeline-ready", "true");
  await page.locator("#pdf-upload").setInputFiles({
    name: standardFixture.filename,
    mimeType: "application/pdf",
    buffer: syntheticPdf(standardFixture.pages)
  });
  await expect(page.locator("#import-status")).toContainText(
    "Imported standard-layout.synthetic.pdf"
  );
  await expect(page.locator("body")).toContainText("RILEY SAMPLE");
  await expect(page.locator("body")).toContainText("Synthetic Studio");
  await expect(page.locator("body")).toContainText("Part-time 24/40h-week");
  await expect(page.locator("body")).toContainText("55 reported days");
  await expect(page.locator("body")).toContainText("Training leave");
  await expect(page.locator("body")).toContainText("Job seeker");

  const storage = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    databases:
      "databases" in indexedDB
        ? await indexedDB.databases().then((items) => items.length)
        : 0
  }));
  expect(storage).toEqual({ local: 0, session: 0, databases: 0 });
  expect(externalRequests).toEqual([]);
  expect(writes).toEqual([]);
});

test("shows financial labels privately, reveals amounts explicitly, and clears the model on reset", async ({
  page
}) => {
  await page.goto("/");
  await page.locator("#pdf-upload").setInputFiles({
    name: financialFixture.filename,
    mimeType: "application/pdf",
    buffer: syntheticPdf(financialFixture.pages)
  });
  await expect(page.locator("#import-status")).toContainText(
    "Imported financial-layout.synthetic.pdf"
  );

  const financialCard = page.locator('button.record-card[data-category="financial"]');
  await expect(financialCard).toContainText("SALARY");
  await expect(financialCard).toContainText("PREMIUM");
  await expect(financialCard).toContainText("EARLY HOLIDAY PAY");
  await financialCard.click();
  await expect(page.locator("#record-inspector")).toContainText(
    "Hidden by privacy default"
  );
  await expect(page.locator("body")).not.toContainText("EUR 32000.00");

  await page.locator("button[data-toggle-financial]").click();
  await expect(page.locator("#record-inspector")).toContainText("EUR 32000.00");
  await expect(page.locator("#record-inspector")).toContainText("EUR 1250.50");
  await expect(page.locator("#record-inspector")).toContainText("EUR 300.00");

  await page.locator("#export-menu > summary").click();
  const safeDownload = page.waitForEvent("download");
  await page.locator("#export-json").click();
  const safeArtifact = await safeDownload;
  const safeStream = await safeArtifact.createReadStream();
  const safeChunks: Buffer[] = [];
  for await (const chunk of safeStream) safeChunks.push(Buffer.from(chunk));
  const safeJson = Buffer.concat(safeChunks).toString("utf8");
  expect(safeJson).not.toContain("32000.00");
  expect(safeJson).toContain("[REDACTED]");

  await page.locator("#export-menu > summary").click();
  const sensitiveDownload = page.waitForEvent("download");
  await page.locator("#export-sensitive-json").click();
  const sensitiveArtifact = await sensitiveDownload;
  expect(sensitiveArtifact.suggestedFilename()).toBe("career-atlas-sensitive.json");
  const sensitiveStream = await sensitiveArtifact.createReadStream();
  const sensitiveChunks: Buffer[] = [];
  for await (const chunk of sensitiveStream) {
    sensitiveChunks.push(Buffer.from(chunk));
  }
  expect(Buffer.concat(sensitiveChunks).toString("utf8")).toContain("EUR 32000.00");

  await page.locator("#load-demo").click();
  await expect(page.locator("#owner-name")).toHaveText("Alex Example");
  await expect(page.locator("body")).not.toContainText("TAYLOR SYNTHETIC");
  await expect(page.locator("body")).not.toContainText("Synthetic North Ltd");
  await expect(page.locator("body")).not.toContainText("EUR 32000.00");
  expect(
    await page.evaluate(() => ({
      local: localStorage.length,
      session: sessionStorage.length
    }))
  ).toEqual({ local: 0, session: 0 });
});
