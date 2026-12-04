import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import { LiveMeetingRoom } from "@/components/meetings/LiveMeetingRoom";
import { MeetingRecordingModal } from "@/components/meetings/MeetingRecordingModal";
import { meetingService } from "@/services/meeting.service";
import { buildSrtFromScript, buildWebVttFromScript, parseMeetingScript } from "@/lib/transcriptVtt";
import type { ProjectMeetingDto } from "@/types/meeting";

const roomRefs = vi.hoisted(() => ({
  lastRoom: null as { emitData: (payload: Uint8Array, participant?: unknown) => void } | null,
}));

vi.mock("livekit-client", async () => {
  const stub = await import("../../../e2e/helpers/livekit-sdk-stub");
  class TestRoom extends stub.Room {
    constructor() {
      super();
      roomRefs.lastRoom = this as unknown as typeof roomRefs.lastRoom;
    }
    emitData(payload: Uint8Array, participant?: unknown) {
      const map = (this as unknown as { listeners: Map<string, Set<(...v: unknown[]) => void>> }).listeners;
      map.get(stub.RoomEvent.DataReceived)?.forEach((cb) => cb(payload, participant));
    }
  }
  return {
    ...stub,
    Room: TestRoom,
  };
});

describe("Live Captions (VI/EN) & Video Script", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    roomRefs.lastRoom = null;
    if (!globalThis.URL.createObjectURL) {
      globalThis.URL.createObjectURL = vi.fn(() => "blob:mock-vtt");
    } else {
      vi.spyOn(globalThis.URL, "createObjectURL").mockReturnValue("blob:mock-vtt");
    }
    if (!globalThis.URL.revokeObjectURL) {
      globalThis.URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(globalThis.URL, "revokeObjectURL").mockImplementation(() => undefined);
    }
  });

  it("parses bilingual timestamped script and generates VTT / SRT subtitles", () => {
    const raw = [
      "[00:04] Thien (VI): Chào mọi người, bắt đầu sprint review nhé.",
      "[01:12] Sarah (EN): API latency dropped by 40% after the patch.",
    ].join("\n");

    const parsed = parseMeetingScript(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      timestampSec: 4,
      speaker: "Thien",
      language: "VI",
    });
    expect(parsed[1]).toMatchObject({
      timestampSec: 72,
      speaker: "Sarah",
      language: "EN",
    });

    const vtt = buildWebVttFromScript(raw);
    expect(vtt).toContain("WEBVTT");
    expect(vtt).toContain("00:00:04.000 --> 00:00:12.000");
    expect(vtt).toContain("Thien: Chào mọi người, bắt đầu sprint review nhé.");

    const srt = buildSrtFromScript(raw);
    expect(srt).toContain("1\n00:00:04,000 --> 00:00:12,000");
    expect(srt).toContain("2\n00:01:12,000 --> 00:01:17,000");
  });

  it("renders Live CC toggle, VI/EN language switch, and captures remote data captions into Script drawer", async () => {
    vi.spyOn(meetingService, "joinMeeting").mockResolvedValue({
      token: "isolated-sdk-fixture-token",
      livekitUrl: "wss://livekit.invalid",
      roomName: "room-405",
      identity: "user_1",
      participantName: "Alex Rivera",
      isHost: true,
      meeting: {
        id: 501,
        projectId: 100,
        hostId: 1,
        hostName: "Alex Rivera",
        title: "Bilingual Architecture Sync",
        roomName: "room-405",
        status: "ACTIVE",
        recordingEnabled: true,
        startedAt: "2026-12-04T03:00:00Z",
        activeParticipantsCount: 2,
        totalParticipantsCount: 2,
        isHost: true,
      },
    });
    vi.spyOn(meetingService, "confirmAttendance").mockResolvedValue({} as never);
    vi.spyOn(meetingService, "getTranscript").mockResolvedValue({
      meetingId: 501,
      projectId: 100,
      transcript: "[00:02] Bob (EN): Ready for demo?",
      notes: "",
      hasTranscript: true,
    });

    render(
      <LiveMeetingRoom
        projectId={100}
        meetingId={501}
        currentUserId={1}
        onLeave={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId("live-meeting-room")).toBeInTheDocument();
    });

    // Enable Live CC and flip VI -> EN
    fireEvent.click(screen.getByTestId("toggle-cc-btn"));
    expect(screen.getByTestId("live-cc-overlay")).toBeInTheDocument();
    expect(screen.getByTestId("toggle-cc-lang-btn")).toHaveTextContent("VI");
    fireEvent.click(screen.getByTestId("toggle-cc-lang-btn"));
    expect(screen.getByTestId("toggle-cc-lang-btn")).toHaveTextContent("EN");

    // Simulate incoming LiveKit DataChannel caption in Vietnamese
    const payload = new TextEncoder().encode(
      JSON.stringify({
        type: "caption",
        id: "seg-vi-1",
        speakerName: "Minh Tran",
        language: "VI",
        text: "Báo cáo tiến độ backend đã xong!",
        isFinal: true,
        timestampSec: 18,
      })
    );
    act(() => {
      roomRefs.lastRoom?.emitData(payload, { identity: "user_2", name: "Minh Tran" });
    });

    await waitFor(() => {
      expect(screen.getByTestId("live-cc-overlay")).toHaveTextContent("Báo cáo tiến độ backend đã xong!");
    });

    // Open Script drawer and check both seeded and incoming cues appear
    fireEvent.click(screen.getByTestId("toggle-script-drawer-btn"));
    expect(screen.getByTestId("meeting-script-drawer")).toBeInTheDocument();
    expect(screen.getByTestId("meeting-script-drawer")).toHaveTextContent("Ready for demo?");
    expect(screen.getByTestId("meeting-script-drawer")).toHaveTextContent("Báo cáo tiến độ backend đã xong!");
  });

  it("renders WebVTT subtitle track and AI transcribe panel inside MeetingRecordingModal", async () => {
    const meeting: ProjectMeetingDto = {
      id: 77,
      projectId: 100,
      hostId: 1,
      hostName: "Alex Rivera",
      title: "Sprint Review Recording",
      roomName: "room-77",
      status: "ENDED",
      recordingEnabled: true,
      recordingFileId: 901,
      startedAt: "2026-12-04T02:00:00Z",
      activeParticipantsCount: 0,
      totalParticipantsCount: 3,
      isHost: true,
      hasTranscript: true,
    };

    vi.spyOn(meetingService, "getRecordingPlaybackUrl").mockResolvedValue({
      url: "https://cdn.example.invalid/meeting.mp4",
      contentType: "video/mp4",
      requiresAuthHeader: false,
      backupStorageUsed: false,
    });
    vi.spyOn(meetingService, "getRecordings").mockResolvedValue([]);
    vi.spyOn(meetingService, "getTranscript").mockResolvedValue({
      meetingId: 77,
      projectId: 100,
      transcript: "[00:10] Minh (VI): Demo Live CC tiếng Việt và English",
      notes: "",
      hasTranscript: true,
    });

    render(
      <MeetingRecordingModal
        isOpen={true}
        onClose={vi.fn()}
        meeting={meeting}
        currentUserId={1}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId("recording-video-player")).toBeInTheDocument();
      expect(screen.getByTestId("script-cue-0")).toBeInTheDocument();
    });

    expect(screen.getByText(/Demo Live CC tiếng Việt và English/)).toBeInTheDocument();
    const trackEl = screen.getByTestId("recording-video-player").querySelector("track");
    expect(trackEl).toHaveAttribute("kind", "subtitles");
  });
});
