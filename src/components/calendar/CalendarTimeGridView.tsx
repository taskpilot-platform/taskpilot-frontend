import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ListTodo, Video } from "lucide-react";
import {
  computeOverlapColumns,
  formatUtcWeekdayShort,
  getDayKeyNumber,
} from "@/lib/calendarGrid";
import type { ProjectMeetingDto } from "@/types/meeting";
import type { TaskDto } from "@/types/task";
import type { CalendarTimeScale } from "@/types/preferences";

interface CalendarTimeGridViewProps {
  dayKeys: string[];
  todayStr: string;
  timeScale: CalendarTimeScale;
  meetingsByDay: Map<string, ProjectMeetingDto[]>;
  tasksByDay: Map<string, TaskDto[]>;
  showMeetings: boolean;
  showTasks: boolean;
  onJoinMeeting: (meetingId: number) => void;
  onOpenTaskDetail?: (taskId: number) => void;
  isMobile?: boolean;
}

interface DayBlock {
  id: number;
  meeting: ProjectMeetingDto;
  startMinute: number;
  endMinute: number;
  timeLabel: string;
}

function toDayBlocks(meetings: ProjectMeetingDto[]): DayBlock[] {
  const blocks: DayBlock[] = [];
  for (const m of meetings) {
    const startRaw = m.scheduledStartTime || m.startedAt;
    if (!startRaw) continue;
    const startDate = new Date(startRaw);
    if (Number.isNaN(startDate.getTime())) continue;

    const startMinute = startDate.getHours() * 60 + startDate.getMinutes();
    let endMinute = startMinute + (m.durationSeconds ? Math.max(30, Math.round(m.durationSeconds / 60)) : 60);

    if (m.scheduledEndTime) {
      const endDate = new Date(m.scheduledEndTime);
      if (!Number.isNaN(endDate.getTime())) {
        const diffMin = Math.round((endDate.getTime() - startDate.getTime()) / 60_000);
        if (diffMin > 0) {
          endMinute = startMinute + diffMin;
        }
      }
    }

    // Clamp midnight-crossing meetings cleanly to end of day
    const clampedEnd = Math.min(1440, Math.max(startMinute + 30, endMinute));
    const timeLabel = startDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    blocks.push({
      id: m.id,
      meeting: m,
      startMinute,
      endMinute: clampedEnd,
      timeLabel,
    });
  }
  return blocks;
}

