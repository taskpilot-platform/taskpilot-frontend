import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VideoBackgroundBlurService } from "@/services/videoBackgroundBlurService";

const setOptionsSpy = vi.fn();
const sendSpy = vi.fn();

vi.mock("@mediapipe/selfie_segmentation", () => ({
  SelfieSegmentation: class MockSelfieSegmentation {
    private cb: ((results: unknown) => void) | null = null;
    setOptions = setOptionsSpy;
    initialize = vi.fn().mockResolvedValue(undefined);
    close = vi.fn().mockResolvedValue(undefined);
    onResults(callback: (results: unknown) => void) {
      this.cb = callback;
    }
    send = sendSpy.mockImplementation(async ({ image }: { image: unknown }) => {
      this.cb?.({ image, segmentationMask: image });
    });
  },
}));

function makeContext() {
  return {
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    ellipse: vi.fn(),
    clip: vi.fn(),
    filter: "none",
    globalCompositeOperation: "source-over",
  };
}

function makeStream(width: number, height: number) {
  const track = {
    kind: "video",
    stop: vi.fn(),
    readyState: "live",
    getSettings: () => ({ width, height }),
  };
  return {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
}

describe("VideoBackgroundBlurService performance pipeline", () => {
  let frameQueue: Array<(now: number) => void>;
  let getContextSpy: ReturnType<typeof vi.fn>;
  let service: VideoBackgroundBlurService;

  beforeEach(() => {
    vi.clearAllMocks();
    frameQueue = [];
    getContextSpy = vi.fn().mockImplementation(() => makeContext());
    HTMLCanvasElement.prototype.getContext = getContextSpy as unknown as typeof HTMLCanvasElement.prototype.getContext;
    (HTMLCanvasElement.prototype as unknown as { captureStream: unknown }).captureStream = vi.fn().mockReturnValue({
      getTracks: () => [],
      getVideoTracks: () => [],
    });
    HTMLVideoElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    HTMLVideoElement.prototype.pause = vi.fn();
    vi.stubGlobal("requestAnimationFrame", (cb: (now: number) => void) => {
      frameQueue.push(cb);
      return frameQueue.length;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    service = new VideoBackgroundBlurService();
  });

  afterEach(() => {
    service.destroy();
    vi.unstubAllGlobals();
  });

  const runFrame = async (now: number) => {
    const next = frameQueue.shift();
    next?.(now);
    // let the fire-and-forget segmentation promise settle
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  };

  it("caps the processing resolution and never requests a CPU-backed canvas", async () => {
    await service.initialize(makeStream(1920, 1080), "standard");

    const canvas = (service as unknown as { canvas: HTMLCanvasElement }).canvas;
    expect(canvas.width).toBeLessThanOrEqual(640);
    expect(canvas.width / canvas.height).toBeCloseTo(16 / 9, 1);

    const usedWillReadFrequently = getContextSpy.mock.calls.some(
      (call) => call[1] && (call[1] as { willReadFrequently?: boolean }).willReadFrequently,
    );
    expect(usedWillReadFrequently).toBe(false);

    const blurCanvas = (service as unknown as { blurCanvas: HTMLCanvasElement }).blurCanvas;
    expect(blurCanvas.width).toBeLessThan(canvas.width / 2);
  });

  it("uses the lightweight landscape segmentation model", async () => {
    await service.initialize(makeStream(1280, 720), "standard");
    expect(setOptionsSpy).toHaveBeenCalledWith(expect.objectContaining({ modelSelection: 1 }));
  });

  it("throttles segmentation while still rendering every output frame", async () => {
    await service.initialize(makeStream(1280, 720), "standard");
    const video = (service as unknown as { offscreenVideo: HTMLVideoElement }).offscreenVideo;
    Object.defineProperty(video, "readyState", { configurable: true, value: 4 });
    const ctx = (service as unknown as { ctx: { drawImage: ReturnType<typeof vi.fn> } }).ctx;

    await runFrame(1000); // segmentation + render
    await runFrame(1034); // render only (34ms < ~66ms segmentation interval)
    await runFrame(1068); // render only (68ms >= interval, but check below)
    await runFrame(1100); // segmentation again

    // 4 rendered frames, but the model must not run on every one of them.
    expect(sendSpy.mock.calls.length).toBeLessThan(4);
    expect(sendSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(ctx.drawImage.mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it("does not run segmentation when blur is off", async () => {
    await service.initialize(makeStream(1280, 720), "off");
    const video = (service as unknown as { offscreenVideo: HTMLVideoElement }).offscreenVideo;
    Object.defineProperty(video, "readyState", { configurable: true, value: 4 });

    await runFrame(1000);
    await runFrame(1100);

    expect(sendSpy).not.toHaveBeenCalled();
  });
});
