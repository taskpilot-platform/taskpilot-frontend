/**
 * Pure UTC day-key helpers for MS Teams Calendar views.
 * Operates on "YYYY-MM-DD" strings via Date.UTC / getUTC* so tests using fake
 * timezone-shifted Date constructors never overflow or lose hours.
 */

export interface CalendarGridEvent {
  id: number;
  startMinute: number;
  endMinute: number;
}

export interface PositionedEvent<T extends CalendarGridEvent = CalendarGridEvent> {
  event: T;
  column: number;
  totalColumns: number;
  topMinute: number;
  durationMinute: number;
}

export interface MonthWeekRow {
  isoWeek: number;
  days: Array<{ day: number; dayKey: string; inCurrentMonth: boolean }>;
}

const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDayKeyUtc(dayKey: string): Date {
  const m = DAY_KEY_RE.exec(dayKey);
  if (!m) {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function formatUtcDayKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysToKey(dayKey: string, delta: number): string {
  const dt = parseDayKeyUtc(dayKey);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return formatUtcDayKey(dt);
}

/** 0 = Sunday .. 6 = Saturday */
export function getDayOfWeekUtc(dayKey: string): number {
  return parseDayKeyUtc(dayKey).getUTCDay();
}

export function getIsoWeekNumber(dayKey: string): number {
  const dt = parseDayKeyUtc(dayKey);
  // Shift to Thursday of the same ISO week (Monday-based)
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  return Math.ceil(((dt.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

/**
 * Returns day keys for a week containing `anchorDayKey`.
 * - Full week: 7 days starting Sunday (matching MS Teams screenshot).
 * - Work week: 5 days Mon–Fri.
 */
export function getWeekDays(anchorDayKey: string, workWeekOnly: boolean): string[] {
  const dow = getDayOfWeekUtc(anchorDayKey); // 0=Sun..6=Sat
  if (workWeekOnly) {
    const offsetToMonday = dow === 0 ? -6 : 1 - dow;
    const monday = addDaysToKey(anchorDayKey, offsetToMonday);
    return Array.from({ length: 5 }, (_, i) => addDaysToKey(monday, i));
  }
  const sunday = addDaysToKey(anchorDayKey, -dow);
  return Array.from({ length: 7 }, (_, i) => addDaysToKey(sunday, i));
}

/**
 * Returns a month grid aligned Monday-first (6 rows max, trimmed to 5 if last row is entirely next month),
 * each row annotated with its ISO week number.
 */
export function getMonthMatrix(year: number, monthIndex: number, sundayFirst = false): MonthWeekRow[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1));
  const lastOfMonth = new Date(Date.UTC(year, monthIndex + 1, 0));
  const firstKey = formatUtcDayKey(firstOfMonth);
  const firstDow = firstOfMonth.getUTCDay(); // 0=Sun..6=Sat
  const leading = sundayFirst ? firstDow : (firstDow + 6) % 7;
  const totalDays = lastOfMonth.getUTCDate();
  const totalCells = Math.ceil((leading + totalDays) / 7) * 7;

  const startKey = addDaysToKey(firstKey, -leading);
  const rows: MonthWeekRow[] = [];
  for (let i = 0; i < totalCells; i += 7) {
    const days: MonthWeekRow["days"] = [];
    for (let j = 0; j < 7; j++) {
      const key = addDaysToKey(startKey, i + j);
      const dt = parseDayKeyUtc(key);
      days.push({
        day: dt.getUTCDate(),
        dayKey: key,
        inCurrentMonth: dt.getUTCFullYear() === year && dt.getUTCMonth() === monthIndex,
      });
    }
    rows.push({
      isoWeek: getIsoWeekNumber(days[3].dayKey),
      days,
    });
  }
  return rows;
}

export function formatUtcShortMonthDay(dayKey: string, locale: string): string {
  const dt = parseDayKeyUtc(dayKey);
  return dt.toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatUtcWeekdayShort(dayKey: string, locale: string): string {
  const dt = parseDayKeyUtc(dayKey);
  return dt.toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
    weekday: "short",
    timeZone: "UTC",
  });
}

export function formatUtcWeekdayLong(dayKey: string, locale: string): string {
  const dt = parseDayKeyUtc(dayKey);
  return dt.toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
}

export function formatUtcDateRangeLabel(dayKeys: string[], locale: string): string {
  if (dayKeys.length === 0) return "";
  const first = parseDayKeyUtc(dayKeys[0]);
  const last = parseDayKeyUtc(dayKeys[dayKeys.length - 1]);
  const lang = locale === "vi" ? "vi-VN" : "en-US";
  const fmt = new Intl.DateTimeFormat(lang, {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  if (dayKeys.length === 1) {
    return fmt.format(first);
  }
  return `${fmt.format(first)} – ${fmt.format(last)}`;
}

export function getDayKeyNumber(dayKey: string): number {
  return parseDayKeyUtc(dayKey).getUTCDate();
}

export function getMonthTitleFromKey(dayKey: string, locale: string): string {
  const dt = parseDayKeyUtc(dayKey);
  return dt.toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Computes side-by-side layout columns for overlapping events inside a single day column.
 * Handles missing/inverted durations (minimum 30 min) and clamps to [0, 1440].
 */
export function computeOverlapColumns<T extends CalendarGridEvent>(events: T[]): PositionedEvent<T>[] {
  if (events.length === 0) return [];
  const normalized = events
    .map((event) => {
      const start = Math.max(0, Math.min(1410, Math.floor(event.startMinute)));
      const rawEnd = Math.floor(event.endMinute);
      const end = Math.min(1440, Math.max(start + 30, rawEnd));
      return { event, start, end };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  // Split into connected overlap clusters
  const clusters: Array<typeof normalized> = [];
  let current: typeof normalized = [];
  let clusterEnd = -1;
  for (const item of normalized) {
    if (current.length === 0 || item.start < clusterEnd) {
      current.push(item);
      clusterEnd = Math.max(clusterEnd, item.end);
    } else {
      clusters.push(current);
      current = [item];
      clusterEnd = item.end;
    }
  }
  if (current.length > 0) clusters.push(current);

  const positioned: PositionedEvent<T>[] = [];
  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const assigned: Array<{ item: (typeof normalized)[number]; col: number }> = [];
    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.start);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.end);
      } else {
        colEnds[col] = item.end;
      }
      assigned.push({ item, col });
    }
    const totalColumns = colEnds.length;
    for (const { item, col } of assigned) {
      positioned.push({
        event: item.event,
        column: col,
        totalColumns,
        topMinute: item.start,
        durationMinute: item.end - item.start,
      });
    }
  }
  return positioned;
}
