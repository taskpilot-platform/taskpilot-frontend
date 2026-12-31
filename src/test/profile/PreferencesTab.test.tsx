import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PreferencesTab } from "@/components/profile/PreferencesTab";
import { profileService } from "@/services/profile.service";
import { usePreferencesStore } from "@/stores/preferences.store";
import { DEFAULT_USER_PREFERENCES } from "@/types/preferences";

describe("PreferencesTab & preferences store", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    usePreferencesStore.getState().reset();
  });

  it("falls back to defaults when GET /preferences returns 404 and resets on logout", async () => {
    vi.spyOn(profileService, "getPreferences").mockRejectedValue({ response: { status: 404 } });

    const loaded = await usePreferencesStore.getState().loadPreferences();
    expect(loaded).toEqual(DEFAULT_USER_PREFERENCES);
    expect(usePreferencesStore.getState().loaded).toBe(true);

    usePreferencesStore.setState({
      preferences: { ...DEFAULT_USER_PREFERENCES, calendarDefaultView: "WEEK" },
      loaded: true,
    });
    usePreferencesStore.getState().reset();
    expect(usePreferencesStore.getState().loaded).toBe(false);
    expect(usePreferencesStore.getState().preferences.calendarDefaultView).toBe("AGENDA");
  });

  it("renders 2-tier explanation, persists toggles, and rolls back when PUT fails", async () => {
    vi.spyOn(profileService, "getPreferences").mockResolvedValue({
      status: 200,
      message: "OK",
      data: { ...DEFAULT_USER_PREFERENCES },
    });
    const updateSpy = vi
      .spyOn(profileService, "updatePreferences")
      .mockResolvedValueOnce({
        status: 200,
        message: "OK",
        data: { ...DEFAULT_USER_PREFERENCES, notifyChatMentions: false },
      })
      .mockRejectedValueOnce(new Error("Network failure"));

    render(<PreferencesTab />);

    expect(await screen.findByTestId("preferences-tab")).toBeInTheDocument();
    expect(screen.getByText(/Mô hình thông báo 2 tầng|2-tier/i)).toBeInTheDocument();

    const mentionSwitch = screen.getByTestId("pref-chat-mentions");
    expect(mentionSwitch).toHaveAttribute("aria-checked", "true");

    fireEvent.click(mentionSwitch);
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(1);
      expect(mentionSwitch).toHaveAttribute("aria-checked", "false");
    });

    // Second toggle fails -> rolls back to true -> wait: previous was false, so clicking tries true and rolls back to false
    fireEvent.click(mentionSwitch);
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(2);
      expect(mentionSwitch).toHaveAttribute("aria-checked", "false");
    });
  });

  it("disables category and channel switches when Do Not Disturb is active", async () => {
    vi.spyOn(profileService, "getPreferences").mockResolvedValue({
      status: 200,
      message: "OK",
      data: { ...DEFAULT_USER_PREFERENCES, muteAllNotifications: true },
    });

    render(<PreferencesTab />);

    await waitFor(() => {
      expect(screen.getByTestId("pref-mute-all")).toHaveAttribute("aria-checked", "true");
    });
    expect(screen.getByTestId("pref-chat-mentions")).toBeDisabled();
    expect(screen.getByTestId("pref-in-app")).toBeDisabled();
    expect(screen.getByTestId("pref-push")).toBeDisabled();
  });
});
