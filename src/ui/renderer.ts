import type { CareerModel } from "../domain/career-model";
import { calendarDays } from "../domain/dates";
import {
  CATEGORY_INFO,
  RECORD_CATEGORY_ORDER,
  type CareerStats,
  type GroupedCareerRecord,
  type NormalizedCareerRecord,
  type YearInfo
} from "../domain/types";
import {
  applyStaticTranslations,
  categoryLabel,
  descriptionsLabel,
  documentLanguage,
  financialFieldLabel,
  formatAmount,
  formatDate,
  formatNumber,
  periodLabel,
  sourceLanguageLabel,
  statusLabel,
  t,
  workTimeLabel
} from "../i18n/i18n";
import { byId, escapeHtml, icon } from "./dom";
import type { TimelineState } from "./timeline-state";
import { ZOOM_WIDTHS } from "./timeline-state";

function formatStat(value: number | null, locale: TimelineState["locale"]): string {
  return value === null ? "-" : formatNumber(value, locale);
}

export class TimelineRenderer {
  private model: CareerModel | null = null;
  private stats: CareerStats | null = null;
  private years: number[] = [];
  private info = new Map<number, YearInfo>();
  private groupedRecords: GroupedCareerRecord[] = [];
  private records = new Set<GroupedCareerRecord>();
  private summaryYears = new Set<number>();
  private viewportWidth = 0;
  private viewFrame = false;

  private readonly viewport = byId<HTMLDivElement>("timeline-viewport");
  private readonly track = byId<HTMLDivElement>("timeline-track");
  private readonly inspector = byId<HTMLElement>("record-inspector");

  get career(): CareerModel {
    if (!this.model) throw new Error("No career model is rendered");
    return this.model;
  }

  get allYears(): readonly number[] {
    return this.years;
  }

  get groups(): readonly GroupedCareerRecord[] {
    return this.groupedRecords;
  }

  get visibleGroups(): readonly GroupedCareerRecord[] {
    return Array.from(this.records);
  }

  get visibleSummaryYears(): ReadonlySet<number> {
    return this.summaryYears;
  }

  get sourceStats(): CareerStats {
    if (!this.stats) throw new Error("No career statistics are rendered");
    return this.stats;
  }

  setModel(model: CareerModel, state: TimelineState): void {
    this.model = model;
    this.stats = model.getStats();
    this.years = Array.from(
      { length: this.stats.calendarYears },
      (_, index) => model.source.firstYear + index
    );
    this.info = new Map(this.years.map((year) => [year, model.getYearInfo(year)]));
    this.groupedRecords = model
      .groupRecords()
      .sort(
        (left, right) =>
          left.year - right.year ||
          RECORD_CATEGORY_ORDER.indexOf(left.category) -
            RECORD_CATEGORY_ORDER.indexOf(right.category) ||
          left.from.localeCompare(right.from)
      );

    this.renderSourceHeader(state);
    this.renderFilters(state);
    this.renderDirectory(state.locale);
    this.render(state);
  }

  clear(): void {
    this.model = null;
    this.stats = null;
    this.years = [];
    this.info.clear();
    this.groupedRecords = [];
    this.records.clear();
    this.summaryYears.clear();
    this.track.replaceChildren();
    this.inspector.replaceChildren();
  }

  render(state: TimelineState): void {
    applyStaticTranslations(state.locale);
    document.documentElement.lang = documentLanguage(state.locale);
    this.renderTimeline(state);
    this.renderInspector(state);
    this.updateSelection(state);
  }

  renderLocale(state: TimelineState): void {
    applyStaticTranslations(state.locale);
    document.documentElement.lang = documentLanguage(state.locale);
    this.renderSourceHeader(state);
    this.renderFilters(state);
    this.renderDirectory(state.locale);
    this.render(state);
  }

  renderFilters(state: TimelineState): void {
    byId("category-filters").innerHTML = Object.entries(CATEGORY_INFO)
      .map(
        ([key]) =>
          `<label class="filter-chip" data-category="${key}"><input type="checkbox" value="${key}" ${
            state.enabled.has(key as keyof typeof CATEGORY_INFO) ? "checked" : ""
          }><span class="category-dot" aria-hidden="true"></span>${escapeHtml(
            categoryLabel(key as keyof typeof CATEGORY_INFO, state.locale)
          )}</label>`
      )
      .join("");
  }

  renderTimeline(state: TimelineState): void {
    this.records = new Set(
      this.groupedRecords.filter(
        (record) =>
          state.enabled.has(record.category) &&
          this.career.matchesRecord(record, state.query, state.locale)
      )
    );
    this.summaryYears = new Set(
      this.years.filter((year) => this.summaryMatches(this.info.get(year), state))
    );

    if (
      state.recordId &&
      !this.visibleGroups.some((record) => record.id === state.recordId)
    ) {
      state.recordId = null;
    }

    this.track.innerHTML = this.years
      .map((year) => this.renderYearColumn(year, state))
      .join("");
    this.scrollToYear(state.year, state, "auto");

    const sourceRows = this.visibleGroups.reduce(
      (sum, record) => sum + record.occurrences,
      0
    );
    byId("visible-meta").textContent = t(state.locale, "visible.meta", {
      visibleRows: sourceRows,
      allRows: this.sourceStats.sourceRows,
      visibleSummaries: this.summaryYears.size,
      allSummaries: this.sourceStats.statusYears
    });
    byId("no-results").hidden = sourceRows > 0 || this.summaryYears.size > 0;
    byId("clear-search").hidden = state.query.length === 0;
    this.renderOverview(state);
    this.scheduleViewUpdate(state);
    this.updateDirectorySelection(state);
  }

