import type { CareerModel } from "../domain/career-model";
import type { DownloadService } from "../exporters/download";
import type { CareerIngestionService } from "../ingestion/service";
import {
  applyStaticTranslations,
  DEFAULT_UI_LOCALE,
  isUiLocale,
  t
} from "../i18n/i18n";
import { loadMessageCatalog } from "../i18n/message-catalog";
import { byId } from "./dom";
import type { TimelineRenderer } from "./renderer";
import type { CareerSession } from "./session";
import { createTimelineState, type TimelineState, ZOOM_WIDTHS } from "./timeline-state";

interface CareerAppDependencies {
  ingestion: CareerIngestionService;
  renderer: TimelineRenderer;
  session: CareerSession;
  downloads: DownloadService;
}

interface DragState {
  pointerId: number;
  startX: number;
  left: number;
  active: boolean;
}

function isElement(value: EventTarget | null): value is Element {
  return value instanceof Element;
}

function safeImportError(error: unknown, locale: TimelineState["locale"]): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "PasswordException"
  ) {
    return t(locale, "error.password");
  }
  if (error instanceof Error) {
    if (/^The selected file is empty/.test(error.message)) {
      return t(locale, "error.empty");
    }
    if (/does not contain a PDF header/.test(error.message)) {
      return t(locale, "error.header");
    }
    const size = /too large.*?(\d+)\s*MB/i.exec(error.message);
    if (size) {
      return t(locale, "error.tooLarge", { megabytes: size[1] ?? 25 });
    }
    const pages = /too many pages.*?(\d+)\s*pages/i.exec(error.message);
    if (pages) {
      return t(locale, "error.tooManyPages", { pages: pages[1] ?? 100 });
    }
    if (/No supported .*mycareer\.be layout/i.test(error.message)) {
      return t(locale, "error.unsupportedLanguage");
    }
  }
  return t(locale, "error.unknown");
}

function importErrorCode(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "PasswordException"
  ) {
    return "password";
  }
  if (!(error instanceof Error)) return "content";
  const coded = /\[(row-[a-z-]+|table-[a-z-]+)\]/.exec(error.message);
  if (coded?.[1]) return coded[1];
  if ("diagnosticCode" in error && typeof error.diagnosticCode === "string") {
    return error.diagnosticCode;
  }
  if (/empty/.test(error.message)) return "empty";
  if (/PDF header/.test(error.message)) return "header";
  if (/too large/.test(error.message)) return "size";
  if (/too many pages/.test(error.message)) return "pages";
  if (/layout was detected/.test(error.message)) return "language";
  if (/unsupported career table/.test(error.message)) return "table";
  if (/unsupported career table labels/.test(error.message)) return "columns";
  if (/unsupported table columns/.test(error.message)) return "columns";
  if (/dated fields could not be mapped/.test(error.message)) return "dates";
  if (/missing or unrecognised/.test(error.message)) return "row";
  if (/different career-owner/.test(error.message)) return "owner";
  if (/Conflicting annual statuses/.test(error.message)) return "status";
  return "content";
}

export class CareerApp {
  private readonly ingestion: CareerIngestionService;
  private readonly renderer: TimelineRenderer;
  private readonly session: CareerSession;
  private readonly downloads: DownloadService;
  private readonly viewport = byId<HTMLDivElement>("timeline-viewport");
  private readonly inspector = byId<HTMLElement>("record-inspector");
  private readonly upload = byId<HTMLInputElement>("pdf-upload");
  private readonly exportMenu = byId<HTMLDetailsElement>("export-menu");
  private state: TimelineState;
  private scrollFrame = false;
  private drag: DragState | null = null;
  private notesBeforePrint = false;

  constructor(dependencies: CareerAppDependencies) {
    this.ingestion = dependencies.ingestion;
    this.renderer = dependencies.renderer;
    this.session = dependencies.session;
    this.downloads = dependencies.downloads;
    const initial = this.session.resetToDemo();
    this.state = createTimelineState(initial);
  }

  start(): void {
    applyStaticTranslations(this.state.locale);
    byId<HTMLSelectElement>("app-language").value = this.state.locale;
    this.bindEvents();
    this.load(this.session.model, false);
    document.documentElement.dataset.timelineReady = "true";
  }

