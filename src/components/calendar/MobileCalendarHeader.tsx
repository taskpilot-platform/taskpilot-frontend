import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import {
  formatUtcWeekdayShort,
  getDayKeyNumber,
  getMonthTitleFromKey,
  getWeekDays,
} from "@/lib/calendarGrid";
import type { CalendarDefaultView } from "@/types/preferences";

interface MobileCalendarHeaderProps {
  selectedDateStr: string;
  todayStr: string;
  effectiveView: "AGENDA" | "DAY";
  meetingsByDay: Map<string, unknown[]>;
  tasksByDay: Map<string, unknown[]>;
  onSelectView: (view: CalendarDefaultView) => void;
  onSelectDay: (dayKey: string) => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onOpenSchedule: () => void;
}

export function MobileCalendarHeader({
  selectedDateStr,
  todayStr,
  effectiveView,
  meetingsByDay,
  tasksByDay,
  onSelectView,
  onSelectDay,
  onPrevWeek,
  onNextWeek,
  onOpenSchedule,
}: MobileCalendarHeaderProps) {
  const { t, i18n } = useTranslation();
  const weekDays = useMemo(() => getWeekDays(selectedDateStr, false), [selectedDateStr]);

  return (
    <>
      <div
        className="bg-card dark:bg-[#0D0D0D] border-b border-border/70 px-3 pt-2.5 pb-2 space-y-2.5"
        data-testid="mobile-calendar-header"
      >
        {/* Row 1: Month Title + Week nav */}
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-foreground capitalize">
            {getMonthTitleFromKey(selectedDateStr, i18n.language)}
          </h2>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={onPrevWeek}
              aria-label="Previous week"
              className="h-8 w-8 inline-flex items-center justify-center rounded-full hover:bg-accent text-muted-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onNextWeek}
              aria-label="Next week"
              className="h-8 w-8 inline-flex items-center justify-center rounded-full hover:bg-accent text-muted-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Row 2: Agenda | Day Pill Tabs */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectView("AGENDA")}
            className={`px-3.5 py-1 rounded-full text-xs font-medium transition-colors border ${
              effectiveView === "AGENDA"
                ? "bg-[#5B5FC7]/20 border-[#5B5FC7] text-[#4B4FB8] dark:text-[#A8ADFF] font-semibold"
                : "bg-transparent border-border text-muted-foreground"
            }`}
            data-testid="calendar-agenda-view-btn"
          >
            {t("calendar.view_agenda_short", { defaultValue: "Lịch trình" })}
          </button>
          <button
            type="button"
            onClick={() => onSelectView("DAY")}
            className={`px-3.5 py-1 rounded-full text-xs font-medium transition-colors border ${
              effectiveView === "DAY"
                ? "bg-[#5B5FC7]/20 border-[#5B5FC7] text-[#4B4FB8] dark:text-[#A8ADFF] font-semibold"
                : "bg-transparent border-border text-muted-foreground"
            }`}
            data-testid="calendar-day-view-btn"
          >
            {t("calendar.view_day", { defaultValue: "Ngày" })}
          </button>
        </div>

        {/* Row 3: Horizontal 7-day Strip */}
        <div className="grid grid-cols-7 gap-1 pt-1">
          {weekDays.map((dk) => {
            const isSelected = dk === selectedDateStr;
            const isToday = dk === todayStr;
            const hasDot =
              (meetingsByDay.get(dk)?.length ?? 0) > 0 ||
              (tasksByDay.get(dk)?.length ?? 0) > 0;
            const weekdayLetter = formatUtcWeekdayShort(dk, i18n.language).slice(0, 2);

            return (
              <button
                key={dk}
                type="button"
                onClick={() => onSelectDay(dk)}
                className="flex flex-col items-center gap-1 py-1"
                data-testid={`mobile-day-pill-${dk}`}
              >
                <span className="text-[10px] text-muted-foreground uppercase">{weekdayLetter}</span>
                <span
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-colors ${
                    isSelected
                      ? "bg-[#5B5FC7] text-white"
                      : isToday
                        ? "text-[#5B5FC7] dark:text-[#A8ADFF] ring-1 ring-[#5B5FC7]"
                        : "text-foreground"
                  }`}
                >
                  {getDayKeyNumber(dk)}
                </span>
                <span
                  className={`w-1 h-1 rounded-full ${
                    hasDot ? (isSelected ? "bg-[#5B5FC7]" : "bg-[#5B5FC7]/70") : "bg-transparent"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Floating Purple + FAB */}
      <button
        type="button"
        onClick={onOpenSchedule}
        aria-label={t("calendar.schedule_meeting", { defaultValue: "Lên lịch cuộc họp" })}
        data-testid="schedule-meeting-btn"
        className="fixed bottom-20 right-5 z-40 w-13 h-13 p-3.5 rounded-full bg-[#5B5FC7] hover:bg-[#4F52B2] text-white shadow-xl flex items-center justify-center active:scale-95 transition-transform"
      >
        <Plus className="w-6 h-6" />
      </button>
    </>
  );
}