  renderInspector(state: TimelineState): void {
    if (!this.model) return;
    const record = state.recordId
      ? this.groupedRecords.find((candidate) => candidate.id === state.recordId)
      : null;
    if (record) {
      this.renderRecordInspector(record, state);
      return;
    }
    const info = this.info.get(state.year);
    if (info) this.renderYearInspector(info, state);
  }

  renderDirectory(locale: TimelineState["locale"]): void {
    const entries = Object.entries(this.career.employers)
      .map(([legal, employer]) => {
        const records = this.career.records.filter(
          (record) => record.employer === legal
        );
        return {
          legal,
          employer,
          records,
          firstDate: records.map((record) => record.from).sort()[0] ?? "9999-12-31"
        };
      })
      .sort((left, right) => left.firstDate.localeCompare(right.firstDate));

    byId("employer-directory").innerHTML = entries
      .map(
        ({ legal, employer, records }) =>
          `<button class="employer-button" type="button" data-employer="${escapeHtml(
            legal
          )}" title="${escapeHtml(legal)}">${this.avatar({
            employer: legal
          })}<span><span class="employer-directory-name">${escapeHtml(
            employer.name
          )}</span><span class="employer-directory-count">${t(
            locale,
            "summary.sourceRows",
            { count: records.length }
          )}</span></span></button>`
      )
      .join("");
  }

  updateSelection(state: TimelineState): void {
    document.querySelectorAll<HTMLElement>(".year-column").forEach((node) => {
      node.classList.toggle(
        "selected-year",
        Number(node.dataset.columnYear) === state.year
      );
    });
    document.querySelectorAll<HTMLElement>(".record-card").forEach((node) => {
      const selected = node.dataset.record === state.recordId;
      node.classList.toggle("selected", selected);
      node.setAttribute("aria-pressed", String(selected));
    });
    document
      .querySelectorAll<HTMLElement>(".year-title, .overview-year")
      .forEach((node) => {
        const selected = Number(node.dataset.year) === state.year;
        node.classList.toggle("active", selected);
        node.setAttribute("aria-pressed", String(selected));
      });
    byId<HTMLSelectElement>("jump-year").value = String(state.year);
  }

  scrollToYear(
    year: number,
    state: TimelineState,
    behavior: ScrollBehavior = "smooth"
  ): void {
    const index = this.years.indexOf(year);
    if (index < 0) throw new Error(`Year outside the timeline: ${year}`);
    if (this.viewportWidth === 0) {
      window.requestAnimationFrame(() => this.scrollToYear(year, state, behavior));
      return;
    }
    const width = ZOOM_WIDTHS[state.zoom] ?? ZOOM_WIDTHS[1];
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.viewport.scrollTo({
      left: index * width - (this.viewportWidth - width) / 2,
      top: 0,
      behavior: reduceMotion ? "auto" : behavior
    });
  }

  updateZoomControls(state: TimelineState): void {
    const width = ZOOM_WIDTHS[state.zoom] ?? ZOOM_WIDTHS[1];
    this.track.style.setProperty("--year-width", `${width}px`);
    byId("zoom-value").textContent = `${Math.round((width / ZOOM_WIDTHS[1]) * 100)}%`;
    byId<HTMLButtonElement>("zoom-out").disabled = state.zoom === 0;
    byId<HTMLButtonElement>("zoom-in").disabled = state.zoom === ZOOM_WIDTHS.length - 1;
  }

  updateView(state: TimelineState): void {
    const width = ZOOM_WIDTHS[state.zoom] ?? ZOOM_WIDTHS[1];
    const total = this.years.length * width;
    if (!total || !this.viewportWidth) return;
    const scrollLeft = this.viewport.scrollLeft;
    const first = Math.max(
      0,
      Math.min(this.years.length - 1, Math.floor(scrollLeft / width))
    );
    const last = Math.max(
      first,
      Math.min(
        this.years.length - 1,
        Math.floor((scrollLeft + this.viewportWidth - 1) / width)
      )
    );
    byId("visible-range").textContent = `${this.years[first]} – ${this.years[last]}`;
    const overviewWindow = byId<HTMLElement>("overview-window");
    overviewWindow.style.left = `${(scrollLeft / total) * 100}%`;
    overviewWindow.style.width = `${Math.min(
      100,
      (this.viewportWidth / total) * 100
    )}%`;
    byId<HTMLButtonElement>("scroll-back").disabled = scrollLeft <= 1;
    byId<HTMLButtonElement>("scroll-forward").disabled =
      scrollLeft + this.viewportWidth >= total - 1;
  }

