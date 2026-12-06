(function () {
  "use strict";

  function reportError(message) {
    const banner = document.getElementById("app-error");
    if (banner) {
      banner.textContent = `The timeline encountered an error: ${message}. Reload the page after checking the local files.`;
      banner.hidden = false;
    }
    console.error(message);
  }

  window.addEventListener("error", event => reportError(event.message));
  window.addEventListener("unhandledrejection", event => {
    reportError(event.reason instanceof Error ? event.reason.message : String(event.reason));
  });

  const careerCore = globalThis.CareerData;
  if (!careerCore || !globalThis.CareerDemo) throw new Error("The career helpers or fictional demo could not be loaded");

  function el(id) {
    const node = document.getElementById(id);
    if (!node) throw new Error(`Missing timeline element: ${id}`);
    return node;
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function icon(name, extraClass = "") {
    return `<svg class="icon ${extraClass}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  }

  const categoryOrder = ["employment", "student", "leave", "financial"];
  const zoomWidths = [260, 340, 440];
  let career;
  let stats;
  let allYears = [];
  let yearInfo = new Map();
  let groups = [];
  const state = {
    query: "",
    enabled: new Set(),
    year: null,
    recordId: null,
    zoom: 1
  };
  const viewport = el("timeline-viewport");
  const track = el("timeline-track");
  const inspector = el("record-inspector");
  let visibleGroups = groups;
  let visibleSummaryYears = new Set();
  let scrollFrame = false;
  let drag = null;
  let notesBeforePrint = false;

  function avatar(record, extraClass = "") {
    if (!record.employer) {
      return `<span class="employer-avatar ${extraClass}" aria-hidden="true">${icon(career.categories[record.category].icon)}</span>`;
    }
    const employer = career.employers[record.employer];
    return `<span class="employer-avatar ${extraClass}" style="--employer-color:${employer.color}" aria-hidden="true">${escapeHtml(employer.initials)}</span>`;
  }

  function pageLabel(page, short = false) {
    return short ? `${career.source.isDemo ? "Demo" : "PDF"} p.${page}` : `${career.source.isDemo ? "Example page" : "Page"} ${page}`;
  }

  function renderFilters() {
    el("category-filters").innerHTML = Object.entries(career.categories).map(([key, category]) =>
      `<label class="filter-chip" data-category="${key}"><input type="checkbox" value="${key}" ${state.enabled.has(key) ? "checked" : ""}><span class="category-dot" aria-hidden="true"></span>${escapeHtml(category.label)}</label>`
    ).join("");
  }

  function summaryMatches(info) {
    if (!info.summary || !state.enabled.has("summary")) return false;
    const summary = state.enabled.has("leave") ? info.summary : { ...info.summary, flags: [] };
    return career.matchesYear(summary, state.query);
  }

  function renderSummary(info) {
    if (!visibleSummaryYears.has(info.year)) return "";
    const flags = state.enabled.has("leave") && !info.summaryOnly ? info.summary.flags : [];
    return `<button class="year-summary" data-year="${info.year}" type="button" aria-label="Inspect ${info.year} annual status">
      <span class="year-summary-top"><span class="year-status">${icon("document")} ${escapeHtml(info.summary.status)}</span><span class="source-page">${pageLabel(info.summary.page, true)}</span></span>
      <span class="year-summary-caption">${info.summaryOnly ? "Year-level status only" : "Annual status as reported"}</span>
      ${flags.length ? `<span class="annual-flags">${flags.map(flag => `<span class="annual-flag">${escapeHtml(flag)}</span>`).join("")}</span>` : ""}
    </button>`;
  }

  function microCalendar(info, records) {
    const bands = categoryOrder.filter(category => state.enabled.has(category)).map(category => {
      const spans = records.filter(record => record.category === category).map(record => {
        const geometry = career.rangeGeometry(record);
        return `<span class="micro-span ${record.precision === "counted" ? "counted" : ""}" style="left:${geometry.left * 100}%;width:${geometry.width * 100}%" title="${escapeHtml(`${career.recordTitle(record)}: ${career.formatRange(record)}; ${career.periodText(record)}${record.precision === "counted" ? "; reporting window only" : ""}`)}"></span>`;
      }).join("");
      return `<div class="micro-lane" data-category="${category}">${spans}</div>`;
    }).join("");
    return `<div class="micro-calendar" role="img" aria-label="${info.year} date bands; hatched intervals are reporting windows">
      <div class="month-ruler" aria-hidden="true"><span>JAN</span><span>APR</span><span>JUL</span><span>OCT</span></div>
      ${records.length ? bands : `<div class="micro-empty">${info.missing ? "Not listed in the extract" : info.summaryOnly ? "Activity dates not supplied" : "No visible date bands"}</div>`}
    </div>`;
  }

  function renderRecordCard(record) {
    const category = career.categories[record.category];
    const description = record.workTime || (record.description === career.ILLNESS ? "Illness shorter than 1 year" :
      record.category === "financial" ? "Additional financial information" :
      record.category === "student" ? "Work time not supplied" : record.description);
    const overlapNotes = career.getOverlapNotes(record);
    return `<button type="button" class="record-card ${state.recordId === record.id ? "selected" : ""}" data-record="${record.id}" data-category="${record.category}" aria-pressed="${state.recordId === record.id}">
      <span class="card-label-line"><span class="card-category">${icon(category.icon)}${escapeHtml(category.label)}</span><span class="source-page">${pageLabel(record.page, true)}</span></span>
      <span class="card-title-line">${record.employer ? avatar(record) : `<span class="leave-title-icon" aria-hidden="true">${icon("pause")}</span>`}<span class="record-title">${escapeHtml(career.recordTitle(record))}</span></span>
      <span class="card-dates">${escapeHtml(career.formatRange(record))}</span>
      <span class="card-description">${escapeHtml(description)}</span>
      <span class="card-footer"><span class="period-pill">${escapeHtml(career.periodText(record))}</span>${icon("arrow")}</span>
      ${record.precision === "counted" ? '<span class="counted-note">Reporting window; exact days unspecified</span>' : ""}
      ${record.occurrences > 1 ? `<span class="duplicate-note">${icon("receipt")}${record.occurrences} identical source rows, preserved</span>` : ""}
      ${overlapNotes.length ? `<span class="overlap-note">${icon("warning")}Source date overlap; inspect for details</span>` : ""}
      ${record.id === career.latestActivity?.id ? `<span class="latest-note">${icon("check")}Latest activity detailed in this extract</span>` : ""}
    </button>`;
  }

  function renderYearColumn(year) {
    const info = yearInfo.get(year);
    const records = visibleGroups.filter(record => record.year === year);
    const showSummary = visibleSummaryYears.has(year);
    const showMissing = info.missing && state.enabled.has("summary") && !state.query.trim();
    const count = info.records.reduce((sum, record) => sum + record.occurrences, 0);
    let body;
    if (showMissing) {
      body = `<div class="summary-placeholder">${icon("document")}<h4>Not in the extract</h4><p>No row for ${year} appears in this extract. This does not establish unemployment or a career break.</p></div>`;
    } else if (info.summaryOnly && showSummary) {
      const flags = state.enabled.has("leave") ? info.summary.flags : [];
      body = `<div class="summary-placeholder">${icon("document")}<h4>Status recorded. Details not supplied.</h4><p>The extract reports ${escapeHtml(info.summary.status)} status but does not name an employer or give activity dates for ${year}.</p>${flags.length ? `<ul class="summary-only-flags">${flags.map(flag => `<li>${escapeHtml(flag)}</li>`).join("")}</ul>` : ""}</div>`;
    } else if (records.length) {
      body = `<div class="record-list">${records.map(renderRecordCard).join("")}</div>`;
    } else {
      body = '<div class="filtered-placeholder">No detail cards visible with these filters.</div>';
    }
    return `<article class="year-column ${state.year === year ? "selected-year" : ""} ${!records.length && !showSummary && !showMissing ? "no-match" : ""}" data-column-year="${year}" aria-label="${year} career records">
      <div class="year-heading"><button class="year-title" data-year="${year}" type="button" aria-label="Inspect ${year}" aria-pressed="${state.year === year}">${year}</button><span class="year-detail-count">${info.missing ? "Not listed" : info.summaryOnly ? "Status only" : `${count} source ${count === 1 ? "row" : "rows"}`}</span><span class="year-dot" aria-hidden="true"></span></div>
      ${microCalendar(info, records)}${renderSummary(info)}${body}
    </article>`;
  }

  function renderOverview() {
    const middle = allYears[Math.floor(allYears.length / 2)];
    const ticks = new Set([career.source.firstYear, career.source.lastYear, middle, ...allYears.filter(year => year % 5 === 0)]);
    el("overview-years").style.setProperty("--overview-year-count", allYears.length);
    el("overview-years").innerHTML = allYears.map(year => {
      const info = yearInfo.get(year);
      const records = visibleGroups.filter(record => record.year === year);
      const present = categoryOrder.filter(category => records.some(record => record.category === category));
      const stripes = present.length ? present.map(category => `<i data-category="${category}"></i>`).join("") :
        visibleSummaryYears.has(year) ? '<i data-category="summary"></i>' : "";
      return `<button class="overview-year ${state.year === year ? "active" : ""} ${info.missing ? "missing" : ""} ${!records.length && !visibleSummaryYears.has(year) && !info.missing ? "dimmed" : ""}" data-year="${year}" type="button" aria-label="Jump to ${year}${info.missing ? "; not listed in extract" : info.summaryOnly ? "; annual status only" : `; ${info.records.reduce((sum, record) => sum + record.occurrences, 0)} source rows`}" aria-pressed="${state.year === year}"><span class="overview-stripes">${stripes}</span><span class="overview-year-label ${year === career.source.firstYear || year === career.source.lastYear || year === middle ? "" : "hide-small"}">${ticks.has(year) ? year : "&nbsp;"}</span></button>`;
    }).join("");
  }

  function renderTimeline() {
    const left = viewport.scrollLeft;
    const top = viewport.scrollTop;
    visibleGroups = groups.filter(record => state.enabled.has(record.category) && career.matchesRecord(record, state.query));
    visibleSummaryYears = new Set(allYears.filter(year => summaryMatches(yearInfo.get(year))));
    if (state.recordId && !visibleGroups.some(record => record.id === state.recordId)) state.recordId = null;
    track.innerHTML = allYears.map(renderYearColumn).join("");
    viewport.scrollLeft = left;
    viewport.scrollTop = top;
    const sourceRows = visibleGroups.reduce((sum, record) => sum + record.occurrences, 0);
    el("visible-meta").textContent = `${sourceRows} / ${stats.sourceRows} source rows | ${visibleSummaryYears.size} / ${stats.statusYears} year summaries`;
    el("no-results").hidden = sourceRows > 0 || visibleSummaryYears.size > 0;
    el("clear-search").hidden = !state.query;
    renderOverview();
    updateView();
    updateDirectorySelection();
  }

  function relatedRecords(year, selectedId = null) {
    const records = visibleGroups.filter(record => record.year === year && record.id !== selectedId);
    if (!records.length) return "";
    return `<section class="inspector-related"><h3>${selectedId ? "Other visible records" : "Visible detail records"} in ${year}</h3>${records.map(record =>
      `<button class="related-record" type="button" data-record="${record.id}" data-category="${record.category}"><span class="category-dot" aria-hidden="true"></span><span>${escapeHtml(career.recordTitle(record))}<small>${escapeHtml(career.formatRange(record))}${record.occurrences > 1 ? ` | ${record.occurrences} source rows` : ""}</small></span></button>`
    ).join("")}</section>`;
  }

  function renderRecordInspector(record) {
    const category = career.categories[record.category];
    const counted = record.precision === "counted";
    const status = yearInfo.get(record.year).summary.status;
    const section = record.category === "leave" ? "INACTIVITY OR OTHER" :
      record.category === "financial" ? "ADDITIONAL FINANCIAL INFORMATION" :
      `ACTIVITY${record.category === "student" ? " / STUDENT WORK" : ""}`;
    const caveat = counted ? `${career.calendarDays(record.from, record.to)}-calendar-day reporting window; the exact days are unspecified.` :
      record.category === "financial" ? "Length of the supplied financial interval; not employment tenure." :
      "Inclusive calendar interval, calculated from the dates; not a count of worked days.";
    const note = counted ? `The source reports ${record.reportedDays} ${record.reportedDays === 1 ? "day" : "days"} somewhere within this window. The hatched band does not imply continuous coverage.` :
      record.category === "financial" ? "This is a financial-information row, not an activity record." :
      "These are the supplied interval dates, not assumed employment-contract boundaries.";
    const overlapNotes = career.getOverlapNotes(record);
    const overlap = overlapNotes.length > 0;
    inspector.dataset.category = record.category;
    inspector.innerHTML = `
      <div class="inspector-eyebrow"><span>RECORD DETAILS</span>${icon(category.icon)}</div>
      ${avatar(record, "inspector-avatar")}
      <h2>${escapeHtml(career.recordTitle(record))}</h2>
      <p class="legal-name">${escapeHtml(record.employer || record.description)}</p>
      <span class="inspector-category">${icon(category.icon)}${escapeHtml(category.label)}</span>
      <div class="inspector-dates"><div><span class="field-label">${counted ? "Between" : "From"}</span><span class="field-value">${escapeHtml(career.formatDate(record.from))}</span></div><div><span class="field-label">${counted ? "And" : "To"}</span><span class="field-value">${escapeHtml(career.formatDate(record.to))}</span></div></div>
      <div class="duration-highlight">${escapeHtml(career.periodText(record))}</div>
      <p class="duration-caveat">${escapeHtml(caveat)}</p>
      <dl class="inspector-facts">
        <div><dt>Year status</dt><dd>${escapeHtml(status)} (${record.year})</dd></div>
        ${record.category === "employment" || record.category === "student" ? `<div><dt>Work time</dt><dd>${escapeHtml(record.workTime || "Not supplied in the extract")}</dd></div>` : ""}
        <div><dt>Date precision</dt><dd>${counted ? "BETWEEN / AND: day count within a reporting window" : "FROM / TO: supplied date interval"}</dd></div>
        ${record.periodLabel ? `<div><dt>Period label</dt><dd>${escapeHtml(record.periodLabel)} <span class="source-page">(source wording)</span></dd></div>` : ""}
        <div><dt>Source section</dt><dd>${escapeHtml(section)}</dd></div>
        ${record.category === "leave" ? `<div><dt>Description</dt><dd>${escapeHtml(record.description)}</dd></div>` : ""}
        <div><dt>Source page</dt><dd>${pageLabel(record.page)} of ${career.source.pages}</dd></div>
        <div><dt>Source rows</dt><dd>${record.occurrences}${record.occurrences > 1 ? " identical entries; each retained in exports" : " original entry"}</dd></div>
      </dl>
      <div class="source-callout ${overlap ? "warning" : ""}"><strong>${icon(overlap ? "warning" : "info")}${overlap ? "Source date overlap" : "Source fidelity"}</strong><p>${escapeHtml(note)}</p>${[...record.notes, ...overlapNotes].map(text => `<p>${escapeHtml(text)}</p>`).join("")}${record.occurrences > 1 ? `<p>This extract repeats the row ${record.occurrences} times. It is grouped here without dropping any original row.</p>` : ""}</div>
      <div class="source-row-ids">Source row ${record.occurrences > 1 ? "IDs" : "ID"}: ${record.sourceIds.map(escapeHtml).join(", ")}</div>
      <button class="text-button inspector-source-button" type="button" data-guide>${icon("document")}Source notes &amp; limitations</button>
      ${relatedRecords(record.year, record.id)}`;
  }

  function renderYearInspector(info) {
    const flags = info.summary && state.enabled.has("leave") ? info.summary.flags : [];
    inspector.dataset.category = "summary";
    inspector.innerHTML = `
      <div class="inspector-eyebrow"><span>YEAR DETAILS</span>${icon("document")}</div>
      <span class="employer-avatar inspector-avatar" aria-hidden="true">${icon("calendar")}</span>
      <h2>${info.year}</h2>
      <p class="legal-name">${info.missing ? "Not listed in the extract" : `Annual status: ${escapeHtml(info.summary.status)}`}</p>
      <span class="inspector-category">${icon("document")}${info.missing ? "Source has no year row" : info.summaryOnly ? "Year-level information only" : "Annual summary & detail"}</span>
      <p class="inspector-year-description">${info.missing ? `No entry for ${info.year} appears in this extract. This is a missing source year, not evidence of a career break or unemployment.` : info.summaryOnly ? `The extract reports ${escapeHtml(info.summary.status)} status for ${info.year}, but supplies no employer, activity dates, or work-time details. No employment interval has been inferred.` : `This year has ${info.records.length} distinct detail ${info.records.length === 1 ? "card" : "cards"}, representing ${info.records.reduce((sum, record) => sum + record.occurrences, 0)} original source rows. Select a card to inspect its dates and source wording.`}</p>
      ${flags.length ? `<span class="field-label">Annual inactivity / other, as reported</span><ul class="inspector-annual-flags">${flags.map(flag => `<li>${escapeHtml(flag)}</li>`).join("")}</ul>${info.summaryOnly ? '<p class="duration-caveat">No dates or day counts for these annual-only descriptions are supplied.</p>' : ""}` : ""}
      ${info.summary ? `<dl class="inspector-facts"><div><dt>Year status</dt><dd>${escapeHtml(info.summary.status)}</dd></div><div><dt>Summary page</dt><dd>${pageLabel(info.summary.page)} of ${career.source.pages}</dd></div><div><dt>All year pages</dt><dd>${info.pages.join(", ")}</dd></div></dl>` : ""}
      <div class="source-callout"><strong>${icon("info")}No assumptions added</strong><p>Annual status, activity, leave, and financial entries are different kinds of information. They are not combined into an inferred employer or a total career duration.</p></div>
      <button class="text-button inspector-source-button" type="button" data-guide>${icon("document")}Source notes &amp; limitations</button>
      ${relatedRecords(info.year)}`;
  }

  function renderInspector() {
    const record = state.recordId ? groups.find(item => item.id === state.recordId) : null;
    if (record) renderRecordInspector(record);
    else renderYearInspector(yearInfo.get(state.year));
  }

  function updateSelection() {
    document.querySelectorAll(".year-column").forEach(node => {
      node.classList.toggle("selected-year", Number(node.dataset.columnYear) === state.year);
    });
    document.querySelectorAll(".record-card").forEach(node => {
      const selected = node.dataset.record === state.recordId;
      node.classList.toggle("selected", selected);
      node.setAttribute("aria-pressed", String(selected));
    });
    document.querySelectorAll(".year-title, .overview-year").forEach(node => {
      const selected = Number(node.dataset.year) === state.year;
      node.classList.toggle("active", selected);
      node.setAttribute("aria-pressed", String(selected));
    });
    el("jump-year").value = String(state.year);
  }

  function scrollToYear(year, behavior = "smooth") {
    const index = allYears.indexOf(year);
    if (index === -1) throw new Error(`Year outside the timeline: ${year}`);
    const width = zoomWidths[state.zoom];
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    viewport.scrollTo({
      left: index * width - (viewport.clientWidth - width) / 2,
      top: 0,
      behavior: reduceMotion ? "auto" : behavior
    });
  }

  function selectYear(year, scroll = true) {
    if (!yearInfo.has(year)) throw new Error(`Unknown timeline year: ${year}`);
    state.year = year;
    state.recordId = null;
    updateSelection();
    renderInspector();
    if (scroll) scrollToYear(year);
  }

  function selectRecord(id, scroll = false) {
    const record = visibleGroups.find(item => item.id === id);
    if (!record) throw new Error(`Record is not visible with the current filters: ${id}`);
    state.year = record.year;
    state.recordId = record.id;
    updateSelection();
    renderInspector();
    if (scroll) scrollToYear(record.year);
  }

  function updateView() {
    const total = track.scrollWidth;
    if (!total || !viewport.clientWidth) return;
    const width = zoomWidths[state.zoom];
    const first = Math.max(0, Math.min(allYears.length - 1, Math.floor(viewport.scrollLeft / width)));
    const last = Math.max(first, Math.min(allYears.length - 1, Math.floor((viewport.scrollLeft + viewport.clientWidth - 1) / width)));
    el("visible-range").textContent = `${allYears[first]} - ${allYears[last]}`;
    el("overview-window").style.left = `${viewport.scrollLeft / total * 100}%`;
    el("overview-window").style.width = `${Math.min(100, viewport.clientWidth / total * 100)}%`;
    el("scroll-back").disabled = viewport.scrollLeft <= 1;
    el("scroll-forward").disabled = viewport.scrollLeft + viewport.clientWidth >= total - 1;
  }

  function applyFilters(jumpToMatch = false) {
    renderTimeline();
    if (jumpToMatch) {
      const year = allYears.find(item => visibleSummaryYears.has(item) || visibleGroups.some(record => record.year === item));
      if (year !== undefined) {
        const record = visibleGroups.find(item => item.year === year);
        if (record) selectRecord(record.id, true);
        else selectYear(year);
      } else {
        renderInspector();
      }
    } else {
      renderInspector();
    }
    updateSelection();
  }

  function updateZoomControls() {
    track.style.setProperty("--year-width", `${zoomWidths[state.zoom]}px`);
    el("zoom-value").textContent = `${Math.round(zoomWidths[state.zoom] / zoomWidths[1] * 100)}%`;
    el("zoom-out").disabled = state.zoom === 0;
    el("zoom-in").disabled = state.zoom === zoomWidths.length - 1;
  }

  function zoomBy(direction) {
    const next = Math.max(0, Math.min(zoomWidths.length - 1, state.zoom + direction));
    if (next === state.zoom) return;
    const center = (viewport.scrollLeft + viewport.clientWidth / 2) / zoomWidths[state.zoom];
    state.zoom = next;
    updateZoomControls();
    viewport.scrollLeft = center * zoomWidths[state.zoom] - viewport.clientWidth / 2;
    updateView();
  }

  function resetFilters() {
    state.query = "";
    state.enabled = new Set(Object.keys(career.categories));
    state.zoom = 1;
    state.year = career.source.lastYear;
    state.recordId = career.latestActivity?.year === state.year ? career.latestActivity.id : null;
    el("timeline-search").value = "";
    renderFilters();
    updateZoomControls();
    applyFilters();
    scrollToYear(state.year);
  }

  function renderDirectory() {
    const entries = Object.entries(career.employers).map(([legal, employer]) => {
      const records = career.records.filter(record => record.employer === legal);
      return { legal, employer, records, firstDate: records.map(record => record.from).sort()[0] };
    }).sort((a, b) => a.firstDate.localeCompare(b.firstDate));
    el("employer-directory").innerHTML = entries.map(({ legal, employer, records }) =>
      `<button class="employer-button" type="button" data-employer="${escapeHtml(legal)}" title="${escapeHtml(legal)}">${avatar({ employer: legal })}<span><span class="employer-directory-name">${escapeHtml(employer.name)}</span><span class="employer-directory-count">${records.length} source ${records.length === 1 ? "row" : "rows"}</span></span></button>`
    ).join("");
  }

  function updateDirectorySelection() {
    document.querySelectorAll(".employer-button").forEach(button => {
      const employer = career.employers[button.dataset.employer];
      const active = [employer.name, button.dataset.employer].some(name => name.toLowerCase() === state.query.trim().toLowerCase());
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function openGuide() {
    el("source-dialog").showModal();
  }

  function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    el("export-menu").open = false;
  }

  el("timeline-search").addEventListener("input", event => {
    state.query = event.target.value;
    applyFilters(Boolean(state.query.trim()));
  });
  el("clear-search").addEventListener("click", () => {
    state.query = "";
    el("timeline-search").value = "";
    applyFilters();
    el("timeline-search").focus();
  });
  el("category-filters").addEventListener("change", event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !career.categories[input.value]) return;
    if (input.checked) state.enabled.add(input.value);
    else state.enabled.delete(input.value);
    applyFilters();
  });
  el("reset-filters").addEventListener("click", resetFilters);
  el("reset-empty").addEventListener("click", resetFilters);
  el("jump-year").addEventListener("change", event => selectYear(Number(event.target.value)));
  el("go-first").addEventListener("click", () => selectYear(career.source.firstYear));
  el("go-latest").addEventListener("click", () => selectYear(career.source.lastYear));
  el("scroll-back").addEventListener("click", () => viewport.scrollBy({ left: -viewport.clientWidth * .8, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  el("scroll-forward").addEventListener("click", () => viewport.scrollBy({ left: viewport.clientWidth * .8, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  el("zoom-out").addEventListener("click", () => zoomBy(-1));
  el("zoom-in").addEventListener("click", () => zoomBy(1));
  el("open-guide").addEventListener("click", openGuide);
  el("source-dialog").addEventListener("click", event => {
    if (event.target instanceof Element && event.target.closest("button[data-close-guide]")) {
      el("source-dialog").close();
    }
  });

  function handleRecordOrYearClick(event) {
    if (!(event.target instanceof Element)) return;
    const recordButton = event.target.closest("button[data-record]");
    const yearButton = event.target.closest("button[data-year]");
    if (recordButton) selectRecord(recordButton.dataset.record);
    else if (yearButton) selectYear(Number(yearButton.dataset.year));
    else if (event.target.closest("button[data-guide]")) openGuide();
  }
  viewport.addEventListener("click", handleRecordOrYearClick);
  inspector.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button[data-record]");
    if (button) selectRecord(button.dataset.record, true);
    else if (event.target.closest("button[data-guide]")) openGuide();
  });
  el("overview-years").addEventListener("click", handleRecordOrYearClick);
  el("employer-directory").addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button[data-employer]");
    if (!button) return;
    state.query = career.employers[button.dataset.employer].name;
    el("timeline-search").value = state.query;
    applyFilters(true);
  });

  viewport.addEventListener("scroll", () => {
    if (scrollFrame) return;
    scrollFrame = true;
    window.requestAnimationFrame(() => {
      updateView();
      scrollFrame = false;
    });
  });
  new ResizeObserver(updateView).observe(viewport);
  viewport.addEventListener("keydown", event => {
    if (event.target !== viewport) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      viewport.scrollBy({ left: zoomWidths[state.zoom] * (event.key === "ArrowLeft" ? -1 : 1), behavior: "auto" });
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      selectYear(event.key === "Home" ? career.source.firstYear : career.source.lastYear);
    }
  });
  viewport.addEventListener("pointerdown", event => {
    if (event.pointerType !== "mouse" || event.button !== 0 ||
        (event.target instanceof Element && event.target.closest("button, a, input, select"))) return;
    drag = { pointerId: event.pointerId, startX: event.clientX, left: viewport.scrollLeft, active: false };
  });
  viewport.addEventListener("pointermove", event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const distance = event.clientX - drag.startX;
    if (!drag.active && Math.abs(distance) > 5) {
      drag.active = true;
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add("dragging");
    }
    if (drag.active) {
      event.preventDefault();
      viewport.scrollLeft = drag.left - distance;
    }
  });
  function endDrag(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    viewport.classList.remove("dragging");
    drag = null;
  }
  viewport.addEventListener("pointerup", endDrag);
  viewport.addEventListener("pointercancel", endDrag);
  viewport.addEventListener("pointerleave", event => {
    if (drag && !drag.active) endDrag(event);
  });

  el("export-csv").addEventListener("click", () => download("career-atlas.csv", "\ufeff" + career.toCsv(), "text/csv;charset=utf-8"));
  el("export-json").addEventListener("click", () => download("career-atlas.json", career.toJson(), "application/json"));
  el("print-view").addEventListener("click", () => {
    el("export-menu").open = false;
    window.print();
  });
  window.addEventListener("beforeprint", () => {
    notesBeforePrint = el("reading-notes").open;
    el("reading-notes").open = true;
  });
  window.addEventListener("afterprint", () => {
    el("reading-notes").open = notesBeforePrint;
  });
  document.addEventListener("click", event => {
    if (event.target instanceof Node && !el("export-menu").contains(event.target)) el("export-menu").open = false;
  });

  function formatStat(value) {
    return value === null ? "-" : value.toLocaleString("en-GB");
  }

  function renderDayStats(category, days) {
    el(`stat-${category}-reported`).textContent = formatStat(days.reportedDays);
    el(`${category}-reported-note`).textContent = days.reportedDays === null ? "No reported day counts supplied" :
      `Sum of ${days.reportedRows} distinct counted ${days.reportedRows === 1 ? "row" : "rows"} only; may overlap`;
    el(`stat-${category}-calendar`).textContent = formatStat(days.calendarDays);
    el(`${category}-calendar-note`).textContent = days.calendarDays === null ? "No FROM / TO intervals supplied" :
      `${days.intervalRows} distinct ${days.intervalRows === 1 ? "interval" : "intervals"}; overlapping dates counted once`;
  }

  function loadCareer(model) {
    career = model;
    stats = career.getStats();
    allYears = Array.from({ length: stats.calendarYears }, (_, index) => career.source.firstYear + index);
    yearInfo = new Map(allYears.map(year => [year, career.getYearInfo(year)]));
    groups = career.groupRecords().sort((a, b) =>
      a.year - b.year || categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category) || a.from.localeCompare(b.from)
    );
    const demo = career.source.isDemo;
    const range = `${career.source.firstYear} - ${career.source.lastYear}`;
    el("owner-name").textContent = career.source.person;
    el("source-mode").textContent = demo ? "FICTIONAL DEMO" : "IMPORTED PDF";
    el("source-mode").classList.toggle("imported", !demo);
    el("source-label").textContent = demo ? "Fictional example - no personal data" : `From a ${career.source.publisher} PDF`;
    el("range-first").textContent = career.source.firstYear;
    el("range-last").textContent = career.source.lastYear;
    el("footer-range").textContent = range;
    el("calendar-years-note").textContent = `${range}, inclusive; not tenure`;
    el("status-years-note").textContent = `${stats.statusYears} annual summaries as reported`;
    el("overview").setAttribute("aria-label", `Navigate the full ${range} timeline`);
    el("stat-years").textContent = stats.calendarYears;
    el("stat-employers").textContent = stats.employers;
    el("stat-records").textContent = stats.sourceRows;
    el("stat-status").textContent = stats.statusYears;
    renderDayStats("activity", stats.activityDays);
    renderDayStats("leave", stats.leaveDays);
    el("stat-activity-years").textContent = formatStat(stats.activityYears);
    el("stat-leave-types").textContent = formatStat(stats.leaveTypes);
    el("stat-overlap-days").textContent = formatStat(stats.overlapDays);
    el("overlap-days-note").textContent = stats.overlapDays === null ? "Needs dated activity and leave intervals" :
      "Unique dates shared by activity and leave intervals; not subtracted";
    el("stat-undetailed-years").textContent = formatStat(stats.missingYears + stats.summaryOnlyYears);
    el("undetailed-years-note").textContent = `${stats.missingYears} unlisted; ${stats.summaryOnlyYears} status-only. Not inferred career breaks.`;
    el("unique-record-note").textContent = `${stats.uniqueRecords} cards; repeated rows preserved`;
    el("export-csv-note").textContent = `All ${stats.sourceRows} rows + ${stats.statusYears} summaries`;
    el("employer-heading-count").textContent = stats.employers;
    el("source-page-count").textContent = `${career.source.pages} ${demo ? "example" : "source"} pages`;
    el("inline-source-filename").textContent = career.source.filename;
    el("inline-source-pages").textContent = `${career.source.pages} ${demo ? "example" : "source"} pages`;
    el("guide-description").textContent = demo ? "This is a fictional example, not anyone's actual career. Import your own English mycareer.be PDF to view its supplied intervals, counted days, and annual status summaries." :
      `This timeline transcribes your ${career.source.pages}-page career extract. It separates supplied intervals, counted days within reporting windows, and annual status summaries.`;
    el("dialog-source-filename").textContent = career.source.filename;
    el("jump-year").innerHTML = allYears.map(year => `<option value="${year}">${year}${yearInfo.get(year).missing ? " (not listed)" : ""}</option>`).join("");
    const notes = career.source.notes.map(note => `<li>${escapeHtml(note)}</li>`).join("");
    el("inline-notes").innerHTML = notes;
    el("dialog-notes").innerHTML = notes;
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
    renderDirectory();
    resetFilters();
    scrollToYear(state.year, "auto");
    document.title = demo ? "Career Atlas | Fictional demo" : `Career Atlas | ${career.source.person}`;
    el("import-status").textContent = demo ? "All names, employers, dates, and personal history in this example are fictional." :
      `Imported ${career.source.filename}: ${stats.sourceRows} detail rows and ${stats.statusYears} year summaries. The PDF stays on this device.`;
  }

  el("pdf-upload").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    const input = el("pdf-upload");
    input.disabled = true;
    el("load-demo").disabled = true;
    el("import-error").hidden = true;
    el("import-progress").hidden = false;
    el("import-panel").setAttribute("aria-busy", "true");
    try {
      if (!globalThis.CareerPdf) throw new Error("The PDF importer could not be loaded");
      const model = await globalThis.CareerPdf.readPdf(file, (message, current, total) => {
        el("import-status").textContent = message;
        const progress = el("pdf-progress");
        if (total) {
          progress.max = total;
          progress.value = current;
        } else {
          progress.removeAttribute("value");
        }
      });
      loadCareer(model);
    } catch (error) {
      const message = error && error.name === "PasswordException" ? "Password-protected PDFs are not supported; export an unprotected career-history PDF" :
        error instanceof Error ? error.message : String(error);
      el("import-error").textContent = `Could not import this PDF: ${message}. Your current timeline is unchanged.`;
      el("import-error").hidden = false;
      el("import-status").textContent = "Import failed. Select a readable English mycareer.be career-history PDF.";
      console.error("Career PDF import failed", error);
    } finally {
      input.value = "";
      input.disabled = false;
      el("load-demo").disabled = false;
      el("import-progress").hidden = true;
      el("import-panel").setAttribute("aria-busy", "false");
    }
  });
  el("load-demo").addEventListener("click", () => {
    el("import-error").hidden = true;
    loadCareer(careerCore.create(globalThis.CareerDemo));
  });

  loadCareer(careerCore.create(globalThis.CareerDemo));
  document.documentElement.dataset.timelineReady = "true";
})();