export function CalendarTimeGridView({
  dayKeys,
  todayStr,
  timeScale,
  meetingsByDay,
  tasksByDay,
  showMeetings,
  showTasks,
  onJoinMeeting,
  onOpenTaskDetail,
  isMobile = false,
}: CalendarTimeGridViewProps) {
  const { t, i18n } = useTranslation();
  const [nowMinute, setNowMinute] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setNowMinute(now.getHours() * 60 + now.getMinutes());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const { startHour, endHour } = useMemo(() => {
    let minH = isMobile ? 7 : 6;
    const maxH = 23;
    if (showMeetings) {
      for (const dk of dayKeys) {
        const blocks = toDayBlocks(meetingsByDay.get(dk) ?? []);
        for (const b of blocks) {
          minH = Math.min(minH, Math.floor(b.startMinute / 60));
        }
      }
    }
    return { startHour: Math.max(0, minH), endHour: maxH };
  }, [dayKeys, meetingsByDay, showMeetings, isMobile]);

  const slotHeightPx = timeScale === 30 ? 36 : 56;
  const pxPerMinute = slotHeightPx / timeScale;
  const totalSlots = ((endHour - startHour + 1) * 60) / timeScale;
  const gridHeightPx = totalSlots * slotHeightPx;
  const startMinuteOffset = startHour * 60;

  const hasAnyAllDayTasks =
    showTasks && dayKeys.some((dk) => (tasksByDay.get(dk)?.length ?? 0) > 0);

  return (
    <div
      className="flex flex-col flex-1 overflow-hidden bg-card dark:bg-[#141414]"
      data-testid={dayKeys.length === 1 ? "calendar-day-view" : "calendar-time-grid-view"}
    >
      {/* Day column headers (hidden on mobile since 7-day strip already sits above) */}
      {!isMobile && (
        <div className="flex border-b border-border/70 bg-card dark:bg-[#1B1B1B] shrink-0">
          <div className="w-16 shrink-0 border-r border-border/60" />
          <div
            className="flex-1 grid divide-x divide-border/60"
            style={{ gridTemplateColumns: `repeat(${dayKeys.length}, minmax(0, 1fr))` }}
          >
            {dayKeys.map((dk) => {
              const isToday = dk === todayStr;
              return (
                <div
                  key={dk}
                  className={`px-2 py-2 flex flex-col gap-0.5 ${
                    isToday ? "border-t-2 border-t-[#5B5FC7] bg-[#5B5FC7]/5" : ""
                  }`}
                >
                  <span
                    className={`text-lg font-semibold leading-none ${
                      isToday ? "text-[#5B5FC7] dark:text-[#9CA2FF]" : "text-foreground"
                    }`}
                  >
                    {getDayKeyNumber(dk)}
                  </span>
                  <span className="text-[11px] text-muted-foreground capitalize">
                    {formatUtcWeekdayShort(dk, i18n.language)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* All-day Task Deadlines Strip */}
      {hasAnyAllDayTasks && (
        <div className="flex border-b border-border/70 bg-muted/20 shrink-0">
          <div className="w-16 shrink-0 border-r border-border/60 px-1 py-1.5 text-[10px] text-muted-foreground text-right">
            {t("calendar.deadlines_short", { defaultValue: "Hạn" })}
          </div>
          <div
            className="flex-1 grid divide-x divide-border/60"
            style={{ gridTemplateColumns: `repeat(${dayKeys.length}, minmax(0, 1fr))` }}
          >
            {dayKeys.map((dk) => {
              const dayTasks = tasksByDay.get(dk) ?? [];
              return (
                <div key={dk} className="p-1 space-y-1">
                  {dayTasks.map((task) => (
                    <button
                      key={`allday-task-${task.id}`}
                      type="button"
                      onClick={() => onOpenTaskDetail?.(task.id)}
                      className="w-full text-left truncate text-[10.5px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 border-l-2 border-l-amber-500 flex items-center gap-1 hover:bg-amber-500/25 transition-colors"
                      title={task.title}
                      data-testid={`calendar-task-card-${task.id}`}
                    >
                      <ListTodo className="h-3 w-3 shrink-0" />
                      <span className="truncate">{task.title}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Scrollable Hourly Grid */}
      <div className="flex-1 overflow-y-auto min-h-[420px] max-h-[680px]">
        <div className="flex relative" style={{ height: `${gridHeightPx}px` }}>
          {/* Time Gutter */}
          <div className="w-16 shrink-0 border-r border-border/60 relative select-none">
            {Array.from({ length: totalSlots }, (_, idx) => {
              const minute = startMinuteOffset + idx * timeScale;
              const hh = String(Math.floor(minute / 60)).padStart(2, "0");
              const mm = String(minute % 60).padStart(2, "0");
              return (
                <div
                  key={minute}
                  className="absolute right-2 text-[10px] text-muted-foreground font-mono -translate-y-1/2"
                  style={{ top: `${idx * slotHeightPx}px` }}
                >
                  {idx > 0 ? `${hh}:${mm}` : ""}
                </div>
              );
            })}
          </div>

          {/* Day Columns */}
          <div
            className="flex-1 grid divide-x divide-border/50 relative"
            style={{ gridTemplateColumns: `repeat(${dayKeys.length}, minmax(0, 1fr))` }}
          >
            {/* Horizontal gridlines spanning full width */}
            {Array.from({ length: totalSlots }, (_, idx) => (
              <div
                key={`line-${idx}`}
                className="pointer-events-none absolute left-0 right-0 border-t border-border/40"
                style={{ top: `${idx * slotHeightPx}px` }}
              />
            ))}

            {dayKeys.map((dk) => {
              const isToday = dk === todayStr;
              const blocks = showMeetings ? toDayBlocks(meetingsByDay.get(dk) ?? []) : [];
              const positioned = computeOverlapColumns(blocks);
              const showNowLine =
                isToday && nowMinute >= startMinuteOffset && nowMinute <= (endHour + 1) * 60;
              const nowTopPx = (nowMinute - startMinuteOffset) * pxPerMinute;

              return (
                <div key={dk} className="relative h-full">
                  {positioned.map(({ event, column, totalColumns, topMinute, durationMinute }) => {
                    const topPx = Math.max(0, (topMinute - startMinuteOffset) * pxPerMinute);
                    const heightPx = Math.max(28, durationMinute * pxPerMinute);
                    const widthPct = 100 / totalColumns;
                    const leftPct = column * widthPct;
                    const isActive = event.meeting.status === "ACTIVE";
                    const isEnded = event.meeting.status === "ENDED";

                    return (
                      <button
                        key={`grid-mtg-${event.id}`}
                        type="button"
                        onClick={() => onJoinMeeting(event.id)}
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                        }}
                        className={`absolute rounded-md px-2 py-1 text-left overflow-hidden border transition-colors shadow-xs z-10 ${
                          isActive
                            ? "bg-emerald-600/90 text-white border-emerald-400 hover:bg-emerald-600"
                            : isEnded
                              ? "bg-muted/80 text-muted-foreground border-border border-l-[3px] border-l-muted-foreground/50 hover:bg-muted"
                              : "bg-[#5B5FC7]/15 dark:bg-[#3D3E66]/85 text-foreground border-[#5B5FC7]/40 border-l-[3px] border-l-[#5B5FC7] hover:bg-[#5B5FC7]/25"
                        }`}
                        data-testid={`calendar-meeting-card-${event.id}`}
                        title={`${event.timeLabel} — ${event.meeting.title}`}
                      >
                        <div className="flex items-center gap-1 text-[11px] font-semibold truncate leading-tight">
                          <Video className="h-3 w-3 shrink-0" />
                          <span className="truncate">{event.meeting.title}</span>
                        </div>
                        {heightPx >= 42 && (
                          <div className="text-[10px] opacity-80 font-mono truncate">
                            {event.timeLabel}
                            {isActive ? " • Live" : ""}
                          </div>
                        )}
                      </button>
                    );
                  })}

                  {showNowLine && (
                    <div
                      className="pointer-events-none absolute left-0 right-0 z-20 flex items-center"
                      style={{ top: `${nowTopPx}px` }}
                      data-testid="calendar-now-indicator"
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-full -ml-1.5 ${
                          isMobile ? "bg-[#E87C5C]" : "bg-[#5B5FC7]"
                        }`}
                      />
                      <div
                        className={`flex-1 h-[1.5px] ${
                          isMobile ? "bg-[#E87C5C]" : "bg-[#5B5FC7]"
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
