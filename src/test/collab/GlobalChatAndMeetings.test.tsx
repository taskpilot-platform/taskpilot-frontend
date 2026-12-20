import { Client } from "@stomp/stompjs";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import GlobalChatPage from "@/pages/GlobalChatPage";
import GlobalMeetingsPage from "@/pages/GlobalMeetingsPage";
import { LiveMeetingRoom } from "@/components/meetings/LiveMeetingRoom";
import { projectService } from "@/services/project.service";
import { profileService } from "@/services/profile.service";
import { meetingService } from "@/services/meeting.service";
import { projectChatService } from "@/services/project-chat.service";

vi.mock("livekit-client", () => import("../../../e2e/helpers/livekit-sdk-stub"));

const MOCK_PROJECTS = [
  {
    id: 100,
    name: "TaskPilot Collaboration Workspace",
    description: "Core workspace",
    status: "ACTIVE" as const,
    myRole: "MANAGER" as const,
    startDate: "2026-09-01T00:00:00Z",
    endDate: "2026-12-31T00:00:00Z",
    timezoneId: "UTC",
    joinedAt: "2026-09-01T00:00:00Z",
  },
  {
    id: 200,
    name: "Mobile App Initiative",
    description: "Mobile experience",
    status: "ACTIVE" as const,
    myRole: "MEMBER" as const,
    startDate: "2026-10-01T00:00:00Z",
    endDate: "2026-12-31T00:00:00Z",
    timezoneId: "UTC",
    joinedAt: "2026-10-01T00:00:00Z",
  },
];

