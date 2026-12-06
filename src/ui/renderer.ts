import type { CareerModel } from "../domain/career-model";
import { calendarDays, formatDate } from "../domain/dates";
import {
  CATEGORY_INFO,
  RECORD_CATEGORY_ORDER,
  type CareerStats,
  type GroupedCareerRecord,
  type NormalizedCareerRecord,
  type YearInfo
} from "../domain/types";
import { byId, escapeHtml, icon } from "./dom";
import type { TimelineState } from "./timeline-state";
import { ZOOM_WIDTHS } from "./timeline-state";

function formatStat(value: number | null): string {
  return value === null ? "-" : value.toLocaleString("en-GB");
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

    this.renderSourceHeader();
    this.renderFilters(state);
    this.renderDirectory();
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
    this.renderTimeline(state);
    this.renderInspector(state);
    this.updateSelection(state);
  }

  renderFilters(state: TimelineState): void {
    byId("category-filters").innerHTML = Object.entries(CATEGORY_INFO)
      .map(
        ([key, category]) =>
          `<label class="filter-chip" data-category="${key}"><input type="checkbox" value="${key}" ${
            state.enabled.has(key as keyof typeof CATEGORY_INFO) ? "checked" : ""
          }><span class="category-dot" aria-hidden="true"></span>${escapeHtml(
            category.label
          )}</label>`
      )
      .join("");
  }

  renderTimeline(state: TimelineState): void {
    this.records = new Set(
      this.groupedRecords.filter(
        (record) =>
          state.enabled.has(record.category) &&
          this.career.matchesRecord(record, state.query)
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
    byId("visible-meta").textContent = `${sourceRows} / ${
      this.sourceStats.sourceRows
    } source rows | ${this.summaryYears.size} / ${
      this.sourceStats.statusYears
    } year summaries`;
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

  renderDirectory(): void {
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
          )}</span><span class="employer-directory-count">${
            records.length
          } source ${records.length === 1 ? "row" : "rows"}</span></span></button>`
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
    byId("visible-range").textContent = `${this.years[first]} - ${this.years[last]}`;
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

  private renderSourceHeader(): void {
    const model = this.career;
    const stats = this.sourceStats;
    const range = `${model.source.firstYear} - ${model.source.lastYear}`;
    byId("owner-name").textContent = model.source.person;
    byId("source-mode").textContent = model.source.isDemo
      ? "FICTIONAL DEMO"
      : "IMPORTED PDF";
    byId("source-mode").classList.toggle("imported", !model.source.isDemo);
    byId("source-label").textContent = model.source.isDemo
      ? "Fictional example - no personal data"
      : `From a ${model.source.publisher} PDF`;
    byId("range-first").textContent = String(model.source.firstYear);
    byId("range-last").textContent = String(model.source.lastYear);
    byId("footer-range").textContent = range;
    byId("calendar-years-note").textContent = `${range}, inclusive; not tenure`;
    byId("status-years-note").textContent =
      `${stats.statusYears} annual summaries as reported`;
    byId("overview").setAttribute("aria-label", `Navigate the full ${range} timeline`);
    byId("stat-years").textContent = String(stats.calendarYears);
    byId("stat-employers").textContent = String(stats.employers);
    byId("stat-records").textContent = String(stats.sourceRows);
    byId("stat-status").textContent = String(stats.statusYears);
    this.renderDayStats(
      "activity",
      stats.activityDays.reportedDays,
      stats.activityDays.reportedRows,
      stats.activityDays.calendarDays,
      stats.activityDays.intervalRows
    );
    this.renderDayStats(
      "leave",
      stats.leaveDays.reportedDays,
      stats.leaveDays.reportedRows,
      stats.leaveDays.calendarDays,
      stats.leaveDays.intervalRows
    );
    byId("stat-activity-years").textContent = formatStat(stats.activityYears);
    byId("stat-leave-types").textContent = formatStat(stats.leaveTypes);
    byId("stat-overlap-days").textContent = formatStat(stats.overlapDays);
    byId("overlap-days-note").textContent =
      stats.overlapDays === null
        ? "Needs dated activity and leave intervals"
        : "Unique dates shared by activity and leave intervals; not subtracted";
    byId("stat-undetailed-years").textContent = formatStat(
      stats.missingYears + stats.summaryOnlyYears
    );
    byId("undetailed-years-note").textContent =
      `${stats.missingYears} unlisted; ${stats.summaryOnlyYears} status-only. Not inferred career breaks.`;
    byId("unique-record-note").textContent =
      `${stats.uniqueRecords} cards; repeated rows preserved`;
    byId("export-csv-note").textContent =
      `All ${stats.sourceRows} rows + ${stats.statusYears} summaries; amounts redacted`;
    byId("employer-heading-count").textContent = String(stats.employers);
    byId("source-page-count").textContent =
      `${model.source.pages} ${model.source.isDemo ? "example" : "source"} pages`;
    byId("inline-source-filename").textContent = model.source.filename;
    byId("inline-source-pages").textContent =
      `${model.source.pages} ${model.source.isDemo ? "example" : "source"} pages`;
    byId("guide-description").textContent = model.source.isDemo
      ? "This is a fictional example, not anyone's actual career. Import your own English mycareer.be PDF to view its supplied intervals, counted days, and annual status summaries."
      : `This timeline transcribes your ${model.source.pages}-page career extract. It separates supplied intervals, counted days within reporting windows, and annual status summaries.`;
    byId("dialog-source-filename").textContent = model.source.filename;
    byId<HTMLSelectElement>("jump-year").innerHTML = this.years
      .map(
        (year) =>
          `<option value="${year}">${year}${
            this.info.get(year)?.missing ? " (not listed)" : ""
          }</option>`
      )
      .join("");
    const notes = model.source.notes
      .map((note) => `<li>${escapeHtml(note)}</li>`)
      .join("");
    byId("inline-notes").innerHTML = notes;
    byId("dialog-notes").innerHTML = notes;
    document.title = model.source.isDemo
      ? "Career Atlas | Fictional demo"
      : `Career Atlas | ${model.source.person}`;
  }

  private renderDayStats(
    category: "activity" | "leave",
    reportedDays: number | null,
    reportedRows: number,
    calendar: number | null,
    intervalRows: number
  ): void {
    byId(`stat-${category}-reported`).textContent = formatStat(reportedDays);
    byId(`${category}-reported-note`).textContent =
      reportedDays === null
        ? "No reported day counts supplied"
        : `Sum of ${reportedRows} distinct counted ${
            reportedRows === 1 ? "row" : "rows"
          } only; may overlap`;
    byId(`stat-${category}-calendar`).textContent = formatStat(calendar);
    byId(`${category}-calendar-note`).textContent =
      calendar === null
        ? "No FROM / TO intervals supplied"
        : `${intervalRows} distinct ${
            intervalRows === 1 ? "interval" : "intervals"
          }; overlapping dates counted once`;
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

  private pageLabel(page: number, short = false): string {
    if (short) return `${this.career.source.isDemo ? "Demo" : "PDF"} p.${page}`;
    return `${this.career.source.isDemo ? "Example page" : "Page"} ${page}`;
  }

  private summaryMatches(info: YearInfo | undefined, state: TimelineState): boolean {
    if (!info?.summary || !state.enabled.has("summary")) return false;
    const summary = state.enabled.has("leave")
      ? info.summary
      : { ...info.summary, flags: [] };
    return this.career.matchesYear(summary, state.query);
  }

  private renderSummary(info: YearInfo, state: TimelineState): string {
    if (!this.summaryYears.has(info.year) || !info.summary) return "";
    const flags =
      state.enabled.has("leave") && !info.summaryOnly ? info.summary.flags : [];
    return `<button class="year-summary" data-year="${info.year}" type="button">
      <span class="year-summary-top"><span class="year-status">${icon(
        "document"
      )} ${escapeHtml(
        info.summary.status
      )}</span><span class="source-page">${this.pageLabel(
        info.summary.page,
        true
      )}</span></span>
      <span class="year-summary-caption">${
        info.summaryOnly ? "Year-level status only" : "Annual status as reported"
      }</span>
      ${
        flags.length
          ? `<span class="annual-flags">${flags
              .map((flag) => `<span class="annual-flag">${escapeHtml(flag)}</span>`)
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
                record
              )}: ${this.career.formatRange(record)}; ${this.career.periodText(
                record
              )}${record.precision === "counted" ? "; reporting window only" : ""}`
            )}"></span>`;
          })
          .join("");
        return `<div class="micro-lane" data-category="${category}">${spans}</div>`;
      })
      .join("");
    return `<div class="micro-calendar" role="img" aria-label="${
      info.year
    } date bands; hatched intervals are reporting windows">
      <div class="month-ruler" aria-hidden="true"><span>JAN</span><span>APR</span><span>JUL</span><span>OCT</span></div>
      ${
        records.length
          ? bands
          : `<div class="micro-empty">${
              info.missing
                ? "Not listed in the extract"
                : info.summaryOnly
                  ? "Activity dates not supplied"
                  : "No visible date bands"
            }</div>`
      }
    </div>`;
  }

  private renderRecordCard(record: GroupedCareerRecord, state: TimelineState): string {
    const category = CATEGORY_INFO[record.category];
    const description =
      record.workTime ||
      (record.description === this.career.ILLNESS
        ? "Illness shorter than 1 year"
        : record.category === "financial"
          ? record.financialDetails.length > 0
            ? `${record.financialDetails.length} financial fields; values hidden by default`
            : "Additional financial information"
          : record.category === "student"
            ? "Work time not supplied"
            : record.description);
    const overlapNotes = this.career.getOverlapNotes(record);
    return `<button type="button" class="record-card ${
      state.recordId === record.id ? "selected" : ""
    }" data-record="${record.id}" data-category="${
      record.category
    }" aria-pressed="${state.recordId === record.id}">
      <span class="card-label-line"><span class="card-category">${icon(
        category.icon
      )}${escapeHtml(category.label)}</span><span class="source-page">${this.pageLabel(
        record.page,
        true
      )}</span></span>
      <span class="card-title-line">${
        record.employer
          ? this.avatar(record)
          : `<span class="leave-title-icon" aria-hidden="true">${icon("pause")}</span>`
      }<span class="record-title">${escapeHtml(
        this.career.recordTitle(record)
      )}</span></span>
      <span class="card-dates">${escapeHtml(this.career.formatRange(record))}</span>
      <span class="card-description">${escapeHtml(description)}</span>
      ${
        record.financialDetails.length > 0
          ? `<span class="financial-labels">${record.financialDetails
              .map((detail) => escapeHtml(detail.label))
              .join(" · ")}</span>`
          : ""
      }
      <span class="card-footer"><span class="period-pill">${escapeHtml(
        this.career.periodText(record)
      )}</span>${icon("arrow")}</span>
      ${
        record.precision === "counted"
          ? '<span class="counted-note">Reporting window; exact days unspecified</span>'
          : ""
      }
      ${
        record.occurrences > 1
          ? `<span class="duplicate-note">${icon("receipt")}${
              record.occurrences
            } identical source rows, preserved</span>`
          : ""
      }
      ${
        overlapNotes.length
          ? `<span class="overlap-note">${icon(
              "warning"
            )}Source date overlap; inspect for details</span>`
          : ""
      }
      ${
        record.id === this.career.latestActivity?.id
          ? `<span class="latest-note">${icon(
              "check"
            )}Latest activity detailed in this extract</span>`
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
      body = `<div class="summary-placeholder">${icon(
        "document"
      )}<h3>Not in the extract</h3><p>No row for ${year} appears in this extract. This does not establish unemployment or a career break.</p></div>`;
    } else if (info.summaryOnly && showSummary && info.summary) {
      const flags = state.enabled.has("leave") ? info.summary.flags : [];
      body = `<div class="summary-placeholder">${icon(
        "document"
      )}<h3>Status recorded. Details not supplied.</h3><p>The extract reports ${escapeHtml(
        info.summary.status
      )} status but does not name an employer or give activity dates for ${year}.</p>${
        flags.length
          ? `<ul class="summary-only-flags">${flags
              .map((flag) => `<li>${escapeHtml(flag)}</li>`)
              .join("")}</ul>`
          : ""
      }</div>`;
    } else if (records.length) {
      body = `<div class="record-list">${records
        .map((record) => this.renderRecordCard(record, state))
        .join("")}</div>`;
    } else {
      body =
        '<div class="filtered-placeholder">No detail cards visible with these filters.</div>';
    }
    return `<article class="year-column ${state.year === year ? "selected-year" : ""} ${
      !records.length && !showSummary && !showMissing ? "no-match" : ""
    }" data-column-year="${year}" aria-label="${year} career records">
      <div class="year-heading"><button class="year-title" data-year="${year}" type="button" aria-label="Inspect ${year}" aria-pressed="${
        state.year === year
      }">${year}</button><span class="year-detail-count">${
        info.missing
          ? "Not listed"
          : info.summaryOnly
            ? "Status only"
            : `${count} source ${count === 1 ? "row" : "rows"}`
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
        }" data-year="${year}" type="button" aria-label="Jump to ${year}${
          info.missing
            ? "; not listed in extract"
            : info.summaryOnly
              ? "; annual status only"
              : `; ${info.records.reduce(
                  (sum, record) => sum + record.occurrences,
                  0
                )} source rows`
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

  private relatedRecords(year: number, selectedId: string | null = null): string {
    const records = this.visibleGroups.filter(
      (record) => record.year === year && record.id !== selectedId
    );
    if (!records.length) return "";
    return `<section class="inspector-related"><h3>${
      selectedId ? "Other visible records" : "Visible detail records"
    } in ${year}</h3>${records
      .map(
        (record) =>
          `<button class="related-record" type="button" data-record="${
            record.id
          }" data-category="${
            record.category
          }"><span class="category-dot" aria-hidden="true"></span><span>${escapeHtml(
            this.career.recordTitle(record)
          )}<small>${escapeHtml(this.career.formatRange(record))}${
            record.occurrences > 1 ? ` | ${record.occurrences} source rows` : ""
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
    const status = this.info.get(record.year)?.summary?.status ?? "Not supplied";
    const section =
      record.category === "leave"
        ? "INACTIVITY OR OTHER"
        : record.category === "financial"
          ? "ADDITIONAL FINANCIAL INFORMATION"
          : `ACTIVITY${record.category === "student" ? " / STUDENT WORK" : ""}`;
    const caveat = counted
      ? `${calendarDays(
          record.from,
          record.to
        )}-calendar-day reporting window; the exact days are unspecified.`
      : record.category === "financial"
        ? "Length of the supplied financial interval; not employment tenure."
        : "Inclusive calendar interval, calculated from the dates; not a count of worked days.";
    const note = counted
      ? `The source reports ${record.reportedDays} ${
          record.reportedDays === 1 ? "day" : "days"
        } somewhere within this window. The hatched band does not imply continuous coverage.`
      : record.category === "financial"
        ? "This is a financial-information row, not an activity record."
        : "These are the supplied interval dates, not assumed employment-contract boundaries.";
    const overlapNotes = this.career.getOverlapNotes(record);
    const overlap = overlapNotes.length > 0;
    const financialDetails = record.financialDetails.length
      ? `<section class="financial-details" aria-label="Sensitive financial fields">
          <div class="financial-details-heading"><span><strong>Sensitive financial fields</strong><small>Local browser memory only</small></span><button class="small-button" type="button" aria-pressed="${state.financialValuesVisible}" data-toggle-financial>${
            state.financialValuesVisible ? "Hide values" : "Reveal values"
          }</button></div>
          <dl>${record.financialDetails
            .map(
              (detail) =>
                `<div><dt>${escapeHtml(detail.label)}</dt><dd class="${
                  state.financialValuesVisible ? "sensitive-value" : "redacted-value"
                }">${
                  state.financialValuesVisible
                    ? escapeHtml(detail.amount)
                    : "Hidden by privacy default"
                }</dd></div>`
            )
            .join("")}</dl>
        </section>`
      : "";

    this.inspector.dataset.category = record.category;
    this.inspector.innerHTML = `
      <div class="inspector-eyebrow"><span>RECORD DETAILS</span>${icon(
        category.icon
      )}</div>
      ${this.avatar(record, "inspector-avatar")}
      <h2>${escapeHtml(this.career.recordTitle(record))}</h2>
      <p class="legal-name">${escapeHtml(record.employer || record.description)}</p>
      <span class="inspector-category">${icon(category.icon)}${escapeHtml(
        category.label
      )}</span>
      <div class="inspector-dates"><div><span class="field-label">${
        counted ? "Between" : "From"
      }</span><span class="field-value">${escapeHtml(
        formatDate(record.from)
      )}</span></div><div><span class="field-label">${
        counted ? "And" : "To"
      }</span><span class="field-value">${escapeHtml(
        formatDate(record.to)
      )}</span></div></div>
      <div class="duration-highlight">${escapeHtml(
        this.career.periodText(record)
      )}</div>
      <p class="duration-caveat">${escapeHtml(caveat)}</p>
      <dl class="inspector-facts">
        <div><dt>Year status</dt><dd>${escapeHtml(status)} (${record.year})</dd></div>
        ${
          record.category === "employment" || record.category === "student"
            ? `<div><dt>Work time</dt><dd>${escapeHtml(
                record.workTime || "Not supplied in the extract"
              )}</dd></div>`
            : ""
        }
        <div><dt>Date precision</dt><dd>${
          counted
            ? "BETWEEN / AND: day count within a reporting window"
            : "FROM / TO: supplied date interval"
        }</dd></div>
        ${
          record.periodLabel
            ? `<div><dt>Period label</dt><dd>${escapeHtml(
                record.periodLabel
              )} <span class="source-page">(source wording)</span></dd></div>`
            : ""
        }
        <div><dt>Source section</dt><dd>${escapeHtml(section)}</dd></div>
        ${
          record.category === "leave"
            ? `<div><dt>Description</dt><dd>${escapeHtml(
                record.description
              )}</dd></div>`
            : ""
        }
        <div><dt>Source page</dt><dd>${this.pageLabel(record.page)} of ${
          this.career.source.pages
        }</dd></div>
        <div><dt>Source rows</dt><dd>${record.occurrences}${
          record.occurrences > 1
            ? " identical entries; each retained in exports"
            : " original entry"
        }</dd></div>
      </dl>
      ${financialDetails}
      <div class="source-callout ${
        overlap ? "warning" : ""
      }"><strong>${icon(overlap ? "warning" : "info")}${
        overlap ? "Source date overlap" : "Source fidelity"
      }</strong><p>${escapeHtml(note)}</p>${[...record.notes, ...overlapNotes]
        .map((text) => `<p>${escapeHtml(text)}</p>`)
        .join("")}${
        record.occurrences > 1
          ? `<p>This extract repeats the row ${record.occurrences} times. It is grouped here without dropping any original row.</p>`
          : ""
      }</div>
      <div class="source-row-ids">Source row ${
        record.occurrences > 1 ? "IDs" : "ID"
      }: ${record.sourceIds.map(escapeHtml).join(", ")}</div>
      <button class="text-button inspector-source-button" type="button" data-guide>${icon(
        "document"
      )}Source notes &amp; limitations</button>
      ${this.relatedRecords(record.year, record.id)}`;
  }

  private renderYearInspector(info: YearInfo, state: TimelineState): void {
    const flags = info.summary && state.enabled.has("leave") ? info.summary.flags : [];
    this.inspector.dataset.category = "summary";
    this.inspector.innerHTML = `
      <div class="inspector-eyebrow"><span>YEAR DETAILS</span>${icon("document")}</div>
      <span class="employer-avatar inspector-avatar" aria-hidden="true">${icon(
        "calendar"
      )}</span>
      <h2>${info.year}</h2>
      <p class="legal-name">${
        info.missing
          ? "Not listed in the extract"
          : `Annual status: ${escapeHtml(info.summary?.status ?? "")}`
      }</p>
      <span class="inspector-category">${icon("document")}${
        info.missing
          ? "Source has no year row"
          : info.summaryOnly
            ? "Year-level information only"
            : "Annual summary & detail"
      }</span>
      <p class="inspector-year-description">${
        info.missing
          ? `No entry for ${info.year} appears in this extract. This is a missing source year, not evidence of a career break or unemployment.`
          : info.summaryOnly
            ? `The extract reports ${escapeHtml(
                info.summary?.status ?? ""
              )} status for ${info.year}, but supplies no employer, activity dates, or work-time details. No employment interval has been inferred.`
            : `This year has ${info.records.length} distinct detail ${
                info.records.length === 1 ? "card" : "cards"
              }, representing ${info.records.reduce(
                (sum, record) => sum + record.occurrences,
                0
              )} original source rows. Select a card to inspect its dates and source wording.`
      }</p>
      ${
        flags.length
          ? `<span class="field-label">Annual inactivity / other, as reported</span><ul class="inspector-annual-flags">${flags
              .map((flag) => `<li>${escapeHtml(flag)}</li>`)
              .join("")}</ul>${
              info.summaryOnly
                ? '<p class="duration-caveat">No dates or day counts for these annual-only descriptions are supplied.</p>'
                : ""
            }`
          : ""
      }
      ${
        info.summary
          ? `<dl class="inspector-facts"><div><dt>Year status</dt><dd>${escapeHtml(
              info.summary.status
            )}</dd></div><div><dt>Summary page</dt><dd>${this.pageLabel(
              info.summary.page
            )} of ${
              this.career.source.pages
            }</dd></div><div><dt>All year pages</dt><dd>${info.pages.join(
              ", "
            )}</dd></div></dl>`
          : ""
      }
      <div class="source-callout"><strong>${icon(
        "info"
      )}No assumptions added</strong><p>Annual status, activity, leave, and financial entries are different kinds of information. They are not combined into an inferred employer or a total career duration.</p></div>
      <button class="text-button inspector-source-button" type="button" data-guide>${icon(
        "document"
      )}Source notes &amp; limitations</button>
      ${this.relatedRecords(info.year)}`;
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