  handleResize(width: number, state: TimelineState): void {
    this.viewportWidth = width;
    this.scheduleViewUpdate(state);
  }

  zoomBy(direction: -1 | 1, state: TimelineState): void {
    const next = Math.max(0, Math.min(ZOOM_WIDTHS.length - 1, state.zoom + direction));
    if (next === state.zoom) return;
    const previousWidth = ZOOM_WIDTHS[state.zoom] ?? ZOOM_WIDTHS[1];
    const nextWidth = ZOOM_WIDTHS[next] ?? ZOOM_WIDTHS[1];
    const center = (this.viewport.scrollLeft + this.viewportWidth / 2) / previousWidth;
    state.zoom = next;
    this.updateZoomControls(state);
    this.viewport.scrollLeft = center * nextWidth - this.viewportWidth / 2;
    this.updateView(state);
  }

  private scheduleViewUpdate(state: TimelineState): void {
    if (this.viewFrame) return;
    this.viewFrame = true;
    window.requestAnimationFrame(() => {
      this.viewFrame = false;
      this.updateView(state);
    });
  }

  private renderSourceHeader(state: TimelineState): void {
    const model = this.career;
    const stats = this.sourceStats;
    const range = `${model.source.firstYear} - ${model.source.lastYear}`;
    const locale = state.locale;
    byId("owner-name").textContent = model.source.person;
    byId("source-mode").textContent = model.source.isDemo
      ? t(locale, "app.fictionalDemo")
      : t(locale, "app.importedPdf");
    byId("source-mode").classList.toggle("imported", !model.source.isDemo);
    byId("source-label").textContent = model.source.isDemo
      ? t(locale, "source.demoLabel")
      : t(locale, "source.importedLabel", {
          publisher: model.source.publisher
        });
    byId("range-first").textContent = String(model.source.firstYear);
    byId("range-last").textContent = String(model.source.lastYear);
    byId("footer-range").textContent = range;
    byId("calendar-years-note").textContent = t(locale, "source.rangeNote", { range });
    byId("status-years-note").textContent = t(locale, "source.statusYearsNote", {
      count: stats.statusYears
    });
    byId("overview").setAttribute(
      "aria-label",
      t(locale, "timeline.overview", { range })
    );
    byId("stat-years").textContent = String(stats.calendarYears);
    byId("stat-employers").textContent = String(stats.employers);
    byId("stat-records").textContent = String(stats.sourceRows);
    byId("stat-status").textContent = String(stats.statusYears);
    this.renderDayStats(
      "activity",
      stats.activityDays.reportedDays,
      stats.activityDays.reportedRows,
      stats.activityDays.calendarDays,
      stats.activityDays.intervalRows,
      locale
    );
    this.renderDayStats(
      "leave",
      stats.leaveDays.reportedDays,
      stats.leaveDays.reportedRows,
      stats.leaveDays.calendarDays,
      stats.leaveDays.intervalRows,
      locale
    );
    byId("stat-activity-years").textContent = formatStat(stats.activityYears, locale);
    byId("stat-leave-types").textContent = formatStat(stats.leaveTypes, locale);
    byId("stat-overlap-days").textContent = formatStat(stats.overlapDays, locale);
    byId("overlap-days-note").textContent =
      stats.overlapDays === null
        ? t(locale, "overlap.needsIntervals")
        : t(locale, "overlap.note");
    byId("stat-undetailed-years").textContent = formatStat(
      stats.missingYears + stats.summaryOnlyYears,
      locale
    );
    byId("undetailed-years-note").textContent = t(locale, "undetailed.note", {
      missing: stats.missingYears,
      summaryOnly: stats.summaryOnlyYears
    });
    byId("unique-record-note").textContent = t(locale, "source.rowsCards", {
      count: stats.uniqueRecords
    });
    byId("export-csv-note").textContent = t(locale, "source.safeExportNote", {
      rows: stats.sourceRows,
      summaries: stats.statusYears
    });
    byId("employer-heading-count").textContent = String(stats.employers);
    byId("source-page-count").textContent = t(
      locale,
      model.source.isDemo ? "source.demoPages" : "source.pdfPages",
      { count: model.source.pages }
    );
    byId("inline-source-filename").textContent = model.source.filename;
    byId("inline-source-pages").textContent = t(
      locale,
      model.source.isDemo ? "source.demoPages" : "source.pdfPages",
      { count: model.source.pages }
    );
    byId("guide-description").textContent = model.source.isDemo
      ? t(locale, "guide.demo")
      : t(locale, "guide.imported", { pages: model.source.pages });
    byId("dialog-source-filename").textContent = model.source.filename;
    byId<HTMLSelectElement>("jump-year").innerHTML = this.years
      .map(
        (year) =>
          `<option value="${year}">${year}${
            this.info.get(year)?.missing
              ? ` (${t(locale, "summary.notListedShort")})`
              : ""
          }</option>`
      )
      .join("");
    const notes = model
      .getSourceNotes(locale)
      .map((note) => `<li>${escapeHtml(note)}</li>`)
      .join("");
    byId("inline-notes").innerHTML = notes;
    byId("dialog-notes").innerHTML = notes;
    document.title = model.source.isDemo
      ? t(locale, "document.title.demo")
      : t(locale, "document.title.imported", { person: model.source.person });
    byId("source-language-label").textContent = model.source.isDemo
      ? sourceLanguageLabel("en", locale)
      : t(locale, "source.language", {
          language: sourceLanguageLabel(model.source.language, locale)
        });
  }

