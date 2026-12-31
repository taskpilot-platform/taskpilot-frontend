const FIVE_MINUTES_MS = 5 * 60 * 1000;

export interface GroupableMessage {
  senderId?: number | string | null;
  senderName?: string;
  createdAt?: string;
  type?: string;
}

function parseValidDate(iso?: string): Date | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isDifferentCalendarDay(
  prevIso: string | undefined,
  currIso: string | undefined
): boolean {
  const curr = parseValidDate(currIso);
  if (!curr) return false;
  const prev = parseValidDate(prevIso);
  if (!prev) return true;
  return !isSameLocalDay(prev, curr);
}

export function getDateDividerLabel(
  iso: string | undefined,
  labels: { today: string; yesterday: string },
  locale: string
): string {
  const date = parseValidDate(iso);
  if (!date) return "";

  const now = new Date();
  if (isSameLocalDay(date, now)) {
    return labels.today;
  }

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (isSameLocalDay(date, yesterday)) {
    return labels.yesterday;
  }

  try {
    return new Intl.DateTimeFormat(locale || "vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date);
  } catch {
    const dd = String(date.getDate()).padStart(2, "0");
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${date.getFullYear()}`;
  }
}

export function shouldGroupWithPrevious(
  prev: GroupableMessage | undefined,
  curr: GroupableMessage
): boolean {
  if (!prev) return false;
  if (prev.type === "SYSTEM" || curr.type === "SYSTEM") return false;

  const sameSender =
    prev.senderId != null && curr.senderId != null
      ? String(prev.senderId) === String(curr.senderId)
      : Boolean(prev.senderName) && prev.senderName === curr.senderName;
  if (!sameSender) return false;

  if (isDifferentCalendarDay(prev.createdAt, curr.createdAt)) return false;

  const prevDate = parseValidDate(prev.createdAt);
  const currDate = parseValidDate(curr.createdAt);
  if (!prevDate || !currDate) return false;

  return Math.abs(currDate.getTime() - prevDate.getTime()) <= FIVE_MINUTES_MS;
}

export function formatSidebarTime(iso?: string | null): string {
  const date = parseValidDate(iso ?? undefined);
  if (!date) return "";

  const now = new Date();
  if (isSameLocalDay(date, now)) {
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${mm}/${dd}`;
}
