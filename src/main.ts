import "./styles/styles.css";
import { BrowserDownloadService } from "./exporters/download";
import { HeaderPdfFormatDetector } from "./ingestion/format-detector";
import { HeaderPdfLanguageDetector } from "./ingestion/language-detector";
import { createPdfParser } from "./ingestion/parsers/position-parser";
import { BrowserPdfReader } from "./ingestion/pdf-reader";
import { CareerIngestionService } from "./ingestion/service";
import { CareerApp } from "./ui/career-app";
import { TimelineRenderer } from "./ui/renderer";
import { CareerSession } from "./ui/session";

if (window.self !== window.top) {
  document.documentElement.replaceChildren();
} else {
  const app = new CareerApp({
    ingestion: new CareerIngestionService(
      new BrowserPdfReader(),
      new HeaderPdfLanguageDetector(),
      new HeaderPdfFormatDetector(),
      (["en", "fr", "nl", "de"] as const).flatMap((language) => [
        createPdfParser(language, "standard"),
        createPdfParser(language, "salary-premium")
      ])
    ),
    renderer: new TimelineRenderer(),
    session: new CareerSession(),
    downloads: new BrowserDownloadService()
  });

  app.start();

  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    void navigator.serviceWorker
      .register(new URL("sw.js", document.baseURI))
      .then(() => navigator.serviceWorker.ready)
      .catch(() => {
        document.documentElement.dataset.offlineReady = "false";
      });
  }
}
