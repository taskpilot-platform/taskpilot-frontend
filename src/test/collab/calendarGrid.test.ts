import { describe, expect, it } from "vitest";
import {
  addDaysToKey,
  computeOverlapColumns,
  getIsoWeekNumber,
  getMonthMatrix,
  getWeekDays,
} from "@/lib/calendarGrid";

describe("calendarGrid UTC day-key helpers", () => {
  it("handles month/year rollover cleanly", () => {
    expect(addDaysToKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToKey("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDaysToKey("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDaysToKey("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("computes ISO week numbers and week/work-week day arrays", () => {
    expect(getIsoWeekNumber("2026-12-31")).toBe(53);
    expect(getWeekDays("2026-12-31", false)).toEqual([
      "2026-12-27",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
    expect(getWeekDays("2026-12-31", true)).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
    ]);
  });

  it("builds a Monday-first month matrix with ISO week annotations", () => {
    const rows = getMonthMatrix(2026, 11, false); // December 2026
    expect(rows.length).toBeGreaterThanOrEqual(5);
    expect(rows[0].days).toHaveLength(7);
    expect(rows.flatMap((r) => r.days).some((d) => d.dayKey === "2026-12-31" && d.inCurrentMonth)).toBe(true);
  });

  it("computes overlap columns and enforces minimum 30-min block duration", () => {
    const result = computeOverlapColumns([
      { id: 1, startMinute: 540, endMinute: 600 }, // 09:00 - 10:00
      { id: 2, startMinute: 570, endMinute: 630 }, // 09:30 - 10:30 (overlaps 1)
      { id: 3, startMinute: 720, endMinute: 720 }, // 12:00 - 12:00 (clamped to 30m)
    ]);

    const e1 = result.find((r) => r.event.id === 1)!;
    const e2 = result.find((r) => r.event.id === 2)!;
    const e3 = result.find((r) => r.event.id === 3)!;

    expect(e1.totalColumns).toBe(2);
    expect(e2.totalColumns).toBe(2);
    expect(e1.column).not.toBe(e2.column);

    expect(e3.totalColumns).toBe(1);
    expect(e3.durationMinute).toBe(30);
  });
});
