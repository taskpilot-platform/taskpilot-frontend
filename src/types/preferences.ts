export type CalendarDefaultView = "AGENDA" | "DAY" | "WORK_WEEK" | "WEEK" | "MONTH";
export type CalendarTimeScale = 30 | 60;

export interface UserPreferences {
  inAppEnabled: boolean;
  pushEnabled: boolean;
  notifyChatMentions: boolean;
  notifyChatReplies: boolean;
  notifyMeetingStarted: boolean;
  notifyTaskAssigned: boolean;
  notifyTaskComments: boolean;
  notifyDeadlines: boolean;
  muteAllNotifications: boolean;
  calendarDefaultView: CalendarDefaultView;
  calendarTimeScale: CalendarTimeScale;
  chatEnterToSend: boolean;
  soundEffectsEnabled: boolean;
  updatedAt?: string | null;
}

export type UpdateUserPreferencesRequest = Omit<UserPreferences, "updatedAt">;

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  inAppEnabled: true,
  pushEnabled: true,
  notifyChatMentions: true,
  notifyChatReplies: true,
  notifyMeetingStarted: true,
  notifyTaskAssigned: true,
  notifyTaskComments: true,
  notifyDeadlines: true,
  muteAllNotifications: false,
  calendarDefaultView: "AGENDA",
  calendarTimeScale: 60,
  chatEnterToSend: true,
  soundEffectsEnabled: true,
  updatedAt: null,
};
