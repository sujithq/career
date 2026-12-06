(function (root) {
  "use strict";

  const names = ["Sample Digital Studio", "Sample Software Group", "Sample Consulting", "Sample Systems", "Sample Technology", "Sample Cloud Services", "Sample Innovation", "Sample Research"];
  const years = [];
  const records = [];
  const counters = new Map();
  const pageFor = year => Math.ceil((2026 - year) / 6);

  function add(year, category, from, to, description, employer = null, options = {}) {
    const key = `${year}-${category}`;
    const count = (counters.get(key) || 0) + 1;
    counters.set(key, count);
    records.push({
      id: `demo-${key}-${count}`, year, category, employer, description,
      from: `${year}-${from}`, to: `${year}-${to}`,
      precision: options.days ? "counted" : "interval",
      reportedDays: options.days ?? null,
      workTime: category === "employment" ? options.workTime || "Full-time" : null,
      periodLabel: category === "financial" || options.days ? null : "Full period",
      page: pageFor(year), notes: []
    });
  }
  function work(year, from, to, employer, options) {
    add(year, "employment", from, to, "Activity", employer, options);
  }
  for (let year = 2000; year <= 2025; year++) {
    if (year === 2004) continue;
    const flags = year === 2018 ? ["Parental leave"] : year === 2021 ? ["Leave without pay (non-situable absence)"] : year === 2025 ? ["Training leave"] : [];
    years.push({ year, status: "Employee", page: pageFor(year), flags });
    if (year < 2002) {
      add(year, "student", "07-01", "09-30", "STUDENT WORK", year === 2000 ? "Sample City Council" : "Sample Staffing", { days: year === 2000 ? 18 : 24 });
      continue;
    }
    if (year === 2002) continue;
    const employer = names[Math.min(names.length - 1, Math.floor((year - 2003) / 3))];
    if (year === 2018) {
      work(year, "01-01", "09-04", employer);
      add(year, "leave", "09-05", "09-18", "Parental leave");
      work(year, "09-19", "12-31", employer);
    } else if (year === 2021) {
      work(year, "01-01", "03-31", employer, { days: 55, workTime: "Part-time 24/40h-week" });
      work(year, "04-01", "12-31", employer);
      add(year, "leave", "01-01", "03-31", "Leave without pay (non-situable absence)", null, { days: 3 });
    } else if (year === 2025) {
      add(year, "leave", "01-01", "02-28", "Training leave");
      add(year, "financial", "01-01", "02-28", "Additional financial information", "Sample Research");
      add(year, "financial", "01-01", "02-28", "Additional financial information", "Sample Research");
      work(year, "03-01", "08-31", "Sample Horizon Labs");
    } else {
      work(year, "01-01", "12-31", employer);
    }
  }
  const data = {
    source: {
      title: "Fictional career history of Alex Example",
      person: "Alex Example", filename: "fictional-career-demo",
      publisher: "Fictional example", pages: 5, isDemo: true,
      notes: ["All names, employers, dates, durations, and page references in this demo are fictional. The layout illustrates a career-history extract; it is not anyone's actual career or an uploaded PDF."]
    },
    years, records
  };
  if (typeof module === "object" && module.exports) module.exports = data;
  else root.CareerDemo = data;
})(globalThis);
