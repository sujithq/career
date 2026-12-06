const DAY = 86_400_000;

export function dateUtc(iso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    throw new Error(`Invalid source date: ${iso}`);
  }

  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  const value = Date.UTC(year, month - 1, day);
  if (new Date(value).toISOString().slice(0, 10) !== iso) {
    throw new Error(`Invalid calendar date: ${iso}`);
  }
  return value;
}

export function calendarDays(from: string, to: string): number {
  const days = (dateUtc(to) - dateUtc(from)) / DAY + 1;
  if (days < 1) throw new Error(`Reversed source interval: ${from} - ${to}`);
  return days;
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(dateUtc(iso));
}

export function formatRange(from: string, to: string): string {
  return `${formatDate(from)} - ${formatDate(to)}`;
}

export function uniqueCalendarDays(
  intervals: ReadonlyArray<{ from: string; to: string }>
): number {
  let days = 0;
  let coveredUntil = -Infinity;

  for (const interval of [...intervals].sort((left, right) =>
    left.from.localeCompare(right.from)
  )) {
    const from = Math.max(dateUtc(interval.from), coveredUntil + DAY);
    const to = dateUtc(interval.to);
    if (from <= to) days += (to - from) / DAY + 1;
    coveredUntil = Math.max(coveredUntil, to);
  }
  return days;
}

export function rangeGeometry(
  year: number,
  from: string,
  to: string
): { left: number; width: number } {
  const start = Date.UTC(year, 0, 1);
  const length = Date.UTC(year + 1, 0, 1) - start;
  return {
    left: (dateUtc(from) - start) / length,
    width: (dateUtc(to) + DAY - dateUtc(from)) / length
  };
}
