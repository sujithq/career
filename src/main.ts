import "./styles/styles.css";
import { CsvCareerExporter } from "./exporters/csv-exporter";
import { BrowserDownloadService } from "./exporters/download";
import { JsonCareerExporter } from "./exporters/json-exporter";
import { HeaderPdfFormatDetector } from "./ingestion/format-detector";
import {
  SalaryPremiumPdfParser,
  StandardPdfParser
} from "./ingestion/parsers/position-parser";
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
      new HeaderPdfFormatDetector(),
      [new StandardPdfParser(), new SalaryPremiumPdfParser()]
    ),
    renderer: new TimelineRenderer(),
    session: new CareerSession(),
    exporters: {
      csv: new CsvCareerExporter(),
      json: new JsonCareerExporter()
    },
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