  private renderDayStats(
    category: "activity" | "leave",
    reportedDays: number | null,
    reportedRows: number,
    calendar: number | null,
    intervalRows: number,
    locale: TimelineState["locale"]
  ): void {
    byId(`stat-${category}-reported`).textContent = formatStat(reportedDays, locale);
    byId(`${category}-reported-note`).textContent =
      reportedDays === null
        ? t(locale, "days.noneReported")
        : t(locale, "days.reportedCount", { count: reportedRows });
    byId(`stat-${category}-calendar`).textContent = formatStat(calendar, locale);
    byId(`${category}-calendar-note`).textContent =
      calendar === null
        ? t(locale, "days.noneIntervals")
        : t(locale, "days.intervalCount", { count: intervalRows });
  }

  private avatar(
    record: {
      employer: string | null;
      category?: NormalizedCareerRecord["category"];
    },
    extraClass = ""
  ): string {
    if (!record.employer) {
      return `<span class="employer-avatar ${extraClass}" aria-hidden="true">${icon(
        CATEGORY_INFO[record.category ?? "financial"].icon
      )}</span>`;
    }
    const employer = this.career.employers[record.employer];
    return `<span class="employer-avatar ${extraClass}" style="--employer-color:${
      employer?.color ?? "#486b9a"
    }" aria-hidden="true">${escapeHtml(employer?.initials ?? "")}</span>`;
  }

  private pageLabel(
    page: number,
    short = false,
    locale: TimelineState["locale"] = "en-GB"
  ): string {
    return t(
      locale,
      short
        ? this.career.source.isDemo
          ? "source.pageShortDemo"
          : "source.pageShortPdf"
        : this.career.source.isDemo
          ? "source.pageDemo"
          : "source.pagePdf",
      { page }
    );
  }

  private summaryMatches(info: YearInfo | undefined, state: TimelineState): boolean {
    if (!info?.summary || !state.enabled.has("summary")) return false;
    const summary = state.enabled.has("leave")
      ? info.summary
      : { ...info.summary, flags: [] };
    return this.career.matchesYear(summary, state.query, state.locale);
  }

  private renderSummary(info: YearInfo, state: TimelineState): string {
    if (!this.summaryYears.has(info.year) || !info.summary) return "";
    const flags =
      state.enabled.has("leave") && !info.summaryOnly ? info.summary.flags : [];
    return `<button class="year-summary" data-year="${info.year}" type="button">
      <span class="year-summary-top"><span class="year-status">${icon(
        "document"
      )} ${escapeHtml(
        statusLabel(info.summary.statusKey ?? "unknown", state.locale)
      )}</span><span class="source-page">${this.pageLabel(
        info.summary.page,
        true,
        state.locale
      )}</span></span>
      <span class="year-summary-caption">${
        info.summaryOnly
          ? t(state.locale, "summary.yearStatus")
          : t(state.locale, "summary.annualStatus")
      }</span>
      ${
        flags.length
          ? `<span class="annual-flags">${flags
              .map(
                (_flag, index) =>
                  `<span class="annual-flag">${escapeHtml(
                    descriptionsLabel(
                      info.summary?.flagKeys?.[index] ?? ["unknown"],
                      state.locale
                    )
                  )}</span>`
              )
              .join("")}</span>`
          : ""
      }
    </button>`;
  }

  private microCalendar(
    info: YearInfo,
    records: GroupedCareerRecord[],
    state: TimelineState
  ): string {
    const bands = RECORD_CATEGORY_ORDER.filter((category) =>
      state.enabled.has(category)
    )
      .map((category) => {
        const spans = records
          .filter((record) => record.category === category)
          .map((record) => {
            const geometry = this.career.rangeGeometry(record);
            return `<span class="micro-span ${
              record.precision === "counted" ? "counted" : ""
            }" style="left:${geometry.left * 100}%;width:${
              geometry.width * 100
            }%" title="${escapeHtml(
              `${this.career.recordTitle(
                record,
                state.locale
              )}: ${this.career.formatRange(
                record,
                state.locale
              )}; ${this.career.periodText(record, state.locale)}${
                record.precision === "counted"
                  ? `; ${t(state.locale, "record.reportingWindow")}`
                  : ""
              }`
            )}"></span>`;
          })
          .join("");
        return `<div class="micro-lane" data-category="${category}">${spans}</div>`;
      })
      .join("");
    const monthLabels = [0, 3, 6, 9].map((month) =>
      new Intl.DateTimeFormat(state.locale, {
        month: "short",
        timeZone: "UTC"
      })
        .format(new Date(Date.UTC(2024, month, 1)))
        .toLocaleUpperCase()
    );
    return `<div class="micro-calendar" role="img" aria-label="${escapeHtml(
      t(state.locale, "timeline.dateBandsAria", { year: info.year })
    )}">
      <div class="month-ruler" aria-hidden="true">${monthLabels
        .map((month) => `<span>${escapeHtml(month)}</span>`)
        .join("")}</div>
      ${
        records.length
          ? bands
          : `<div class="micro-empty">${
              info.missing
                ? t(state.locale, "summary.notListed")
                : info.summaryOnly
                  ? t(state.locale, "timeline.noActivityDates")
                  : t(state.locale, "timeline.noVisibleBands")
            }</div>`
      }
    </div>`;
  }