describe("Global Chat & Meetings Components", () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(profileService, "getMe").mockResolvedValue({
      status: 200,
      message: "Success",
      data: {
        id: 1,
        email: "alex@taskpilot.local",
        fullName: "Alex Rivera",
        avatarUrl: null,
        role: "ADMIN",
        status: "ACTIVE",
        currentWorkload: 2,
        createdAt: "2026-09-01T00:00:00Z",
        updatedAt: "2026-09-01T00:00:00Z",
      },
    });

    vi.spyOn(projectService, "getMyProjects").mockResolvedValue({
      status: 200,
      message: "Success",
      data: {
        first: true, last: true,
        content: MOCK_PROJECTS,
        totalElements: 2,
        totalPages: 1,
        size: 50,
        number: 0,
      },
    });

    const client = new Client();
    vi.spyOn(client, "activate").mockImplementation(() => {});
    vi.spyOn(client, "deactivate").mockResolvedValue(undefined);
    vi.spyOn(projectChatService, "createStompClient").mockReturnValue(client);

    vi.spyOn(projectChatService, "getMessages").mockResolvedValue({
      status: 200,
      message: "Success",
      data: {
        content: [],
        totalElements: 0,
        totalPages: 0,
        number: 0,
        size: 50,
      },
    });

    vi.spyOn(meetingService, "getMeetings").mockResolvedValue([
      {
        id: 501,
        projectId: 100,
        title: "Daily Standup & Tech Sync",
        description: "Live discussion",
        status: "ACTIVE",
        recordingEnabled: true,
        hostId: 1,
        hostName: "Alex Rivera",
        roomName: "meeting-100-501",
        startedAt: "2026-10-08T09:00:00Z",
        endedAt: null,
        durationSeconds: 120,
        activeParticipantsCount: 1,
        totalParticipantsCount: 1,
        isHost: true,
      },
    ]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("GlobalChatPage", () => {
    it("renders project channels list and switches between channels", async () => {
      render(
        <MemoryRouter initialEntries={["/chat?project=100"]}>
          <GlobalChatPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId("global-chat-page")).toBeInTheDocument();
      });

      expect(screen.getByTestId("channel-item-100")).toBeInTheDocument();
      expect(screen.getByTestId("channel-item-200")).toBeInTheDocument();

      // Filter search
      const searchInput = screen.getByTestId("project-search-input");
      fireEvent.change(searchInput, { target: { value: "Mobile" } });

      expect(screen.queryByTestId("channel-item-100")).not.toBeInTheDocument();
      expect(screen.getByTestId("channel-item-200")).toBeInTheDocument();
    });

    it("renders MS Teams tabs (Chat, Files, Meetings) and switches tabs", async () => {
      render(
        <MemoryRouter initialEntries={["/chat?project=100"]}>
          <GlobalChatPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId("global-chat-page")).toBeInTheDocument();
      });

      expect(screen.getByTestId("tab-chat-btn")).toBeInTheDocument();
      expect(screen.getByTestId("tab-files-btn")).toBeInTheDocument();
      expect(screen.getByTestId("tab-meetings-btn")).toBeInTheDocument();
      expect(screen.getByTestId("btn-meet-now")).toBeInTheDocument();

      // Switch to Files tab
      fireEvent.click(screen.getByTestId("tab-files-btn"));
      // Switch to Meetings tab
      fireEvent.click(screen.getByTestId("tab-meetings-btn"));
      // Switch back to Chat tab
      fireEvent.click(screen.getByTestId("tab-chat-btn"));
    });

    it("hides custom group creation by default and opens demo modal only when dev demo flag is enabled", async () => {
      const { unmount } = render(
        <MemoryRouter initialEntries={["/chat"]}>
          <GlobalChatPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId("global-chat-page")).toBeInTheDocument();
      });

      expect(screen.queryByTestId("btn-open-create-group")).not.toBeInTheDocument();
      expect(screen.queryByTestId("create-group-chat-modal")).not.toBeInTheDocument();
      unmount();

      vi.stubEnv("VITE_ENABLE_CUSTOM_CHAT_DEMO", "true");
      render(
        <MemoryRouter initialEntries={["/chat"]}>
          <GlobalChatPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId("btn-open-create-group")).toBeInTheDocument();
      });

      fireEvent.click(screen.getByTestId("btn-open-create-group"));

      await waitFor(() => {
        expect(screen.getByTestId("create-group-chat-modal")).toBeInTheDocument();
        expect(screen.getByTestId("input-group-name")).toBeInTheDocument();
        expect(screen.getByTestId("create-group-demo-notice")).toBeInTheDocument();
      });
    });
  });

  describe("GlobalMeetingsPage", () => {
    it("renders page header and project selector with meetings tab", async () => {
      render(
        <MemoryRouter initialEntries={["/meetings?project=100"]}>
          <GlobalMeetingsPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId("global-meetings-page")).toBeInTheDocument();
        expect(screen.getByTestId("global-meetings-project-select")).toBeInTheDocument();
        expect(screen.getByTestId("project-meetings-tab")).toBeInTheDocument();
        expect(screen.getByTestId("active-meeting-banner")).toBeInTheDocument();
        expect(screen.getByTestId("active-banner-title")).toHaveTextContent("Daily Standup & Tech Sync");
      }, { timeout: 8000 });
    });
  });

  describe("LiveMeetingRoom UI & Theme Check", () => {
    it("renders media controls after a connected room is acknowledged", async () => {
      const meeting = (await meetingService.getMeetings(100))[0];
      vi.spyOn(meetingService, "joinMeeting").mockResolvedValue({
        token: "isolated-sdk-fixture-501",
        livekitUrl: "wss://livekit.invalid",
        roomName: meeting.roomName,
        identity: "user_1",
        participantName: "Alex Rivera",
        isHost: true,
        meeting,
      });
      vi.spyOn(meetingService, "confirmAttendance").mockResolvedValue({
        status: 200, message: "Attendance verified", data: null,
      });
      // Mock navigator.mediaDevices
      Object.defineProperty(navigator, "mediaDevices", {
        writable: true,
        value: {
          getUserMedia: vi.fn().mockResolvedValue({
            getTracks: () => [{ stop: vi.fn() }],
          }),
        },
      });

      render(
        <LiveMeetingRoom
          projectId={100}
          meetingId={501}
          currentUserId={1}
          onLeave={vi.fn()}
          onEndMeeting={vi.fn()}
        />
      );

      const room = await screen.findByTestId("live-meeting-room");
      expect(meetingService.confirmAttendance).toHaveBeenCalledWith(100, 501, "PA_fixture");
      expect(room).toBeInTheDocument();

      // Must not use pitch-black bg-slate-950
      expect(room.className).not.toContain("bg-slate-950");

      // Verify controls
      expect(screen.getByTestId("toggle-cam-btn")).toBeInTheDocument();
      expect(screen.getByTestId("toggle-mic-btn")).toBeInTheDocument();
      expect(screen.getByTestId("leave-meeting-btn")).toBeInTheDocument();
    });
  });
});
