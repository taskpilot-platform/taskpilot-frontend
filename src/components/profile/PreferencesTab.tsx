import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  Bell,
  BellOff,
  CalendarDays,
  Info,
  Loader2,
  MessageSquare,
  Volume2,
} from "lucide-react";
import { toast } from "react-toastify";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getApiErrorMessage } from "@/lib/http";
import { usePreferencesStore } from "@/stores/preferences.store";
import type {
  CalendarDefaultView,
  CalendarTimeScale,
  UpdateUserPreferencesRequest,
} from "@/types/preferences";

interface ToggleRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  testId?: string;
}

function ToggleRow({ id, label, description, checked, disabled, onChange, testId }: ToggleRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border/50 last:border-b-0">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="text-sm font-medium cursor-pointer">
          {label}
        </Label>
        <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        data-testid={testId ?? id}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${
          checked ? "bg-[#5B5FC7]" : "bg-muted-foreground/30"
        }`}
      >
        <span
          className={`pointer-events-none block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
            checked ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

export function PreferencesTab() {
  const { t } = useTranslation();
  const preferences = usePreferencesStore((s) => s.preferences);
  const loaded = usePreferencesStore((s) => s.loaded);
  const isSaving = usePreferencesStore((s) => s.isSaving);
  const loadPreferences = usePreferencesStore((s) => s.loadPreferences);
  const savePreferences = usePreferencesStore((s) => s.savePreferences);

  useEffect(() => {
    if (!loaded) {
      void loadPreferences();
    }
  }, [loaded, loadPreferences]);

  const updateField = async <K extends keyof UpdateUserPreferencesRequest>(
    key: K,
    value: UpdateUserPreferencesRequest[K],
  ) => {
    const payload: UpdateUserPreferencesRequest = {
      inAppEnabled: preferences.inAppEnabled,
      pushEnabled: preferences.pushEnabled,
      notifyChatMentions: preferences.notifyChatMentions,
      notifyChatReplies: preferences.notifyChatReplies,
      notifyMeetingStarted: preferences.notifyMeetingStarted,
      notifyTaskAssigned: preferences.notifyTaskAssigned,
      notifyTaskComments: preferences.notifyTaskComments,
      notifyDeadlines: preferences.notifyDeadlines,
      muteAllNotifications: preferences.muteAllNotifications,
      calendarDefaultView: preferences.calendarDefaultView,
      calendarTimeScale: preferences.calendarTimeScale,
      chatEnterToSend: preferences.chatEnterToSend,
      soundEffectsEnabled: preferences.soundEffectsEnabled,
      [key]: value,
    };
    try {
      await savePreferences(payload);
      toast.success(
        t("preferences.saved_toast", { defaultValue: "Đã lưu cài đặt cá nhân." }),
        { toastId: "prefs-saved" },
      );
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };

  const dndActive = preferences.muteAllNotifications;

  return (
    <div className="space-y-4 max-w-4xl" data-testid="preferences-tab">
      {/* 2-Tier Notification Banner */}
      <div className="rounded-xl border border-[#5B5FC7]/30 bg-[#5B5FC7]/5 p-4 flex items-start gap-3">
        <Info className="h-5 w-5 text-[#5B5FC7] dark:text-[#8A90FF] shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed space-y-1">
          <p className="font-semibold text-foreground">
            {t("preferences.two_tier_title", {
              defaultValue: "Mô hình thông báo 2 tầng (giảm nhiễu)",
            })}
          </p>
          <p className="text-muted-foreground">
            {t("preferences.two_tier_desc", {
              defaultValue:
                "Tin nhắn trò chuyện thông thường chỉ hiển thị badge số chưa đọc trong mục Chat. Chỉ các sự kiện quan trọng (@mention, trả lời tin nhắn, cuộc họp bắt đầu) mới gửi vào chuông thông báo và thông báo đẩy. Các mục bị tắt sẽ không được lưu lại để xem sau.",
            })}
          </p>
        </div>
        {isSaving && <Loader2 className="h-4 w-4 animate-spin text-[#5B5FC7] shrink-0 ml-auto" />}
      </div>

      {/* Card 1: Notifications */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            {dndActive ? (
              <BellOff className="h-4 w-4 text-amber-500" />
            ) : (
              <Bell className="h-4 w-4 text-[#5B5FC7]" />
            )}
            {t("preferences.notifications_title", { defaultValue: "Thông báo" })}
          </CardTitle>
          <CardDescription>
            {t("preferences.notifications_desc", {
              defaultValue: "Kiểm soát kênh nhận và loại thông báo bạn muốn nhận.",
            })}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-border/70 bg-muted/20 px-3.5 py-1">
            <ToggleRow
              id="pref-mute-all"
              testId="pref-mute-all"
              label={t("preferences.mute_all_label", { defaultValue: "Không làm phiền (Tắt tất cả)" })}
              description={t("preferences.mute_all_desc", {
                defaultValue: "Tạm ngừng toàn bộ thông báo chuông và đẩy. Các sự kiện phát sinh trong lúc tắt sẽ không được lưu lại.",
              })}
              checked={preferences.muteAllNotifications}
              onChange={(v) => void updateField("muteAllNotifications", v)}
            />
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
              {t("preferences.channels_heading", { defaultValue: "Kênh nhận" })}
            </h4>
            <ToggleRow
              id="pref-in-app"
              testId="pref-in-app"
              label={t("preferences.in_app_label", { defaultValue: "Thông báo trong ứng dụng (Chuông & SSE)" })}
              description={t("preferences.in_app_desc", {
                defaultValue: "Lưu vào danh sách thông báo và hiển thị popup trực tiếp.",
              })}
              checked={preferences.inAppEnabled}
              disabled={dndActive}
              onChange={(v) => void updateField("inAppEnabled", v)}
            />
            <ToggleRow
              id="pref-push"
              testId="pref-push"
              label={t("preferences.push_label", { defaultValue: "Thông báo đẩy (OneSignal Push)" })}
              description={t("preferences.push_desc", {
                defaultValue: "Gửi thông báo ra trình duyệt/thiết bị kể cả khi đóng tab (không bao gồm nội dung tin nhắn riêng tư).",
              })}
              checked={preferences.pushEnabled}
              disabled={dndActive}
              onChange={(v) => void updateField("pushEnabled", v)}
            />
          </div>

          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
              {t("preferences.categories_heading", { defaultValue: "Danh mục sự kiện" })}
            </h4>
            <ToggleRow
              id="pref-chat-mentions"
              testId="pref-chat-mentions"
              label={t("preferences.chat_mentions_label", { defaultValue: "Nhắc tên (@mention) trong Chat" })}
              description={t("preferences.chat_mentions_desc", {
                defaultValue: "Thông báo khi có người @mention bạn trong kênh dự án hoặc nhóm chat.",
              })}
              checked={preferences.notifyChatMentions}
              disabled={dndActive}
              onChange={(v) => void updateField("notifyChatMentions", v)}
            />
            <ToggleRow
              id="pref-chat-replies"
              testId="pref-chat-replies"
              label={t("preferences.chat_replies_label", { defaultValue: "Trả lời tin nhắn (Reply)" })}
              description={t("preferences.chat_replies_desc", {
                defaultValue: "Thông báo khi ai đó trả lời trực tiếp tin nhắn của bạn trong nhóm chat.",
              })}
              checked={preferences.notifyChatReplies}
              disabled={dndActive}
              onChange={(v) => void updateField("notifyChatReplies", v)}
            />
            <ToggleRow
              id="pref-meeting-started"
              testId="pref-meeting-started"
              label={t("preferences.meeting_started_label", { defaultValue: "Cuộc họp bắt đầu" })}
              description={t("preferences.meeting_started_desc", {
                defaultValue: "Thông báo khi một cuộc họp trực tuyến mới được mở trong dự án.",
              })}
              checked={preferences.notifyMeetingStarted}
              disabled={dndActive}
              onChange={(v) => void updateField("notifyMeetingStarted", v)}
            />
            <ToggleRow
              id="pref-task-assigned"
              testId="pref-task-assigned"
              label={t("preferences.task_assigned_label", { defaultValue: "Được giao công việc (Task)" })}
              description={t("preferences.task_assigned_desc", {
                defaultValue: "Thông báo khi bạn được phân công xử lý một công việc mới.",
              })}
              checked={preferences.notifyTaskAssigned}
              disabled={dndActive}
              onChange={(v) => void updateField("notifyTaskAssigned", v)}
            />
            <ToggleRow
              id="pref-task-comments"
              testId="pref-task-comments"
              label={t("preferences.task_comments_label", { defaultValue: "Bình luận & nhắc tên trong Task" })}
              description={t("preferences.task_comments_desc", {
                defaultValue: "Thông báo cho bình luận, trả lời và @mention trên công việc.",
              })}
              checked={preferences.notifyTaskComments}
              disabled={dndActive}
              onChange={(v) => void updateField("notifyTaskComments", v)}
            />
            <ToggleRow
              id="pref-deadlines"
              testId="pref-deadlines"
              label={t("preferences.deadlines_label", { defaultValue: "Nhắc hạn chót (Deadline)" })}
              description={t("preferences.deadlines_desc", {
                defaultValue: "Bật/tắt các thông báo nhắc hạn chót sắp đến (nếu được kích hoạt).",
              })}
              checked={preferences.notifyDeadlines}
              disabled={dndActive}
              onChange={(v) => void updateField("notifyDeadlines", v)}
            />
          </div>
        </CardContent>
      </Card>

      {/* Card 2: Calendar */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarDays className="h-4 w-4 text-[#5B5FC7]" />
            {t("preferences.calendar_title", { defaultValue: "Lịch làm việc" })}
          </CardTitle>
          <CardDescription>
            {t("preferences.calendar_desc", {
              defaultValue: "Tùy chỉnh chế độ xem mặc định theo phong cách Microsoft Teams Calendar.",
            })}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pref-calendar-view" className="text-sm font-medium">
              {t("preferences.calendar_default_view_label", { defaultValue: "Chế độ xem mặc định" })}
            </Label>
            <Select
              value={preferences.calendarDefaultView}
              onValueChange={(v) => void updateField("calendarDefaultView", v as CalendarDefaultView)}
            >
              <SelectTrigger id="pref-calendar-view" data-testid="pref-calendar-default-view">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="AGENDA">{t("calendar.view_agenda", { defaultValue: "Lịch trình (Agenda)" })}</SelectItem>
                <SelectItem value="DAY">{t("calendar.view_day", { defaultValue: "Ngày (Day)" })}</SelectItem>
                <SelectItem value="WORK_WEEK">{t("calendar.view_work_week", { defaultValue: "Tuần làm việc (Work week)" })}</SelectItem>
                <SelectItem value="WEEK">{t("calendar.view_week", { defaultValue: "Tuần (Week)" })}</SelectItem>
                <SelectItem value="MONTH">{t("calendar.view_month", { defaultValue: "Tháng (Month)" })}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pref-calendar-scale" className="text-sm font-medium">
              {t("preferences.calendar_time_scale_label", { defaultValue: "Thang thời gian" })}
            </Label>
            <Select
              value={String(preferences.calendarTimeScale)}
              onValueChange={(v) => void updateField("calendarTimeScale", Number(v) === 30 ? 30 : 60 as CalendarTimeScale)}
            >
              <SelectTrigger id="pref-calendar-scale" data-testid="pref-calendar-time-scale">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="60">{t("calendar.scale_60", { defaultValue: "60 phút" })}</SelectItem>
                <SelectItem value="30">{t("calendar.scale_30", { defaultValue: "30 phút" })}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Card 3: Chat & Audio */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="h-4 w-4 text-[#5B5FC7]" />
            {t("preferences.chat_audio_title", { defaultValue: "Trò chuyện & Âm thanh" })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ToggleRow
            id="pref-enter-to-send"
            testId="pref-enter-to-send"
            label={t("preferences.enter_to_send_label", { defaultValue: "Nhấn Enter để gửi tin nhắn" })}
            description={t("preferences.enter_to_send_desc", {
              defaultValue: "Khi tắt, nhấn Enter sẽ mở rộng khung soạn thảo; dùng Ctrl+Enter để gửi.",
            })}
            checked={preferences.chatEnterToSend}
            onChange={(v) => void updateField("chatEnterToSend", v)}
          />
          <ToggleRow
            id="pref-sound-effects"
            testId="pref-sound-effects"
            label={t("preferences.sound_label", { defaultValue: "Âm thanh thông báo" })}
            description={t("preferences.sound_desc", {
              defaultValue: "Phát âm báo ngắn khi nhận được thông báo mới qua chuông.",
            })}
            checked={preferences.soundEffectsEnabled}
            onChange={(v) => void updateField("soundEffectsEnabled", v)}
          />
          <div className="pt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Volume2 className="h-3.5 w-3.5" />
            <span>
              {t("preferences.sound_note", {
                defaultValue: "Trình duyệt có thể chặn âm thanh cho tới khi bạn tương tác với trang.",
              })}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
