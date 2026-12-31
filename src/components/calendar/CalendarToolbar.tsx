import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  PanelLeftOpen,
  Plus,
  Video,
  Check,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { CalendarDefaultView, CalendarTimeScale } from "@/types/preferences";

interface CalendarToolbarProps {
  viewMode: CalendarDefaultView;
  timeScale: CalendarTimeScale;
  periodLabel: string;
  isTodaySelected: boolean;
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  onToday: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSelectView: (view: CalendarDefaultView) => void;
  onSelectTimeScale: (scale: CalendarTimeScale) => void;
  onOpenSchedule: () => void;
  onMeetNow: (title: string) => Promise<void>;
  isMeetingNow?: boolean;
}

export function CalendarToolbar({
  viewMode,
  timeScale,
  periodLabel,
  isTodaySelected,
  isSidebarOpen,
  onToggleSidebar,
  onToday,
  onPrev,
  onNext,
  onSelectView,
  onSelectTimeScale,
  onOpenSchedule,
  onMeetNow,
  isMeetingNow = false,
}: CalendarToolbarProps) {
  const { t } = useTranslation();
  const [meetOpen, setMeetOpen] = useState(false);
  const [meetTitle, setMeetTitle] = useState("");

  const viewLabels: Record<CalendarDefaultView, string> = {
    AGENDA: t("calendar.view_agenda_short", { defaultValue: "Lịch trình" }),
    DAY: t("calendar.view_day", { defaultValue: "Ngày" }),
    WORK_WEEK: t("calendar.view_work_week", { defaultValue: "Tuần làm việc" }),
    WEEK: t("calendar.view_week", { defaultValue: "Tuần" }),
    MONTH: t("calendar.view_month", { defaultValue: "Tháng" }),
  };

  const handleStartMeetNow = async () => {
    if (isMeetingNow) return;
    const title =
      meetTitle.trim() || t("calendar.meet_now_default_title", { defaultValue: "Cuộc họp nhanh" });
    await onMeetNow(title);
    setMeetTitle("");
    setMeetOpen(false);
  };

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border/70 bg-card dark:bg-[#1F1F1F]"
      data-testid="calendar-toolbar"
    >
      {/* Left: Sidebar toggle, Today, < >, Date Range */}
      <div className="flex items-center gap-1.5 min-w-0">
        {!isSidebarOpen && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
            onClick={onToggleSidebar}
            title={t("calendar.show_sidebar", { defaultValue: "Hiện lịch nhỏ" })}
            data-testid="calendar-sidebar-open-btn"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onToday}
          className={`h-8 text-xs px-2.5 shrink-0 ${
            isTodaySelected ? "border-[#5B5FC7] text-[#5B5FC7] dark:text-[#9CA2FF]" : ""
          }`}
          data-testid="calendar-today-btn"
        >
          {t("calendar.today", { defaultValue: "Hôm nay" })}
        </Button>

        <div className="flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={onPrev}
            aria-label="Previous period"
            data-testid="calendar-prev-btn"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={onNext}
            aria-label="Next period"
            data-testid="calendar-next-btn"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <span className="text-sm font-semibold text-foreground truncate px-1 capitalize">
          {periodLabel}
        </span>
      </div>

      {/* Right: Agenda/Month buttons (kept for direct testids), MS Teams view dropdown, Meet now, + New */}
      <div className="flex items-center flex-wrap gap-1.5">
        <div className="flex p-0.5 bg-muted/80 rounded-md border border-border/60 text-xs">
          <button
            type="button"
            onClick={() => onSelectView("AGENDA")}
            className={`px-2.5 py-1 rounded transition-all ${
              viewMode === "AGENDA"
                ? "bg-card text-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
            data-testid="calendar-agenda-view-btn"
          >
            {t("calendar.view_agenda", { defaultValue: "Hôm nay / Lịch trình" })}
          </button>
          <button
            type="button"
            onClick={() => onSelectView("MONTH")}
            className={`px-2.5 py-1 rounded transition-all ${
              viewMode === "MONTH"
                ? "bg-card text-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:text-foreground"
            }`}
            data-testid="calendar-month-view-btn"
          >
            {t("calendar.view_month", { defaultValue: "Tháng" })}
          </button>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-xs font-medium"
              data-testid="calendar-view-dropdown-btn"
            >
              <span>{viewLabels[viewMode]}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {(["DAY", "WORK_WEEK", "WEEK", "MONTH", "AGENDA"] as CalendarDefaultView[]).map((v) => (
              <DropdownMenuItem
                key={v}
                onClick={() => onSelectView(v)}
                className="flex items-center justify-between text-xs cursor-pointer"
                data-testid={`calendar-dropdown-view-${v}`}
              >
                <span>{viewLabels[v]}</span>
                {viewMode === v && <Check className="h-3.5 w-3.5 text-[#5B5FC7]" />}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("calendar.time_scale_heading", { defaultValue: "Thang giờ" })}
            </div>
            {([60, 30] as CalendarTimeScale[]).map((s) => (
              <DropdownMenuItem
                key={s}
                onClick={() => onSelectTimeScale(s)}
                className="flex items-center justify-between text-xs cursor-pointer"
                data-testid={`calendar-timescale-${s}`}
              >
                <span>{t(`calendar.scale_${s}`, { defaultValue: `${s} phút` })}</span>
                {timeScale === s && <Check className="h-3.5 w-3.5 text-[#5B5FC7]" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Meet now popover (avoids accidental click notifying entire project) */}
        <Popover open={meetOpen} onOpenChange={setMeetOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs font-medium"
              data-testid="calendar-meet-now-trigger"
            >
              <Video className="h-3.5 w-3.5 text-[#5B5FC7]" />
              <span className="hidden sm:inline">
                {t("calendar.meet_now_short", { defaultValue: "Họp ngay" })}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64 space-y-2.5 p-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-foreground">
                {t("calendar.meet_now_popover_title", { defaultValue: "Bắt đầu cuộc họp tức thì" })}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {t("calendar.meet_now_popover_desc", {
                  defaultValue: "Các thành viên trong dự án sẽ nhận thông báo khi cuộc họp mở.",
                })}
              </p>
            </div>
            <Input
              value={meetTitle}
              onChange={(e) => setMeetTitle(e.target.value)}
              placeholder={t("calendar.meet_now_title_placeholder", { defaultValue: "Tên cuộc họp..." })}
              className="h-8 text-xs"
              data-testid="calendar-meet-now-title-input"
            />
            <Button
              type="button"
              size="sm"
              disabled={isMeetingNow}
              onClick={() => void handleStartMeetNow()}
              className="w-full h-8 text-xs bg-[#5B5FC7] hover:bg-[#4F52B2] text-white gap-1.5"
              data-testid="calendar-meet-now-confirm-btn"
            >
              {isMeetingNow ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Video className="h-3.5 w-3.5" />
              )}
              {t("calendar.meet_now_start", { defaultValue: "Bắt đầu ngay" })}
            </Button>
          </PopoverContent>
        </Popover>

        <Button
          type="button"
          size="sm"
          onClick={onOpenSchedule}
          className="h-8 gap-1 bg-[#5B5FC7] hover:bg-[#4F52B2] text-white font-medium text-xs shadow-xs"
          data-testid="schedule-meeting-btn"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t("calendar.new_meeting_btn", { defaultValue: "Mới" })}</span>
        </Button>
      </div>
    </div>
  );
}
