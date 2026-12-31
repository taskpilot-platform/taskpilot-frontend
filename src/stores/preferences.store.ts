import { create } from "zustand";
import { profileService } from "@/services/profile.service";
import {
  DEFAULT_USER_PREFERENCES,
  type UpdateUserPreferencesRequest,
  type UserPreferences,
} from "@/types/preferences";

interface PreferencesState {
  preferences: UserPreferences;
  loaded: boolean;
  isLoading: boolean;
  isSaving: boolean;
  loadPreferences: () => Promise<UserPreferences>;
  savePreferences: (next: UpdateUserPreferencesRequest) => Promise<UserPreferences>;
  reset: () => void;
}

let activeLoadPromise: Promise<UserPreferences> | null = null;
let loadGeneration = 0;

function normalizePreferences(raw?: Partial<UserPreferences> | null): UserPreferences {
  if (!raw) return { ...DEFAULT_USER_PREFERENCES };
  const view = raw.calendarDefaultView;
  const validView =
    view === "AGENDA" || view === "DAY" || view === "WORK_WEEK" || view === "WEEK" || view === "MONTH"
      ? view
      : DEFAULT_USER_PREFERENCES.calendarDefaultView;
  const scale = raw.calendarTimeScale === 30 ? 30 : 60;
  return {
    inAppEnabled: raw.inAppEnabled ?? DEFAULT_USER_PREFERENCES.inAppEnabled,
    pushEnabled: raw.pushEnabled ?? DEFAULT_USER_PREFERENCES.pushEnabled,
    notifyChatMentions: raw.notifyChatMentions ?? DEFAULT_USER_PREFERENCES.notifyChatMentions,
    notifyChatReplies: raw.notifyChatReplies ?? DEFAULT_USER_PREFERENCES.notifyChatReplies,
    notifyMeetingStarted: raw.notifyMeetingStarted ?? DEFAULT_USER_PREFERENCES.notifyMeetingStarted,
    notifyTaskAssigned: raw.notifyTaskAssigned ?? DEFAULT_USER_PREFERENCES.notifyTaskAssigned,
    notifyTaskComments: raw.notifyTaskComments ?? DEFAULT_USER_PREFERENCES.notifyTaskComments,
    notifyDeadlines: raw.notifyDeadlines ?? DEFAULT_USER_PREFERENCES.notifyDeadlines,
    muteAllNotifications: raw.muteAllNotifications ?? DEFAULT_USER_PREFERENCES.muteAllNotifications,
    calendarDefaultView: validView,
    calendarTimeScale: scale,
    chatEnterToSend: raw.chatEnterToSend ?? DEFAULT_USER_PREFERENCES.chatEnterToSend,
    soundEffectsEnabled: raw.soundEffectsEnabled ?? DEFAULT_USER_PREFERENCES.soundEffectsEnabled,
    updatedAt: raw.updatedAt ?? null,
  };
}

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  preferences: { ...DEFAULT_USER_PREFERENCES },
  loaded: false,
  isLoading: false,
  isSaving: false,

  loadPreferences: async () => {
    if (get().loaded) return get().preferences;
    if (activeLoadPromise) return activeLoadPromise;
    if (typeof profileService?.getPreferences !== "function") {
      set({ loaded: true, isLoading: false });
      return get().preferences;
    }

    const gen = loadGeneration;
    set({ isLoading: true });
    activeLoadPromise = profileService
      .getPreferences()
      .then((res) => {
        if (gen !== loadGeneration) return get().preferences;
        const normalized = normalizePreferences(res?.data);
        set({ preferences: normalized, loaded: true, isLoading: false });
        return normalized;
      })
      .catch(() => {
        if (gen !== loadGeneration) return get().preferences;
        set({ preferences: { ...DEFAULT_USER_PREFERENCES }, loaded: true, isLoading: false });
        return get().preferences;
      })
      .finally(() => {
        if (gen === loadGeneration) {
          activeLoadPromise = null;
        }
      });

    return activeLoadPromise;
  },

  savePreferences: async (next: UpdateUserPreferencesRequest) => {
    const previous = get().preferences;
    const optimistic: UserPreferences = { ...next, updatedAt: previous.updatedAt ?? null };
    set({ preferences: optimistic, isSaving: true });
    try {
      const res = await profileService.updatePreferences(next);
      const saved = normalizePreferences(res?.data ?? next);
      set({ preferences: saved, loaded: true, isSaving: false });
      return saved;
    } catch (err) {
      set({ preferences: previous, isSaving: false });
      throw err;
    }
  },

  reset: () => {
    loadGeneration += 1;
    activeLoadPromise = null;
    set({
      preferences: { ...DEFAULT_USER_PREFERENCES },
      loaded: false,
      isLoading: false,
      isSaving: false,
    });
  },
}));
