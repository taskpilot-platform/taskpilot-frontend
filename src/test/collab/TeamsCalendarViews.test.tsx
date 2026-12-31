import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProjectCalendarTab } from "@/components/calendar/ProjectCalendarTab";
import { meetingService } from "@/services/meeting.service";
import { usePreferencesStore } from "@/stores/preferences.store";
import { DEFAULT_USER_PREFERENCES } from "@/types/preferences";

function mockMatchMedia(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("MS Teams Calendar UI (Desktop & Mobile)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    usePreferencesStore.getState().reset();
    mockMatchMedia(false);
    vi.spyOn(meetingService, "getMeetings").mockResolvedValue([
      {
        id: 301,
        projectId: 100,
        title: "Teams Weekly Sync",
        status: "SCHEDULED",
        recordingEnabled: false,
        hostId: 1,
        hostName: "Thiện",
        roomName: "room-301",
        scheduledStartTime: new Date().toISOString(),
        startedAt: "",
        endedAt: null,
        durationSeconds: 3600,
        activeParticipantsCount: 0,
        totalParticipantsCount: 2,
        isHost: true,
      },
    ]);
  });

  afterEach(() => {
    usePreferencesStore.getState().reset();
  });

  it("reads saved default view WEEK from preferences store without fetching directly", async () => {
    usePreferencesStore.setState({
      preferences: { ...DEFAULT_USER_PREFERENCES, calendarDefaultView: "WEEK" },
      loaded: true,
    });

    render(<ProjectCalendarTab projectId={100} currentUserId={1} />);

    await waitFor(() => {
      expect(screen.getByTestId("calendar-sidebar")).toBeInTheDocument();
      expect(screen.getByTestId("calendar-time-grid-view")).toBeInTheDocument();
      expect(screen.getByTestId("calendar-meeting-card-301")).toBeInTheDocument();
    });

    // Collapsing sidebar works cleanly
    fireEvent.click(screen.getByTestId("calendar-sidebar-collapse-btn"));
    expect(screen.queryByTestId("calendar-sidebar")).not.toBeInTheDocument();
    expect(screen.getByTestId("calendar-sidebar-open-btn")).toBeInTheDocument();
  });

  it("renders single mobile MS Teams layout with Agenda and Day views", async () => {
    mockMatchMedia(true);
    usePreferencesStore.setState({
      preferences: { ...DEFAULT_USER_PREFERENCES, calendarDefaultView: "WEEK" },
      loaded: true,
    });

    render(<ProjectCalendarTab projectId={100} currentUserId={1} />);

    await waitFor(() => {
      expect(screen.getByTestId("mobile-calendar-header")).toBeInTheDocument();
      // On mobile, WEEK preference renders as DAY without modifying the store!
      expect(screen.getByTestId("calendar-day-view")).toBeInTheDocument();
      expect(usePreferencesStore.getState().preferences.calendarDefaultView).toBe("WEEK");
    });

    fireEvent.click(screen.getByTestId("calendar-agenda-view-btn"));
    expect(await screen.findByTestId("calendar-agenda-view")).toBeInTheDocument();
    expect(screen.queryByTestId("calendar-sidebar")).not.toBeInTheDocument();
  });
});