  private renderRecordCard(record: GroupedCareerRecord, state: TimelineState): string {
    const category = CATEGORY_INFO[record.category];
    const description =
      record.workTime !== null
        ? workTimeLabel(record.workTimeKey, record.workTimeRatio, state.locale)
        : record.category === "financial"
          ? record.financialDetails.length > 0
            ? t(state.locale, "record.fieldsHidden", {
                count: record.financialDetails.length
              })
            : t(state.locale, "record.additionalFinancial")
          : record.category === "student"
            ? t(state.locale, "record.workTimeMissing")
            : descriptionsLabel(record.descriptionKeys, state.locale);
    const overlapNotes = this.career.getOverlapNotes(record, state.locale);
    return `<button type="button" class="record-card ${
      state.recordId === record.id ? "selected" : ""
    }" data-record="${record.id}" data-category="${
      record.category
    }" aria-pressed="${state.recordId === record.id}">
      <span class="card-label-line"><span class="card-category">${icon(
        category.icon
      )}${escapeHtml(
        categoryLabel(record.category, state.locale)
      )}</span><span class="source-page">${this.pageLabel(
        record.page,
        true,
        state.locale
      )}</span></span>
      <span class="card-title-line">${
        record.employer
          ? this.avatar(record)
          : `<span class="leave-title-icon" aria-hidden="true">${icon("pause")}</span>`
      }<span class="record-title">${escapeHtml(
        this.career.recordTitle(record, state.locale)
      )}</span></span>
      <span class="card-dates">${escapeHtml(
        this.career.formatRange(record, state.locale)
      )}</span>
      <span class="card-description">${escapeHtml(description)}</span>
      ${
        record.financialDetails.length > 0
          ? `<span class="financial-labels">${record.financialDetails
              .map((detail) =>
                escapeHtml(
                  detail.key
                    ? financialFieldLabel(detail.key, state.locale)
                    : detail.label
                )
              )
              .join(" · ")}</span>`
          : ""
      }
      <span class="card-footer"><span class="period-pill">${escapeHtml(
        this.career.periodText(record, state.locale)
      )}</span>${icon("arrow")}</span>
      ${
        record.precision === "counted"
          ? `<span class="counted-note">${t(
              state.locale,
              "record.reportingWindow"
            )}</span>`
          : ""
      }
      ${
        record.occurrences > 1
          ? `<span class="duplicate-note">${icon("receipt")}${t(
              state.locale,
              "record.duplicates",
              {
                count: record.occurrences
              }
            )}</span>`
          : ""
      }
      ${
        overlapNotes.length
          ? `<span class="overlap-note">${icon(
              "warning"
            )}${t(state.locale, "record.overlap")}</span>`
          : ""
      }
      ${
        record.id === this.career.latestActivity?.id
          ? `<span class="latest-note">${icon(
              "check"
            )}${t(state.locale, "record.latest")}</span>`
          : ""
      }
    </button>`;
  }

  private renderYearColumn(year: number, state: TimelineState): string {
    const info = this.info.get(year);
    if (!info) return "";
    const records = this.visibleGroups.filter((record) => record.year === year);
    const showSummary = this.summaryYears.has(year);
    const showMissing =
      info.missing && state.enabled.has("summary") && !state.query.trim();
    const count = info.records.reduce((sum, record) => sum + record.occurrences, 0);
    let body: string;
    if (showMissing) {
      body = `<div class="summary-placeholder">${icon("document")}<h3>${escapeHtml(
        t(state.locale, "summary.notListed")
      )}</h3><p>${escapeHtml(
        t(state.locale, "summary.notListed.detail", { year })
      )}</p></div>`;
    } else if (info.summaryOnly && showSummary && info.summary) {
      const flags = state.enabled.has("leave") ? info.summary.flags : [];
      body = `<div class="summary-placeholder">${icon("document")}<h3>${escapeHtml(
        t(state.locale, "summary.statusOnly")
      )}</h3><p>${escapeHtml(
        t(state.locale, "summary.statusOnly.detail", {
          status: statusLabel(info.summary.statusKey ?? "unknown", state.locale),
          year
        })
      )}</p>${
        flags.length
          ? `<ul class="summary-only-flags">${flags
              .map(
                (_flag, index) =>
                  `<li>${escapeHtml(
                    descriptionsLabel(
                      info.summary?.flagKeys?.[index] ?? ["unknown"],
                      state.locale
                    )
                  )}</li>`
              )
              .join("")}</ul>`
          : ""
      }</div>`;
    } else if (records.length) {
      body = `<div class="record-list">${records
        .map((record) => this.renderRecordCard(record, state))
        .join("")}</div>`;
    } else {
      body = `<div class="filtered-placeholder">${escapeHtml(
        t(state.locale, "summary.filtered")
      )}</div>`;
    }
    return `<article class="year-column ${state.year === year ? "selected-year" : ""} ${
      !records.length && !showSummary && !showMissing ? "no-match" : ""
    }" data-column-year="${year}" aria-label="${escapeHtml(
      t(state.locale, "summary.inspectYear", { year })
    )}">
      <div class="year-heading"><button class="year-title" data-year="${year}" type="button" aria-label="${escapeHtml(
        t(state.locale, "summary.inspectYear", { year })
      )}" aria-pressed="${
        state.year === year
      }">${year}</button><span class="year-detail-count">${
        info.missing
          ? t(state.locale, "summary.notListedShort")
          : info.summaryOnly
            ? t(state.locale, "summary.statusOnlyShort")
            : t(state.locale, "summary.sourceRows", { count })
      }</span><span class="year-dot" aria-hidden="true"></span></div>
      ${this.microCalendar(info, records, state)}${this.renderSummary(
        info,
        state
      )}${body}
    </article>`;
  }

