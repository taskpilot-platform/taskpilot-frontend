import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { startMeetingCapture } from "@/services/meetingCaptureSession";
import type { MeetingRecordingRecord } from "@/services/meetingRecordingStore";

vi.mock("fix-webm-duration", () => ({
  default: vi.fn(async (blob: Blob) => blob),
}));

vi.mock("@/services/meetingRecordingStore", () => ({
  meetingRecordingStore: {
    save: vi.fn().mockResolvedValue(undefined),
    appendChunk: vi.fn().mockResolvedValue(undefined),
    clearChunks: vi.fn().mockResolvedValue(undefined),
  },
}));

describe("meetingCaptureSession recording quality", () => {
  const originalMediaRecorder = globalThis.MediaRecorder;
  let capturedOptions: MediaRecorderOptions | undefined;
  let supportedTypes: Set<string>;

  class SpyMediaRecorder {
    static isTypeSupported = (type: string) => supportedTypes.has(type);

    mimeType: string;
    state: RecordingState = "inactive";
    ondataavailable: ((ev: { data: Blob }) => void) | null = null;
    onerror: (() => void) | null = null;
    onstop: (() => void) | null = null;

    constructor(_stream: MediaStream, options?: MediaRecorderOptions) {
      capturedOptions = options;
      this.mimeType = options?.mimeType ?? "video/webm";
    }

    start() {
      this.state = "recording";
    }

    stop() {
      this.state = "inactive";
      this.onstop?.();
    }
  }

  beforeEach(() => {
    capturedOptions = undefined;
    supportedTypes = new Set(["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]);
    vi.stubGlobal("MediaRecorder", SpyMediaRecorder);
  });

  afterEach(() => {
    vi.stubGlobal("MediaRecorder", originalMediaRecorder);
  });

  function createInput() {
    return {
      video: {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      } as unknown as MediaStreamTrack,
      stream: {} as MediaStream,
      coverage: "SCREEN_ONLY" as const,
      ready: Promise.resolve(),
      dispose: vi.fn(),
      setMicEnabled: vi.fn(),
    };
  }

  function createDraft(): MeetingRecordingRecord {
    return {
      userId: 1,
      projectId: 10,
      meetingId: 20,
      recordingId: "rec-quality-1",
      recordedAt: new Date().toISOString(),
      title: "Quality Test",
      origin: "BROWSER",
      uploadTarget: "B2",
      coverage: "SCREEN_ONLY",
      mimeType: "video/webm",
      uploadState: "CAPTURING",
    };
  }

  it("prefers VP9 codec and records at 2.5 Mbps video bitrate", async () => {
    const session = startMeetingCapture(createInput(), createDraft(), {
      onFinalizing: vi.fn(),
      onSizeWarning: vi.fn(),
      onStorageError: vi.fn(),
    });

    expect(capturedOptions).toEqual({
      mimeType: "video/webm;codecs=vp9,opus",
      videoBitsPerSecond: 2_500_000,
      audioBitsPerSecond: 128_000,
    });

    await session.stop();
  });

  it("falls back to VP8 when VP9 is unsupported while keeping 2.5 Mbps bitrate", async () => {
    supportedTypes = new Set(["video/webm;codecs=vp8,opus", "video/webm"]);

    const session = startMeetingCapture(createInput(), createDraft(), {
      onFinalizing: vi.fn(),
      onSizeWarning: vi.fn(),
      onStorageError: vi.fn(),
    });

    expect(capturedOptions).toEqual({
      mimeType: "video/webm;codecs=vp8,opus",
      videoBitsPerSecond: 2_500_000,
      audioBitsPerSecond: 128_000,
    });

    await session.stop();
  });
});
