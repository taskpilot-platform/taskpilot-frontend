import React from "react";
import { useTranslation } from "react-i18next";
import { Video, Play, ScrollText, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProjectMeetingDto } from "@/types/meeting";

interface ChatMeetingTimelineItemProps {
  meeting: ProjectMeetingDto;
  onJoin?: (meetingId: number) => void;
  onOpenRecap: (meeting: ProjectMeetingDto) => void;
}

function formatMeetingDurationShort(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return "";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  return `${secs}s`;
}

function formatClock(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatRange(meeting: ProjectMeetingDto, locale: string): string {
  const startIso = meeting.startedAt || meeting.scheduledStartTime;
  if (!startIso) return "";
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return "";
  const datePart = new Intl.DateTimeFormat(locale || "vi-VN", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(start);
  const startTime = formatClock(startIso);
  const endTime = formatClock(meeting.endedAt || meeting.scheduledEndTime);
  return endTime ? `${datePart} ${startTime} - ${endTime}` : `${datePart} ${startTime}`;
}

export const ChatMeetingTimelineItem: React.FC<ChatMeetingTimelineItemProps> = ({
  meeting,
  onJoin,
  onOpenRecap,
}) => {
  const { t, i18n } = useTranslation();
  const durationLabel = formatMeetingDurationShort(meeting.durationSeconds);
  const hasRecap = Boolean(
    meeting.recordingFileId ||
      meeting.completedRecordingFileId ||
      meeting.recordingStatus === "COMPLETED" ||
      meeting.hasTranscript
  );
  const startTimeLabel = formatClock(meeting.startedAt || meeting.scheduledStartTime);
  const endTimeLabel = formatClock(meeting.endedAt);

  if (meeting.status === "ACTIVE") {
    return (
      <div className="my-3.5 space-y-2" data-testid={`chat-meeting-card-${meeting.id}`}>
        <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
          <Video className="h-3.5 w-3.5 shrink-0" />
          {startTimeLabel && <span>{startTimeLabel}</span>}
          <span>{t("chat.meeting_started", { defaultValue: "Cuộc họp đã bắt đầu" })}</span>
        </div>

        <div className="rounded-lg border border-[#5B5FC7]/40 dark:border-[#7F85F5]/40 bg-[#F9F9F9] dark:bg-[#242424] p-4 max-w-[560px] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                {t("chat.live_now", { defaultValue: "Đang diễn ra" })}
              </span>
            </div>
            <div className="text-sm font-semibold text-foreground truncate">{meeting.title}</div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>{meeting.hostName}</span>
              <span>•</span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3 w-3" />
                {meeting.activeParticipantsCount}
              </span>
            </div>
          </div>

          {onJoin && (
            <Button
              type="button"
              size="sm"
              onClick={() => onJoin(meeting.id)}
              className="bg-[#5B5FC7] hover:bg-[#4F52B2] text-white shrink-0 h-8 px-4"
              data-testid={`chat-meeting-join-btn-${meeting.id}`}
            >
              {t("chat.join_meeting", { defaultValue: "Tham gia" })}
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (meeting.status === "SCHEDULED") {
    return (
      <div className="my-3 flex items-center gap-2 text-[12px] text-muted-foreground" data-testid={`chat-meeting-card-${meeting.id}`}>
        <Video className="h-3.5 w-3.5 shrink-0" />
        {startTimeLabel && <span>{startTimeLabel}</span>}
        <span>
          {t("chat.meeting_scheduled", { defaultValue: "Đã lên lịch" })}:{" "}
          <strong className="font-medium text-foreground">{meeting.title}</strong>
        </span>
      </div>
    );
  }

  // ENDED meeting: compact lines + Teams Recap & Video Thumbnail Card
  return (
    <div className="my-3.5 space-y-1.5" data-testid={`chat-meeting-card-${meeting.id}`}>
      {startTimeLabel && (
        <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
          <Video className="h-3.5 w-3.5 shrink-0" />
          <span>{startTimeLabel}</span>
          <span>{t("chat.meeting_started", { defaultValue: "Cuộc họp đã bắt đầu" })}</span>
        </div>
      )}

      <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <Video className="h-3.5 w-3.5 shrink-0" />
        {endTimeLabel && <span>{endTimeLabel}</span>}
        <span>
          {t("chat.meeting_ended", { defaultValue: "Cuộc họp đã kết thúc" })}
          {durationLabel ? (
            <>
              : <strong className="font-semibold text-foreground">{durationLabel}</strong>
            </>
          ) : null}
        </span>
      </div>

      <div className="rounded-lg border border-border/70 bg-[#F9F9F9] dark:bg-[#242424] p-4 max-w-[560px] space-y-3 mt-1">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-foreground truncate">{meeting.title}</div>
            <div className="text-[12px] text-muted-foreground mt-0.5">
              {formatRange(meeting, i18n.language || "vi-VN")}
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={() => onOpenRecap(meeting)}
            className="bg-[#5B5FC7] hover:bg-[#4F52B2] text-white shrink-0 h-8 px-3.5 text-xs"
            data-testid={`chat-meeting-recap-btn-${meeting.id}`}
          >
            {hasRecap
              ? t("chat.view_recap", { defaultValue: "Xem bản ghi" })
              : t("chat.watch_recording", { defaultValue: "Chi tiết" })}
          </Button>
        </div>

        {hasRecap && (
          <div className="pt-2 border-t border-border/50 space-y-2">
            <div className="text-[11px] font-medium text-muted-foreground">
              {t("chat.content_section", { defaultValue: "Nội dung" })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpenRecap(meeting)}
                className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-background hover:bg-accent px-2.5 py-1.5 text-xs text-foreground transition-colors"
              >
                <ScrollText className="h-3.5 w-3.5 text-[#5B5FC7] dark:text-[#7F85F5]" />
                <span>{t("chat.transcript", { defaultValue: "Bản chép lời" })}</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenRecap(meeting)}
                className="relative w-36 h-20 rounded-md bg-gradient-to-br from-[#2D2F55] to-[#1A1B2E] border border-border/60 flex items-center justify-center group overflow-hidden shrink-0"
                title={t("chat.watch_recording", { defaultValue: "Xem video ghi hình" })}
              >
                <div className="h-8 w-8 rounded-full bg-white/15 group-hover:bg-white/25 flex items-center justify-center transition-colors">
                  <Play className="h-4 w-4 text-white fill-white ml-0.5" />
                </div>
                {durationLabel && (
                  <span className="absolute bottom-1 right-1 bg-black/75 text-white text-[10px] font-medium px-1.5 py-0.5 rounded">
                    {durationLabel}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
