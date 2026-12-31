import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, PanelLeftClose } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getMonthMatrix,
  getMonthTitleFromKey,
  getWeekDays,
} from "@/lib/calendarGrid";

interface CalendarMiniMonthProps {
  selectedDateStr: string;
  todayStr: string;
  viewMode: "AGENDA" | "DAY" | "WORK_WEEK" | "WEEK" | "MONTH";
  meetingsByDay: Map<string, unknown[]>;
  tasksByDay: Map<string, unknown[]>;
  showMeetings: boolean;
  showTasks: boolean;
  meetingsCount: number;
  tasksCount: number;
  onToggleMeetings: (checked: boolean) => void;
  onToggleTasks: (checked: boolean) => void;
  onSelectDay: (dayKey: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onCollapseSidebar?: () => void;
}

export function CalendarMiniMonth({
  selectedDateStr,
  todayStr,
  viewMode,
  meetingsByDay,
  tasksByDay,
  showMeetings,
  showTasks,
  meetingsCount,
  tasksCount,
  onToggleMeetings,
  onToggleTasks,
  onSelectDay,
  onPrevMonth,
  onNextMonth,
  onCollapseSidebar,
}: CalendarMiniMonthProps) {
  const { t, i18n } = useTranslation();
  const [year, month] = useMemo(() => {
    const parts = selectedDateStr.split("-");
    return [Number(parts[0]) || new Date().getFullYear(), (Number(parts[1]) || 1) - 1];
  }, [selectedDateStr]);

  const rows = useMemo(() => getMonthMatrix(year, month, true), [year, month]);
  const highlightedDays = useMemo(() => {
    if (viewMode === "WEEK" || viewMode === "WORK_WEEK") {
      return new Set(getWeekDays(selectedDateStr, viewMode === "WORK_WEEK"));
    }
    return new Set([selectedDateStr]);
  }, [selectedDateStr, viewMode]);

  const dayHeaders =
    i18n.language === "vi"
      ? ["CN", "T2", "T3", "T4", "T5", "T6", "T7"]
      : ["S", "M", "T", "W", "T", "F", "S"];

  return (
    <aside
      className="w-[244px] shrink-0 border-r border-border/70 bg-card/80 dark:bg-[#1B1B1B] p-3 flex flex-col gap-4 select-none"
      data-testid="calendar-sidebar"
    >
      <div className="flex items-center justify-between px-1">
        <span className="text-sm font-bold text-foreground">
          {t("calendar.sidebar_title", { defaultValue: "Lịch" })}
        </span>
        {onCollapseSidebar && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-foreground"
            onClick={onCollapseSidebar}
            title={t("calendar.hide_sidebar", { defaultValue: "Ẩn lịch nhỏ" })}
            data-testid="calendar-sidebar-collapse-btn"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Mini Month Grid with ISO Week Numbers */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-semibold text-foreground capitalize">
            {getMonthTitleFromKey(selectedDateStr, i18n.language)}
          </span>
          <div className="flex items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onClick={onPrevMonth}
              aria-label="Previous month"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onClick={onNextMonth}
              aria-label="Next month"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-8 text-center text-[10px] font-medium text-muted-foreground">
          <span />
          {dayHeaders.map((h) => (
            <span key={h} className="py-1">
              {h}
            </span>
          ))}
        </div>

        <div className="space-y-0.5">
          {rows.map((row) => (
            <div key={row.isoWeek} className="grid grid-cols-8 items-center text-center text-[11px]">
              <span className="text-[10px] text-muted-foreground/70 font-mono">{row.isoWeek}</span>
              {row.days.map((d) => {
                const isSelected = d.dayKey === selectedDateStr;
                const isToday = d.dayKey === todayStr;
                const inRange = highlightedDays.has(d.dayKey);
                const hasMeet = (meetingsByDay.get(d.dayKey)?.length ?? 0) > 0;
                const hasTask = (tasksByDay.get(d.dayKey)?.length ?? 0) > 0;

                return (
                  <button
                    key={d.dayKey}
                    type="button"
                    onClick={() => onSelectDay(d.dayKey)}
                    className={`relative h-7 flex flex-col items-center justify-center rounded-md transition-colors ${
                      inRange && !isSelected
                        ? "bg-[#5B5FC7]/15 dark:bg-[#5B5FC7]/25 text-foreground"
                        : ""
                    } ${
                      isSelected
                        ? "bg-[#5B5FC7] text-white font-bold shadow-xs"
                        : isToday
                          ? "font-bold text-[#5B5FC7] dark:text-[#9CA2FF] ring-1 ring-[#5B5FC7]/60"
                          : d.inCurrentMonth
                            ? "text-foreground hover:bg-accent"
                            : "text-muted-foreground/50 hover:bg-accent/60"
                    }`}
                  >
                    <span className="leading-none">{d.day}</span>
                    {(hasMeet || hasTask) && (
                      <span className="flex gap-0.5 mt-0.5">
                        {hasMeet && (
                          <span
                            className={`w-1 h-1 rounded-full ${
                              isSelected ? "bg-white" : "bg-[#5B5FC7]"
                            }`}
                          />
                        )}
                        {hasTask && (
                          <span
                            className={`w-1 h-1 rounded-full ${
                              isSelected ? "bg-amber-200" : "bg-amber-500"
                            }`}
                          />
                        )}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* My Calendars Checklist */}
      <div className="pt-3 border-t border-border/60 space-y-2 px-1">
        <div className="text-xs font-semibold text-foreground">
          {t("calendar.my_calendars", { defaultValue: "Lịch của tôi" })}
        </div>

        <label className="flex items-center gap-2 cursor-pointer text-xs text-muted-foreground hover:text-foreground">
          <input
            type="checkbox"
            checked={showMeetings}
            onChange={(e) => onToggleMeetings(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[#5B5FC7]"
          />
          <span className="w-2.5 h-2.5 rounded-sm bg-[#5B5FC7] shrink-0" />
          <span className="truncate">
            {t("calendar.filter_meetings", {
              count: meetingsCount,
              defaultValue: `Cuộc họp (${meetingsCount})`,
            })}
          </span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer text-xs text-muted-foreground hover:text-foreground">
          <input
            type="checkbox"
            checked={showTasks}
            onChange={(e) => onToggleTasks(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-amber-500"
          />
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 shrink-0" />
          <span className="truncate">
            {t("calendar.filter_tasks", {
              count: tasksCount,
              defaultValue: `Hạn chót Tasks (${tasksCount})`,
            })}
          </span>
        </label>
      </div>
    </aside>
  );
}
