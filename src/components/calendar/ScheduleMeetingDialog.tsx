import type { AxiosError } from "axios";
import React, { useEffect, useState } from "react";
import {
  Calendar as CalendarIcon,
  Clock,
  Video,
  Radio,
  Users,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { toast } from "react-toastify";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { localDayKey } from "@/lib/calendarDay";
import { meetingService } from "@/services/meeting.service";
import type { CreateMeetingRequest, ProjectMeetingDto } from "@/types/meeting";
import type { ProjectMember } from "@/types/project";

interface ScheduleMeetingDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: number;
  projectMembers?: ProjectMember[];
  onMeetingCreated: (meeting: ProjectMeetingDto, autoJoin?: boolean) => void;
  defaultDate?: string; // YYYY-MM-DD
}

export function ScheduleMeetingDialog({
  isOpen,
  onOpenChange,
  projectId,
  projectMembers = [],
  onMeetingCreated,
  defaultDate,
}: ScheduleMeetingDialogProps) {
  const { t } = useTranslation();
  const [meetingMode, setMeetingMode] = useState<"SCHEDULED" | "INSTANT">("SCHEDULED");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [recordingEnabled, setRecordingEnabled] = useState(false);

  // Scheduling fields
  const todayStr = defaultDate || localDayKey(new Date());
  const [date, setDate] = useState(todayStr);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDate(defaultDate || localDayKey(new Date()));
    }
  }, [isOpen, defaultDate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error(t("calendar.title_required", { defaultValue: "Vui lòng nhập tiêu đề cuộc họp" }));
      return;
    }

    setIsSubmitting(true);
    try {
      let scheduledStart: string | undefined;
      let scheduledEnd: string | undefined;

      if (meetingMode === "SCHEDULED") {
        if (!date || !startTime) {
          toast.error(t("calendar.datetime_required", { defaultValue: "Vui lòng chọn ngày và giờ bắt đầu" }));
          setIsSubmitting(false);
          return;
        }
        const parsedStart = new Date(`${date}T${startTime}:00`);
        if (Number.isNaN(parsedStart.getTime())) {
          toast.error(t("calendar.datetime_required", { defaultValue: "Vui lòng chọn ngày và giờ bắt đầu" }));
          setIsSubmitting(false);
          return;
        }
        const parsedEnd = endTime ? new Date(`${date}T${endTime}:00`) : null;
        if (parsedEnd && Number.isNaN(parsedEnd.getTime())) {
          toast.error(t("calendar.datetime_required", { defaultValue: "Vui lòng chọn ngày và giờ bắt đầu" }));
          setIsSubmitting(false);
          return;
        }
        scheduledStart = parsedStart.toISOString();
        scheduledEnd = parsedEnd ? parsedEnd.toISOString() : undefined;
      }

      const payload: CreateMeetingRequest = {
        title: title.trim(),
        description: description.trim() || undefined,
        recordingEnabled,
        scheduledStartTime: scheduledStart,
        scheduledEndTime: scheduledEnd,
      };

      const created = await meetingService.createMeeting(projectId, payload);
      toast.success(
        meetingMode === "INSTANT"
          ? t("calendar.instant_created", { defaultValue: "Đã tạo cuộc họp tức thì! Đang kết nối..." })
          : t("calendar.create_success", { defaultValue: "Đã lên lịch cuộc họp thành công vào Lịch!" })
      );

      onOpenChange(false);
      setTitle("");
      setDescription("");
      onMeetingCreated(created, meetingMode === "INSTANT");
    } catch (errUnknown) {
      const err = errUnknown as AxiosError<{ message?: string }>;
      console.error("Create meeting error:", err);
      toast.error(err?.response?.data?.message || t("calendar.create_error", { defaultValue: "Không thể tạo cuộc họp" }));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px] bg-card border-border" data-testid="schedule-meeting-dialog">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <CalendarIcon className="w-4 h-4" />
            </div>
            <DialogTitle className="text-lg">
              {meetingMode === "SCHEDULED" ? t("calendar.schedule_dialog_title", { defaultValue: "Lên lịch cuộc họp" }) : t("calendar.type_instant", { defaultValue: "Họp ngay (Meet Now)" })}
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs">
            {t("calendar.schedule_dialog_desc", { defaultValue: "Lên lịch họp với các thành viên trong dự án, thiết lập thời gian và đồng bộ tự động vào Calendar." })}
          </DialogDescription>
        </DialogHeader>

        {/* Mode Switcher Tabs */}
        <div className="grid grid-cols-2 p-1 bg-muted rounded-lg text-xs font-medium gap-1 mb-2">
          <button
            type="button"
            onClick={() => setMeetingMode("SCHEDULED")}
            className={`py-1.5 rounded-md flex items-center justify-center gap-1.5 transition-all ${
              meetingMode === "SCHEDULED"
                ? "bg-card text-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
            data-testid="mode-scheduled-tab"
          >
            <Clock className="w-3.5 h-3.5" />
            {t("calendar.type_scheduled", { defaultValue: "Lên lịch cuộc họp" })}
          </button>
          <button
            type="button"
            onClick={() => setMeetingMode("INSTANT")}
            className={`py-1.5 rounded-md flex items-center justify-center gap-1.5 transition-all ${
              meetingMode === "INSTANT"
                ? "bg-card text-foreground shadow-xs font-semibold text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground hover:text-foreground"
            }`}
            data-testid="mode-instant-tab"
          >
            <Radio className="w-3.5 h-3.5 animate-pulse text-emerald-500" />
            {t("calendar.type_instant", { defaultValue: "Họp tức thì (Meet Now)" })}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Title */}
          <div className="space-y-1.5">
            <Label htmlFor="sched-meeting-title" className="text-xs font-semibold">
              {t("calendar.meeting_title", { defaultValue: "Tiêu đề cuộc họp" })} <span className="text-destructive">*</span>
            </Label>
            <Input
              id="sched-meeting-title"
              placeholder={t("calendar.meeting_title_placeholder", { defaultValue: "VD: Sprint Planning, Daily Standup, Review Architecture..." })}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="text-xs sm:text-sm h-9"
              data-testid="schedule-meeting-title-input"
              required
            />
          </div>

          {/* Date & Time (for scheduled mode) */}
          {meetingMode === "SCHEDULED" && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-muted/40 rounded-xl border border-border/60">
              <div className="space-y-1">
                <Label htmlFor="sched-date" className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                  <CalendarIcon className="w-3 h-3 text-primary" /> {t("calendar.meeting_date", { defaultValue: "Ngày họp" })}
                </Label>
                <Input
                  id="sched-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="text-xs h-8 bg-background"
                  data-testid="schedule-meeting-date-input"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="sched-start" className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                  <Clock className="w-3 h-3 text-emerald-500" /> {t("calendar.start_time", { defaultValue: "Bắt đầu" })}
                </Label>
                <Input
                  id="sched-start"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="text-xs h-8 bg-background"
                  data-testid="schedule-meeting-start-time"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="sched-end" className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                  <Clock className="w-3 h-3 text-muted-foreground" /> {t("calendar.end_time", { defaultValue: "Kết thúc" })}
                </Label>
                <Input
                  id="sched-end"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="text-xs h-8 bg-background"
                  data-testid="schedule-meeting-end-time"
                />
              </div>
            </div>
          )}

          {/* Description */}
          <div className="space-y-1.5">
            <Label htmlFor="sched-meeting-desc" className="text-xs font-semibold">
              {t("calendar.meeting_desc", { defaultValue: "Mục tiêu / Agenda (Tùy chọn)" })}
            </Label>
            <Textarea
              id="sched-meeting-desc"
              placeholder={t("calendar.meeting_desc_placeholder", { defaultValue: "Nội dung thảo luận, tài liệu chuẩn bị, đường link tham khảo..." })}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="text-xs resize-none h-18"
              data-testid="schedule-meeting-desc-input"
            />
          </div>

          {/* Scheduling Assistant preview (Outlook style) */}
          {projectMembers.length > 0 && (
            <div className="p-2.5 rounded-lg border border-border/60 bg-card text-xs space-y-1.5">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="flex items-center gap-1.5 font-medium">
                  <Users className="w-3.5 h-3.5 text-primary" />
                  {t("calendar.scheduling_assistant", { defaultValue: "Trợ lý điều phối (Scheduling Assistant):" })}
                </span>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  {t("calendar.members_ready", { count: projectMembers.length, defaultValue: `${projectMembers.length} thành viên sẵn sàng` })}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {projectMembers.slice(0, 6).map((m) => (
                  <Badge key={m.userId} variant="outline" className="text-[10px] py-0 px-1.5 bg-muted/40 font-normal">
                    {m.fullName || m.email || `User #${m.userId}`}
                  </Badge>
                ))}
                {projectMembers.length > 6 && (
                  <span className="text-[10px] text-muted-foreground self-center">
                    +{projectMembers.length - 6} {t("calendar.others", { defaultValue: "người khác" })}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Recording checkbox */}
          <div className="flex items-center space-x-2 pt-1">
            <Checkbox
              id="sched-rec"
              checked={recordingEnabled}
              onCheckedChange={(checked) => setRecordingEnabled(checked as boolean)}
              data-testid="schedule-meeting-rec-checkbox"
            />
            <Label htmlFor="sched-rec" className="text-xs cursor-pointer font-normal">
              {t("calendar.enable_recording", { defaultValue: "Dự kiến ghi hình trong cuộc họp" })}
            </Label>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              {t("calendar.cancel", { defaultValue: "Hủy" })}
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className={meetingMode === "INSTANT" ? "bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5" : "gap-1.5"}
              data-testid="submit-schedule-meeting-btn"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {meetingMode === "INSTANT" ? (
                <>
                  <Video className="w-3.5 h-3.5" />
                  {t("meetings.create_and_join", { defaultValue: "Bắt đầu & Tham gia ngay" })}
                </>
              ) : (
                <>
                  <CalendarIcon className="w-3.5 h-3.5" />
                  {t("calendar.create_scheduled_btn", { defaultValue: "Lên lịch cuộc họp" })}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