  private load(model: CareerModel, imported: boolean): void {
    const locale = this.state?.locale ?? DEFAULT_UI_LOCALE;
    this.session.clear();
    this.renderer.clear();
    this.session.replace(model);
    this.state = createTimelineState(model, locale);
    this.renderer.setModel(model, this.state);
    this.renderer.updateZoomControls(this.state);
    this.renderer.scrollToYear(this.state.year, this.state, "auto");
    byId("import-status").textContent = imported
      ? t(locale, "import.success", {
          filename: model.source.filename,
          rows: model.getStats().sourceRows,
          summaries: model.getStats().statusYears
        })
      : t(locale, "app.demoStatus");
  }

  private bindEvents(): void {
    window.addEventListener("error", () => this.reportAppError());
    window.addEventListener("unhandledrejection", () => this.reportAppError());
    byId<HTMLSelectElement>("app-language").addEventListener(
      "change",
      async (event) => {
        const locale = (event.currentTarget as HTMLSelectElement).value;
        if (!isUiLocale(locale)) return;
        await loadMessageCatalog(locale);
        this.state.locale = locale;
        this.renderer.renderLocale(this.state);
        this.renderer.updateZoomControls(this.state);
        byId("import-status").textContent = this.session.model.source.isDemo
          ? t(locale, "app.demoStatus")
          : t(locale, "import.success", {
              filename: this.session.model.source.filename,
              rows: this.session.model.getStats().sourceRows,
              summaries: this.session.model.getStats().statusYears
            });
        byId<HTMLSelectElement>("app-language").value = locale;
      }
    );

    byId<HTMLInputElement>("timeline-search").addEventListener("input", (event) => {
      this.state.query = (event.currentTarget as HTMLInputElement).value;
      this.applyFilters(this.state.query.trim().length > 0);
    });
    byId("clear-search").addEventListener("click", () => {
      this.state.query = "";
      byId<HTMLInputElement>("timeline-search").value = "";
      this.applyFilters();
      byId("timeline-search").focus();
    });
    byId("category-filters").addEventListener("change", (event) => {
      const input = event.target;
      if (
        !(input instanceof HTMLInputElement) ||
        !(input.value in this.renderer.career.categories)
      ) {
        return;
      }
      const category = input.value as keyof typeof this.renderer.career.categories;
      if (input.checked) this.state.enabled.add(category);
      else this.state.enabled.delete(category);
      this.applyFilters();
    });
    byId("reset-filters").addEventListener("click", () => this.resetFilters());
    byId("reset-empty").addEventListener("click", () => this.resetFilters());
    byId<HTMLSelectElement>("jump-year").addEventListener("change", (event) => {
      this.selectYear(Number((event.currentTarget as HTMLSelectElement).value));
    });
    byId("go-first").addEventListener("click", () =>
      this.selectYear(this.renderer.career.source.firstYear)
    );
    byId("go-latest").addEventListener("click", () =>
      this.selectYear(this.renderer.career.source.lastYear)
    );
    byId("scroll-back").addEventListener("click", () =>
      this.viewport.scrollBy({
        left: -this.viewport.clientWidth * 0.8,
        behavior: this.scrollBehavior()
      })
    );
    byId("scroll-forward").addEventListener("click", () =>
      this.viewport.scrollBy({
        left: this.viewport.clientWidth * 0.8,
        behavior: this.scrollBehavior()
      })
    );
    byId("zoom-out").addEventListener("click", () =>
      this.renderer.zoomBy(-1, this.state)
    );
    byId("zoom-in").addEventListener("click", () =>
      this.renderer.zoomBy(1, this.state)
    );
    byId("open-guide").addEventListener("click", () => this.openGuide());
    byId("source-dialog").addEventListener("click", (event) => {
      if (isElement(event.target) && event.target.closest("button[data-close-guide]")) {
        byId<HTMLDialogElement>("source-dialog").close();
      }
    });

    this.viewport.addEventListener("click", (event) =>
      this.handleRecordOrYearClick(event)
    );
    this.inspector.addEventListener("click", (event) => {
      if (!isElement(event.target)) return;
      const financialToggle = event.target.closest("button[data-toggle-financial]");
      if (financialToggle) {
        this.state.financialValuesVisible = !this.state.financialValuesVisible;
        this.renderer.renderInspector(this.state);
        return;
      }
      const button = event.target.closest<HTMLButtonElement>("button[data-record]");
      if (button?.dataset.record) this.selectRecord(button.dataset.record, true);
      else if (event.target.closest("button[data-guide]")) this.openGuide();
    });
    byId("overview-years").addEventListener("click", (event) =>
      this.handleRecordOrYearClick(event)
    );
    byId("employer-directory").addEventListener("click", (event) => {
      if (!isElement(event.target)) return;
      const button = event.target.closest<HTMLButtonElement>("button[data-employer]");
      const employer = button?.dataset.employer
        ? this.renderer.career.employers[button.dataset.employer]?.name
        : undefined;
      if (!employer) return;
      this.state.query = employer;
      byId<HTMLInputElement>("timeline-search").value = employer;
      this.applyFilters(true);
    });

    this.viewport.addEventListener("scroll", () => this.scheduleViewUpdate());
    new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) this.renderer.handleResize(width, this.state);
    }).observe(this.viewport);
    this.viewport.addEventListener("keydown", (event) => this.handleTimelineKey(event));
    this.viewport.addEventListener("pointerdown", (event) => this.startDrag(event));
    this.viewport.addEventListener("pointermove", (event) => this.moveDrag(event));
    this.viewport.addEventListener("pointerup", (event) => this.endDrag(event));
    this.viewport.addEventListener("pointercancel", (event) => this.endDrag(event));
    this.viewport.addEventListener("pointerleave", (event) => {
      if (this.drag && !this.drag.active) this.endDrag(event);
    });

    byId("export-csv").addEventListener(
      "click",
      () => void this.exportWith("csv", false)
    );
    byId("export-json").addEventListener(
      "click",
      () => void this.exportWith("json", false)
    );
    byId("export-sensitive-csv").addEventListener(
      "click",
      () => void this.exportWith("csv", true)
    );
    byId("export-sensitive-json").addEventListener(
      "click",
      () => void this.exportWith("json", true)
    );
    byId("print-view").addEventListener("click", () => {
      this.exportMenu.open = false;
      window.print();
    });
    window.addEventListener("beforeprint", () => {
      this.notesBeforePrint = byId<HTMLDetailsElement>("reading-notes").open;
      byId<HTMLDetailsElement>("reading-notes").open = true;
    });
    window.addEventListener("afterprint", () => {
      byId<HTMLDetailsElement>("reading-notes").open = this.notesBeforePrint;
    });
    document.addEventListener("click", (event) => {
      if (event.target instanceof Node && !this.exportMenu.contains(event.target)) {
        this.exportMenu.open = false;
      }
    });

    this.upload.addEventListener("change", () => void this.importFile());
    byId("load-demo").addEventListener("click", () => this.resetDemo());
  }

  private reportAppError(): void {
    const banner = byId("app-error");
    banner.textContent = t(this.state.locale, "appError");
    banner.hidden = false;
  }

  private async exportWith(format: "csv" | "json", sensitive: boolean): Promise<void> {
    const exporter =
      format === "csv"
        ? new (await import("../exporters/csv-exporter")).CsvCareerExporter()
        : new (await import("../exporters/json-exporter")).JsonCareerExporter();
    const artifact = exporter.export(this.session.model, {
      includeSensitiveFinancialValues: sensitive,
      locale: this.state.locale
    });
    this.downloads.download(artifact);
    this.exportMenu.open = false;
  }

  private resetFilters(): void {
    this.state = createTimelineState(this.session.model, this.state.locale);
    byId<HTMLInputElement>("timeline-search").value = "";
    this.renderer.renderFilters(this.state);
    this.renderer.updateZoomControls(this.state);
    this.applyFilters();
    this.renderer.scrollToYear(this.state.year, this.state);
  }

  private applyFilters(jumpToMatch = false): void {
    this.renderer.renderTimeline(this.state);
    if (jumpToMatch) {
      const year = this.renderer.allYears.find(
        (candidate) =>
          this.renderer.visibleSummaryYears.has(candidate) ||
          this.renderer.visibleGroups.some((record) => record.year === candidate)
      );
      if (year !== undefined) {
        const record = this.renderer.visibleGroups.find(
          (candidate) => candidate.year === year
        );
        if (record) this.selectRecord(record.id, true);
        else this.selectYear(year);
      } else {
        this.renderer.renderInspector(this.state);
        this.renderer.updateSelection(this.state);
      }
    } else {
      this.renderer.renderInspector(this.state);
      this.renderer.updateSelection(this.state);
    }
  }

  private selectYear(year: number, scroll = true): void {
    if (!this.renderer.allYears.includes(year)) {
      throw new Error(`Unknown timeline year: ${year}`);
    }
    this.state.year = year;
    this.state.recordId = null;
    this.renderer.updateSelection(this.state);
    this.renderer.renderInspector(this.state);
    if (scroll) this.renderer.scrollToYear(year, this.state);
  }

  private selectRecord(id: string, scroll = false): void {
    const record = this.renderer.visibleGroups.find((candidate) => candidate.id === id);
    if (!record) {
      throw new Error(`Record is not visible with the current filters: ${id}`);
    }
    this.state.year = record.year;
    this.state.recordId = record.id;
    this.renderer.updateSelection(this.state);
    this.renderer.renderInspector(this.state);
    if (scroll) this.renderer.scrollToYear(record.year, this.state);
  }

  private openGuide(): void {
    byId<HTMLDialogElement>("source-dialog").showModal();
  }

  private handleRecordOrYearClick(event: MouseEvent): void {
    if (!isElement(event.target)) return;
    const recordButton = event.target.closest<HTMLButtonElement>("button[data-record]");
    const yearButton = event.target.closest<HTMLButtonElement>("button[data-year]");
    if (recordButton?.dataset.record) {
      this.selectRecord(recordButton.dataset.record);
    } else if (yearButton?.dataset.year) {
      this.selectYear(Number(yearButton.dataset.year));
    } else if (event.target.closest("button[data-guide]")) {
      this.openGuide();
    }
  }

  private handleTimelineKey(event: KeyboardEvent): void {
    if (event.target !== this.viewport) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const width = ZOOM_WIDTHS[this.state.zoom] ?? ZOOM_WIDTHS[1];
      this.viewport.scrollBy({
        left: width * (event.key === "ArrowLeft" ? -1 : 1),
        behavior: "auto"
      });
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      this.selectYear(
        event.key === "Home"
          ? this.renderer.career.source.firstYear
          : this.renderer.career.source.lastYear
      );
    }
  }

  private startDrag(event: PointerEvent): void {
    if (
      event.pointerType !== "mouse" ||
      event.button !== 0 ||
      (isElement(event.target) && event.target.closest("button, a, input, select"))
    ) {
      return;
    }
    this.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      left: this.viewport.scrollLeft,
      active: false
    };
  }

  private moveDrag(event: PointerEvent): void {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    const distance = event.clientX - this.drag.startX;
    if (!this.drag.active && Math.abs(distance) > 5) {
      this.drag.active = true;
      this.viewport.setPointerCapture(event.pointerId);
      this.viewport.classList.add("dragging");
    }
    if (this.drag.active) {
      event.preventDefault();
      this.viewport.scrollLeft = this.drag.left - distance;
    }
  }

  private endDrag(event: PointerEvent): void {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    if (this.viewport.hasPointerCapture(event.pointerId)) {
      this.viewport.releasePointerCapture(event.pointerId);
    }
    this.viewport.classList.remove("dragging");
    this.drag = null;
  }

  private scheduleViewUpdate(): void {
    if (this.scrollFrame) return;
    this.scrollFrame = true;
    window.requestAnimationFrame(() => {
      this.renderer.updateView(this.state);
      this.scrollFrame = false;
    });
  }

  private async importFile(): Promise<void> {
    const file = this.upload.files?.[0];
    if (!file) return;
    this.upload.disabled = true;
    this.state.financialValuesVisible = false;
    this.renderer.renderInspector(this.state);
    byId<HTMLButtonElement>("load-demo").disabled = true;
    byId("import-error").hidden = true;
    byId("import-progress").hidden = false;
    byId("import-panel").setAttribute("aria-busy", "true");

    try {
      const model = await this.ingestion.import(file, (progress) => {
        byId("import-status").textContent =
          progress.code === "page"
            ? t(this.state.locale, "import.progressPage", {
                current: progress.current,
                total: progress.total
              })
            : progress.code === "validating"
              ? t(this.state.locale, "import.progressValidating")
              : t(this.state.locale, "import.progressReading");
        const progressElement = byId<HTMLProgressElement>("pdf-progress");
        if (progress.total) {
          progressElement.max = progress.total;
          progressElement.value = progress.current;
        } else {
          progressElement.removeAttribute("value");
        }
      });
      this.load(model, true);
    } catch (error) {
      const message = safeImportError(error, this.state.locale);
      byId("import-error").dataset.code = importErrorCode(error);
      byId("import-error").textContent = t(this.state.locale, "import.error", {
        message
      });
      byId("import-error").hidden = false;
      byId("import-status").textContent = t(this.state.locale, "import.failed");
    } finally {
      this.upload.value = "";
      this.upload.disabled = false;
      byId<HTMLButtonElement>("load-demo").disabled = false;
      byId("import-progress").hidden = true;
      byId("import-panel").setAttribute("aria-busy", "false");
    }
  }

  private resetDemo(): void {
    byId("import-error").hidden = true;
    const model = this.session.resetToDemo();
    this.load(model, false);
  }

  private scrollBehavior(): ScrollBehavior {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";
  }
}
