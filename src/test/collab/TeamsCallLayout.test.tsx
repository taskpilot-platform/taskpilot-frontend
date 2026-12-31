import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Room, RoomEvent } from "livekit-client";
import { LiveMeetingRoom } from "@/components/meetings/LiveMeetingRoom";
import { meetingService } from "@/services/meeting.service";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";

vi.mock("livekit-client", () => import("../../../e2e/helpers/livekit-sdk-stub"));

describe("MS Teams Dark Call UI (LiveMeetingRoom)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(meetingService, "joinMeeting").mockResolvedValue({
      token: "isolated-sdk-fixture-teams-call",
      livekitUrl: "wss://livekit.invalid",
      roomName: "room-1",
      identity: "user_1",
      participantName: "Alice",
      isHost: true,
      meeting: {
        id: 1,
        projectId: 100,
        title: "Design Review",
        status: "ACTIVE",
        recordingEnabled: false,
        hostId: 1,
        hostName: "Alice",
        roomName: "room-1",
        startedAt: new Date().toISOString(),
        endedAt: null,
        durationSeconds: 0,
        activeParticipantsCount: 1,
        totalParticipantsCount: 1,
        isHost: true,
      },
    });
    vi.spyOn(meetingService, "confirmAttendance").mockResolvedValue({} as never);
    vi.spyOn(meetingService, "getRecordings").mockResolvedValue([]);
    vi.spyOn(meetingService, "getTranscript").mockResolvedValue({
      meetingId: 1,
      transcript: "",
      notes: "",
    } as never);
  });

  it("uses dark MS Teams canvas, CSS-only PiP for 1-2 people, and preserves local <video> node when moving 2 -> 3 participants", async () => {
    const connectSpy = vi.spyOn(Room.prototype, "connect");

    render(
      <ConfirmProvider>
        <LiveMeetingRoom
          projectId={100}
          meetingId={1}
          currentUserId={1}
          onLeave={vi.fn()}
        />
      </ConfirmProvider>,
    );

    const roomEl = await screen.findByTestId("live-meeting-room");
    const createdRoom = connectSpy.mock.contexts[0] as Room;
    expect(roomEl.className).toContain("dark");
    expect(roomEl.className).toContain("bg-[#1F1F1F]");
    expect(createdRoom).toBeTruthy();

    // Solo: local tile is CSS-PiP
    expect(screen.getByTestId("local-pip-tile")).toBeInTheDocument();
    expect(screen.getByTestId("leave-meeting-btn")).toBeInTheDocument();

    const roomAny = createdRoom as unknown as {
      remoteParticipants: Map<string, unknown>;
      listeners: Map<string, Set<(...args: unknown[]) => void>>;
    };

    // Add 2nd participant (still 1-on-1 PiP)
    act(() => {
      roomAny.remoteParticipants.set("user_2", {
        identity: "user_2",
        name: "Bob",
        isSpeaking: false,
        isMicrophoneEnabled: true,
        isCameraEnabled: false,
        audioTrackPublications: new Map(),
        getTrackPublication: () => undefined,
      });
      roomAny.listeners.get(RoomEvent.ParticipantConnected)?.forEach((cb) => cb());
    });

    await waitFor(() => {
      expect(screen.getByTestId("participant-tile-user_2")).toBeInTheDocument();
    });
    expect(screen.getByTestId("local-pip-tile")).toBeInTheDocument();
    const localVideoBefore = screen
      .getByTestId("participant-tile-user_1")
      .querySelector("video");
    expect(localVideoBefore).not.toBeNull();

    // Add 3rd participant -> switches to grid WITHOUT remounting local <video>
    act(() => {
      roomAny.remoteParticipants.set("user_3", {
        identity: "user_3",
        name: "Carol",
        isSpeaking: false,
        isMicrophoneEnabled: true,
        isCameraEnabled: false,
        audioTrackPublications: new Map(),
        getTrackPublication: () => undefined,
      });
      roomAny.listeners.get(RoomEvent.ParticipantConnected)?.forEach((cb) => cb());
    });

    await waitFor(() => {
      expect(screen.getByTestId("participant-tile-user_3")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("local-pip-tile")).not.toBeInTheDocument();
    const localVideoAfter = screen
      .getByTestId("participant-tile-user_1")
      .querySelector("video");
    expect(localVideoAfter).toBe(localVideoBefore);

    // Blur menu opens downward inside top bar
    fireEvent.click(screen.getByTestId("blur-menu-trigger-btn"));
    expect(screen.getByTestId("blur-preset-menu")).toBeInTheDocument();
  });
});