  private renderOverview(state: TimelineState): void {
    const middle = this.years[Math.floor(this.years.length / 2)] ?? 0;
    const ticks = new Set([
      this.career.source.firstYear,
      this.career.source.lastYear,
      middle,
      ...this.years.filter((year) => year % 5 === 0)
    ]);
    const overview = byId("overview-years");
    overview.style.setProperty("--overview-year-count", String(this.years.length));
    overview.innerHTML = this.years
      .map((year) => {
        const info = this.info.get(year);
        if (!info) return "";
        const records = this.visibleGroups.filter((record) => record.year === year);
        const present = RECORD_CATEGORY_ORDER.filter((category) =>
          records.some((record) => record.category === category)
        );
        const stripes = present.length
          ? present.map((category) => `<i data-category="${category}"></i>`).join("")
          : this.summaryYears.has(year)
            ? '<i data-category="summary"></i>'
            : "";
        return `<button class="overview-year ${
          state.year === year ? "active" : ""
        } ${info.missing ? "missing" : ""} ${
          !records.length && !this.summaryYears.has(year) && !info.missing
            ? "dimmed"
            : ""
        }" data-year="${year}" type="button" aria-label="${t(
          state.locale,
          "timeline.jumpTo"
        )} ${year}${
          info.missing
            ? `; ${t(state.locale, "summary.notListedShort")}`
            : info.summaryOnly
              ? `; ${t(state.locale, "summary.statusOnlyShort")}`
              : `; ${t(state.locale, "summary.sourceRows", {
                  count: info.records.reduce(
                    (sum, record) => sum + record.occurrences,
                    0
                  )
                })}`
        }" aria-pressed="${state.year === year}"><span class="overview-stripes">${stripes}</span><span class="overview-year-label ${
          year === this.career.source.firstYear ||
          year === this.career.source.lastYear ||
          year === middle
            ? ""
            : "hide-small"
        }">${ticks.has(year) ? year : "&nbsp;"}</span></button>`;
      })
      .join("");
  }

