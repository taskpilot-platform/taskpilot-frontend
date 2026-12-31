import { useTranslation } from "react-i18next";
import { AlertCircle, CheckCircle2, Clock, Plus, Video } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatTaskDateDisplay } from "@/lib/projectTaskDate";
import {
  addDaysToKey,
  formatUtcShortMonthDay,
  formatUtcWeekdayLong,
} from "@/lib/calendarGrid";
import type { ProjectMeetingDto } from "@/types/meeting";
import type { TaskDto } from "@/types/task";

interface CalendarAgendaViewProps {
  selectedDateStr: string;
  todayStr: string;
  projectTimezoneId?: string;
  meetingsByDay: Map<string, ProjectMeetingDto[]>;
  tasksByDay: Map<string, TaskDto[]>;
  showMeetings: boolean;
  showTasks: boolean;
  isMobile?: boolean;
  onJoinMeeting: (meetingId: number) => void;
  onOpenTaskDetail?: (taskId: number) => void;
  onOpenSchedule: () => void;
}

export function CalendarAgendaView({
  selectedDateStr,
  todayStr,
  projectTimezoneId,
  meetingsByDay,
  tasksByDay,
  showMeetings,
  showTasks,
  isMobile = false,
  onJoinMeeting,
  onOpenTaskDetail,
  onOpenSchedule,
}: CalendarAgendaViewProps) {
  const { t, i18n } = useTranslation();

  const dayMeetings = showMeetings ? meetingsByDay.get(selectedDateStr) ?? [] : [];
  const dayTasks = showTasks ? tasksByDay.get(selectedDateStr) ?? [] : [];

  const upcomingDays = Array.from({ length: 13 }, (_, idx) => addDaysToKey(selectedDateStr, idx + 1));

  const getRelativeLabel = (dayKey: string): string => {
    if (dayKey === todayStr) return t("calendar.today", { defaultValue: "Hôm nay" });
    if (dayKey === addDaysToKey(todayStr, 1)) return t("calendar.tomorrow", { defaultValue: "Ngày mai" });
    return formatUtcWeekdayLong(dayKey, i18n.language);
  };

  const renderMeetingCard = (m: ProjectMeetingDto) => {
    const isActive = m.status === "ACTIVE";
    const isScheduled = m.status === "SCHEDULED";
    const rawTime = m.scheduledStartTime || m.startedAt;
    const parsedTime = rawTime ? new Date(rawTime) : null;
    const timeDisplay =
      parsedTime && !Number.isNaN(parsedTime.getTime())
        ? parsedTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : t("calendar.flexible", { defaultValue: "Linh hoạt" });

    return (
      <Card
        key={`meet-${m.id}`}
        className={`overflow-hidden border transition-all ${
          isActive
            ? "border-emerald-500/60 bg-emerald-500/5 shadow-sm"
            : "border-border/80 border-l-[3px] border-l-[#5B5FC7] bg-card hover:border-[#5B5FC7]/60"
        }`}
        data-testid={`calendar-meeting-card-${m.id}`}
      >
        <CardContent className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
          <div className="space-y-1 flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge
                variant="outline"
                className={`text-[10px] font-medium gap-1 px-2 ${
                  isActive
                    ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                    : isScheduled
                      ? "bg-[#5B5FC7]/15 text-[#4B4FB8] dark:text-[#A8ADFF] border-[#5B5FC7]/30"
                      : "bg-muted text-muted-foreground border-border"
                }`}
              >
                <Video className="w-3 h-3" />
                {isActive
                  ? t("calendar.meeting_status_active", { defaultValue: "Đang diễn ra" })
                  : isScheduled
                    ? t("calendar.meeting_status_scheduled", { defaultValue: "Đã lên lịch" })
                    : m.status === "ENDING"
                      ? t("meetings.meeting_closing", { defaultValue: "Đang đóng phòng họp" })
                      : t("calendar.meeting_status_ended", { defaultValue: "Đã kết thúc" })}
              </Badge>
              <span className="text-xs font-mono font-semibold text-muted-foreground">
                {timeDisplay}
              </span>
              {m.recordingFileId != null && (
                <Badge variant="outline" className="text-[10px] py-0">
                  {t("meetings.recording_available", { defaultValue: "Có bản ghi" })}
                </Badge>
              )}
            </div>

            <h4 className="font-bold text-sm text-foreground truncate">{m.title}</h4>
            {m.description && (
              <p className="text-xs text-muted-foreground line-clamp-1">{m.description}</p>
            )}
            <div className="text-[11px] text-muted-foreground flex items-center gap-2">
              <span>
                {t("calendar.organized_by", { defaultValue: "Tổ chức bởi:" })}{" "}
                <span className="font-medium text-foreground">{m.hostName}</span>
              </span>
              <span>•</span>
              <span>
                {m.activeParticipantsCount || 0}{" "}
                {t("calendar.participants", { defaultValue: "người tham gia" })}
              </span>
            </div>
          </div>

          <Button
            size="sm"
            onClick={() => onJoinMeeting(m.id)}
            className={
              isActive
                ? "bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5 text-xs font-medium shrink-0"
                : "bg-[#5B5FC7] hover:bg-[#4F52B2] text-white gap-1.5 text-xs font-medium shrink-0"
            }
            data-testid={`join-calendar-meeting-${m.id}`}
          >
            <Video className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {isActive
                ? t("calendar.join_meeting", { defaultValue: "Tham gia ngay" })
                : t("calendar.start_meeting_now", { defaultValue: "Bắt đầu họp" })}
            </span>
          </Button>
        </CardContent>
      </Card>
    );
  };

  const renderTaskCard = (task: TaskDto) => (
    <Card
      key={`task-${task.id}`}
      onClick={() => onOpenTaskDetail?.(task.id)}
      className="border-border/80 border-l-[3px] border-l-amber-500 bg-card hover:border-amber-500/60 cursor-pointer transition-all hover:shadow-xs"
      data-testid={`calendar-task-card-${task.id}`}
    >
      <CardContent className="p-3.5 flex items-center justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] bg-muted/60 px-1.5 py-0.5 rounded font-medium text-muted-foreground">
              TP-{task.id}
            </span>
            <Badge variant="outline" className="text-[10px] font-normal py-0">
              {task.priority}
            </Badge>
            <Badge variant="secondary" className="text-[10px] py-0 font-normal">
              {task.status}
            </Badge>
          </div>
          <h4 className="text-xs font-semibold text-foreground truncate">{task.title}</h4>
        </div>
        <div className="text-right space-y-0.5 shrink-0">
          <span className="text-[11px] text-amber-800 dark:text-amber-300 font-medium flex items-center justify-end gap-1">
            <AlertCircle className="w-3 h-3" />
            {task.dueDate
              ? formatTaskDateDisplay(task.dueDate, task.projectTimezoneId || projectTimezoneId)
              : t("calendar.due_today", { defaultValue: "Hạn chót hôm nay" })}
          </span>
          <span className="block text-[10px] text-muted-foreground font-mono">
            {task.projectTimezoneId || projectTimezoneId || "Asia/Ho_Chi_Minh"}
          </span>
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div
      className={`flex-1 overflow-y-auto p-3 sm:p-5 space-y-6 bg-card/40 dark:bg-[#141414] ${
        isMobile ? "pb-24" : ""
      }`}
      data-testid="calendar-agenda-view"
    >
      {/* Selected Day Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#5B5FC7]" />
            <span>{formatUtcShortMonthDay(selectedDateStr, i18n.language)}</span>
            <span className="text-sm font-normal text-muted-foreground capitalize">
              {getRelativeLabel(selectedDateStr)}
            </span>
          </h3>
          {selectedDateStr === todayStr && (
            <Badge className="bg-[#5B5FC7]/15 text-[#4B4FB8] dark:text-[#A8ADFF] border-[#5B5FC7]/30 text-xs">
              {t("calendar.today_badge", { defaultValue: "Hôm nay" })}
            </Badge>
          )}
        </div>

        {dayMeetings.length === 0 && dayTasks.length === 0 ? (
          <Card className="border-dashed p-6 sm:p-8 text-center bg-card/50">
            <div className="w-10 h-10 rounded-full bg-muted/60 text-muted-foreground flex items-center justify-center mx-auto mb-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
            </div>
            <h4 className="font-semibold text-sm mb-1">
              {t("calendar.no_events", {
                defaultValue: "Không có lịch họp hoặc hạn chót nào trong ngày này",
              })}
            </h4>
            {!isMobile && (
              <>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto mb-4">
                  {t("calendar.no_events_desc", {
                    defaultValue:
                      "Lịch trình rảnh rỗi. Bạn có thể tận dụng thời gian để xử lý backlog hoặc lên lịch cuộc họp mới cùng nhóm.",
                  })}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onOpenSchedule}
                  className="gap-1.5 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t("calendar.start_meeting_now", { defaultValue: "Lên lịch cuộc họp ngay" })}
                </Button>
              </>
            )}
          </Card>
        ) : (
          <div className="space-y-2.5">
            {dayMeetings.map(renderMeetingCard)}
            {dayTasks.map(renderTaskCard)}
          </div>
        )}
      </section>

      {/* Multi-day MS Teams Agenda Lookahead (13 next days) */}
      <div className="space-y-4">
        {upcomingDays.map((dk) => {
          const meets = showMeetings ? meetingsByDay.get(dk) ?? [] : [];
          const ts = showTasks ? tasksByDay.get(dk) ?? [] : [];
          if (!isMobile && meets.length === 0 && ts.length === 0) return null;

          return (
            <section key={dk} className="space-y-2 border-t border-border/50 pt-3">
              <div className="flex items-baseline gap-2">
                <h4 className="text-sm font-bold text-foreground">
                  {formatUtcShortMonthDay(dk, i18n.language)}
                </h4>
                <span className="text-xs text-muted-foreground capitalize">
                  {getRelativeLabel(dk)}
                </span>
              </div>
              {meets.length === 0 && ts.length === 0 ? (
                <p className="text-xs text-muted-foreground/80">
                  {t("calendar.no_events_short", { defaultValue: "Không có sự kiện" })}
                </p>
              ) : (
                <div className="space-y-2">
                  {meets.map(renderMeetingCard)}
                  {ts.map(renderTaskCard)}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
