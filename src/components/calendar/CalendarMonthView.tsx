import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ListTodo, Video } from "lucide-react";
import { getMonthMatrix } from "@/lib/calendarGrid";
import type { ProjectMeetingDto } from "@/types/meeting";
import type { TaskDto } from "@/types/task";

interface CalendarMonthViewProps {
  selectedDateStr: string;
  todayStr: string;
  meetingsByDay: Map<string, ProjectMeetingDto[]>;
  tasksByDay: Map<string, TaskDto[]>;
  showMeetings: boolean;
  showTasks: boolean;
  onSelectDay: (dayKey: string) => void;
}

export function CalendarMonthView({
  selectedDateStr,
  todayStr,
  meetingsByDay,
  tasksByDay,
  showMeetings,
  showTasks,
  onSelectDay,
}: CalendarMonthViewProps) {
  const { i18n } = useTranslation();
  const [year, month] = useMemo(() => {
    const parts = selectedDateStr.split("-");
    return [Number(parts[0]) || new Date().getFullYear(), (Number(parts[1]) || 1) - 1];
  }, [selectedDateStr]);

  const rows = useMemo(() => getMonthMatrix(year, month, false), [year, month]);
  const weekdays =
    i18n.language === "vi"
      ? ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"]
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  return (
    <div
      className="flex-1 bg-card dark:bg-[#141414] overflow-hidden"
      data-testid="calendar-month-view"
    >
      <div className="grid grid-cols-7 border-b border-border/70 bg-muted/30 dark:bg-[#1B1B1B] text-center text-xs font-semibold py-2">
        {weekdays.map((weekday) => (
          <div key={weekday} className="text-muted-foreground py-0.5 truncate px-1">
            {weekday}
          </div>
        ))}
      </div>

      <div className="divide-y divide-border/60">
        {rows.map((row) => (
          <div key={row.isoWeek} className="grid grid-cols-7 divide-x divide-border/60">
            {row.days.map((d) => {
              if (!d.inCurrentMonth) {
                return (
                  <button
                    key={d.dayKey}
                    type="button"
                    onClick={() => onSelectDay(d.dayKey)}
                    className="min-h-[108px] bg-muted/15 dark:bg-[#111111] p-2 text-left text-muted-foreground/50 hover:bg-muted/30 transition-colors"
                    data-testid={`calendar-cell-${d.dayKey}`}
                  >
                    <span className="text-xs font-medium">{d.day}</span>
                  </button>
                );
              }

              const isToday = d.dayKey === todayStr;
              const isSelected = d.dayKey === selectedDateStr;
              const dayMeets = showMeetings ? meetingsByDay.get(d.dayKey) ?? [] : [];
              const dayTasks = showTasks ? tasksByDay.get(d.dayKey) ?? [] : [];
              const total = dayMeets.length + dayTasks.length;

              return (
                <div
                  key={d.dayKey}
                  onClick={() => onSelectDay(d.dayKey)}
                  className={`min-h-[108px] p-2 flex flex-col cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-[#5B5FC7]/10 ring-1 ring-inset ring-[#5B5FC7]/50"
                      : "hover:bg-muted/30 bg-card dark:bg-[#141414]"
                  }`}
                  data-testid={`calendar-cell-${d.dayKey}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`text-xs font-semibold inline-flex items-center justify-center w-6 h-6 rounded-full ${
                        isToday
                          ? "bg-[#5B5FC7] text-white font-bold shadow-xs"
                          : "text-foreground"
                      }`}
                    >
                      {d.day}
                    </span>
                    {total > 0 && (
                      <span className="text-[10px] text-muted-foreground font-mono">{total}</span>
                    )}
                  </div>

                  <div className="space-y-1 overflow-hidden flex-1">
                    {dayMeets.slice(0, 2).map((m) => (
                      <div
                        key={`m-${m.id}`}
                        className={`truncate text-[10px] px-1.5 py-0.5 rounded-sm border-l-2 flex items-center gap-1 font-medium ${
                          m.status === "ACTIVE"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-l-emerald-500"
                            : "bg-[#5B5FC7]/15 text-[#3F4399] dark:text-[#C5C8FF] border-l-[#5B5FC7]"
                        }`}
                        title={m.title}
                      >
                        <Video className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{m.title}</span>
                      </div>
                    ))}

                    {dayTasks.slice(0, 2).map((task) => (
                      <div
                        key={`t-${task.id}`}
                        className="truncate text-[10px] px-1.5 py-0.5 rounded-sm bg-amber-500/15 text-amber-800 dark:text-amber-300 border-l-2 border-l-amber-500 flex items-center gap-1 font-medium"
                        title={task.title}
                      >
                        <ListTodo className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{task.title}</span>
                      </div>
                    ))}

                    {total > 2 && (
                      <span className="text-[9.5px] text-muted-foreground block pl-1">
                        +{total - 2}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