  private relatedRecords(
    year: number,
    selectedId: string | null,
    locale: TimelineState["locale"]
  ): string {
    const records = this.visibleGroups.filter(
      (record) => record.year === year && record.id !== selectedId
    );
    if (!records.length) return "";
    return `<section class="inspector-related"><h3>${t(
      locale,
      selectedId ? "record.related" : "record.visibleInYear",
      { year }
    )}</h3>${records
      .map(
        (record) =>
          `<button class="related-record" type="button" data-record="${
            record.id
          }" data-category="${
            record.category
          }"><span class="category-dot" aria-hidden="true"></span><span>${escapeHtml(
            this.career.recordTitle(record, locale)
          )}<small>${escapeHtml(this.career.formatRange(record, locale))}${
            record.occurrences > 1
              ? ` | ${t(locale, "summary.sourceRows", {
                  count: record.occurrences
                })}`
              : ""
          }</small></span></button>`
      )
      .join("")}</section>`;
  }

  private renderRecordInspector(
    record: GroupedCareerRecord,
    state: TimelineState
  ): void {
    const category = CATEGORY_INFO[record.category];
    const counted = record.precision === "counted";
    const summary = this.info.get(record.year)?.summary;
    const status = summary
      ? statusLabel(summary.statusKey ?? "unknown", state.locale)
      : t(state.locale, "record.workTimeMissingFact");
    const section =
      record.category === "leave"
        ? categoryLabel("leave", state.locale)
        : record.category === "financial"
          ? categoryLabel("financial", state.locale)
          : `${categoryLabel("employment", state.locale)}${
              record.category === "student"
                ? ` / ${t(state.locale, "description.studentWork")}`
                : ""
            }`;
    const caveat = counted
      ? t(state.locale, "record.countedCaveat", {
          count: calendarDays(record.from, record.to)
        })
      : record.category === "financial"
        ? t(state.locale, "record.financialCaveat")
        : t(state.locale, "record.intervalCaveat");
    const note = counted
      ? t(state.locale, "record.countedNote", {
          count: record.reportedDays ?? 0
        })
      : record.category === "financial"
        ? t(state.locale, "record.financialNote")
        : t(state.locale, "record.intervalNote");
    const overlapNotes = this.career.getOverlapNotes(record, state.locale);
    const overlap = overlapNotes.length > 0;
    const financialDetails = record.financialDetails.length
      ? `<section class="financial-details" aria-label="${escapeHtml(
          t(state.locale, "record.financial.title")
        )}">
          <div class="financial-details-heading"><span><strong>${t(
            state.locale,
            "record.financial.title"
          )}</strong><small>${t(
            state.locale,
            "record.financial.localOnly"
          )}</small></span><button class="small-button" type="button" aria-pressed="${state.financialValuesVisible}" data-toggle-financial>${
            state.financialValuesVisible
              ? t(state.locale, "record.financial.hide")
              : t(state.locale, "record.financial.reveal")
          }</button></div>
          <dl>${record.financialDetails
            .map(
              (detail) =>
                `<div><dt>${escapeHtml(
                  detail.key
                    ? financialFieldLabel(detail.key, state.locale)
                    : detail.label
                )}</dt><dd class="${
                  state.financialValuesVisible ? "sensitive-value" : "redacted-value"
                }">${
                  state.financialValuesVisible
                    ? escapeHtml(
                        formatAmount(
                          detail.amount,
                          this.career.source.language,
                          state.locale
                        )
                      )
                    : t(state.locale, "record.financial.hidden")
                }</dd></div>`
            )
            .join("")}</dl>
        </section>`
      : "";

    this.inspector.dataset.category = record.category;
    this.inspector.innerHTML = `
      <div class="inspector-eyebrow"><span>${t(
        state.locale,
        "record.recordDetails"
      )}</span>${icon(category.icon)}</div>
      ${this.avatar(record, "inspector-avatar")}
      <h2>${escapeHtml(this.career.recordTitle(record, state.locale))}</h2>
      <p class="legal-name">${escapeHtml(
        record.employer || descriptionsLabel(record.descriptionKeys, state.locale)
      )}</p>
      <span class="inspector-category">${icon(category.icon)}${escapeHtml(
        categoryLabel(record.category, state.locale)
      )}</span>
      <div class="inspector-dates"><div><span class="field-label">${
        counted ? t(state.locale, "record.between") : t(state.locale, "record.from")
      }</span><span class="field-value">${escapeHtml(
        formatDate(record.from, state.locale)
      )}</span></div><div><span class="field-label">${
        counted ? t(state.locale, "record.and") : t(state.locale, "record.to")
      }</span><span class="field-value">${escapeHtml(
        formatDate(record.to, state.locale)
      )}</span></div></div>
      <div class="duration-highlight">${escapeHtml(
        this.career.periodText(record, state.locale)
      )}</div>
      <p class="duration-caveat">${escapeHtml(caveat)}</p>
      <dl class="inspector-facts">
        <div><dt>${t(
          state.locale,
          "record.yearStatus"
        )}</dt><dd>${escapeHtml(status)} (${record.year})</dd></div>
        ${
          record.category === "employment" || record.category === "student"
            ? `<div><dt>${t(state.locale, "record.workTime")}</dt><dd>${escapeHtml(
                record.workTime
                  ? workTimeLabel(
                      record.workTimeKey,
                      record.workTimeRatio,
                      state.locale
                    )
                  : t(state.locale, "record.workTimeMissingFact")
              )}</dd></div>`
            : ""
        }
        <div><dt>${t(state.locale, "record.datePrecision")}</dt><dd>${
          counted
            ? t(state.locale, "record.datePrecisionCounted")
            : t(state.locale, "record.datePrecisionInterval")
        }</dd></div>
        ${
          record.periodLabel
            ? `<div><dt>${t(state.locale, "record.periodLabel")}</dt><dd>${escapeHtml(
                periodLabel(record.periodLabelKey, state.locale)
              )} <span class="source-page">${t(
                state.locale,
                "record.sourceWording"
              )}</span></dd></div>`
            : ""
        }
        <div><dt>${t(
          state.locale,
          "record.sourceSection"
        )}</dt><dd>${escapeHtml(section)}</dd></div>
        ${
          record.category === "leave"
            ? `<div><dt>${t(state.locale, "export.description")}</dt><dd>${escapeHtml(
                descriptionsLabel(record.descriptionKeys, state.locale)
              )}</dd></div>`
            : ""
        }
        <div><dt>${t(state.locale, "record.sourcePage")}</dt><dd>${this.pageLabel(
          record.page,
          false,
          state.locale
        )} / ${this.career.source.pages}</dd></div>
        <div><dt>${t(state.locale, "record.sourceRows")}</dt><dd>${record.occurrences}${
          record.occurrences > 1
            ? ` ${t(state.locale, "record.multipleSourceRows")}`
            : ` ${t(state.locale, "record.singleSourceRow")}`
        }</dd></div>
      </dl>
      ${financialDetails}
      <div class="source-callout ${
        overlap ? "warning" : ""
      }"><strong>${icon(overlap ? "warning" : "info")}${
        overlap
          ? t(state.locale, "record.sourceOverlap")
          : t(state.locale, "record.sourceFidelity")
      }</strong><p>${escapeHtml(note)}</p>${[
        ...record.notes.map((text) =>
          text.includes("Financial values")
            ? t(state.locale, "note.financialValues")
            : t(state.locale, "note.noFinancialValues")
        ),
        ...overlapNotes
      ]
        .map((text) => `<p>${escapeHtml(text)}</p>`)
        .join("")}${
        record.occurrences > 1
          ? `<p>${t(state.locale, "record.repeatNote", {
              count: record.occurrences
            })}</p>`
          : ""
      }</div>
      <div class="source-row-ids">${t(
        state.locale,
        record.occurrences > 1 ? "record.sourceRowIds" : "record.sourceRowId"
      )}: ${record.sourceIds.map(escapeHtml).join(", ")}</div>
      <button class="text-button inspector-source-button" type="button" data-guide>${icon(
        "document"
      )}${t(state.locale, "record.sourceNotes")}</button>
        ${this.relatedRecords(record.year, record.id, state.locale)}`;
  }

  private renderYearInspector(info: YearInfo, state: TimelineState): void {
    const flags = info.summary && state.enabled.has("leave") ? info.summary.flags : [];
    this.inspector.dataset.category = "summary";
    this.inspector.innerHTML = `
      <div class="inspector-eyebrow"><span>${t(
        state.locale,
        "record.yearDetails"
      )}</span>${icon("document")}</div>
      <span class="employer-avatar inspector-avatar" aria-hidden="true">${icon(
        "calendar"
      )}</span>
      <h2>${info.year}</h2>
      <p class="legal-name">${
        info.missing
          ? t(state.locale, "summary.notListed")
          : t(state.locale, "year.status", {
              status: statusLabel(info.summary?.statusKey ?? "unknown", state.locale)
            })
      }</p>
      <span class="inspector-category">${icon("document")}${
        info.missing
          ? t(state.locale, "year.noRow")
          : info.summaryOnly
            ? t(state.locale, "year.summaryOnly")
            : t(state.locale, "year.summaryAndDetail")
      }</span>
      <p class="inspector-year-description">${
        info.missing
          ? t(state.locale, "year.missingDetail", { year: info.year })
          : info.summaryOnly
            ? t(state.locale, "year.statusOnlyDetail", {
                status: statusLabel(info.summary?.statusKey ?? "unknown", state.locale),
                year: info.year
              })
            : t(state.locale, "year.detailSummary", {
                cards: info.records.length,
                rows: info.records.reduce((sum, record) => sum + record.occurrences, 0)
              })
      }</p>
      ${
        flags.length
          ? `<span class="field-label">${t(
              state.locale,
              "year.annualFlags"
            )}</span><ul class="inspector-annual-flags">${flags
              .map(
                (_flag, index) =>
                  `<li>${escapeHtml(
                    descriptionsLabel(
                      info.summary?.flagKeys?.[index] ?? ["unknown"],
                      state.locale
                    )
                  )}</li>`
              )
              .join("")}</ul>${
              info.summaryOnly
                ? `<p class="duration-caveat">${t(
                    state.locale,
                    "year.noFlagDates"
                  )}</p>`
                : ""
            }`
          : ""
      }
      ${
        info.summary
          ? `<dl class="inspector-facts"><div><dt>${t(
              state.locale,
              "record.yearStatus"
            )}</dt><dd>${escapeHtml(
              statusLabel(info.summary.statusKey ?? "unknown", state.locale)
            )}</dd></div><div><dt>${t(
              state.locale,
              "year.summaryPage"
            )}</dt><dd>${this.pageLabel(
              info.summary.page,
              false,
              state.locale
            )} / ${this.career.source.pages}</dd></div><div><dt>${t(
              state.locale,
              "year.allPages"
            )}</dt><dd>${info.pages.join(", ")}</dd></div></dl>`
          : ""
      }
      <div class="source-callout"><strong>${icon(
        "info"
      )}${t(state.locale, "year.noAssumptions")}</strong><p>${t(
        state.locale,
        "year.noAssumptionsDetail"
      )}</p></div>
      <button class="text-button inspector-source-button" type="button" data-guide>${icon(
        "document"
      )}${t(state.locale, "record.sourceNotes")}</button>
      ${this.relatedRecords(info.year, null, state.locale)}`;
  }

  private updateDirectorySelection(state: TimelineState): void {
    document.querySelectorAll<HTMLElement>(".employer-button").forEach((button) => {
      const employer = this.career.employers[button.dataset.employer ?? ""];
      if (!employer) return;
      const active = [employer.name, button.dataset.employer]
        .filter((name): name is string => typeof name === "string")
        .some((name) => name.toLowerCase() === state.query.trim().toLowerCase());
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }
}
