/**
 * Video Background Blur Service for TaskPilot Meetings
 *
 * Implements real-time background blurring using Google MediaPipe Selfie Segmentation
 * (AI neural network via WebGL / WASM) combined with a Canvas 2D composite pipeline.
 *
 * Performance design (the previous full-resolution pipeline made video calls lag):
 * 1. Processing happens at a reduced resolution (PROCESS_MAX_WIDTH) instead of 1280x720.
 * 2. Canvases are GPU accelerated (no `willReadFrequently`, we never read pixels back).
 * 3. The background blur is computed on a tiny downscaled copy of the frame
 *    (BLUR_DOWNSCALE) and stretched back up, which is orders of magnitude cheaper than
 *    `ctx.filter = blur(24px)` over the full frame, and visually indistinguishable.
 * 4. The segmentation model (the expensive part) only runs at SEGMENTATION_FPS and its
 *    mask is cached. Every output frame is still composited from the *current* camera
 *    frame, so motion stays smooth while the mask is at most a few frames old.
 * 5. The render loop never awaits the model, so slow inference cannot stall the stream.
 * 6. The lightweight "landscape" model (modelSelection 1) is used.
 *
 * Architecture:
 * 1. Raw camera stream -> offscreen <video>.
 * 2. Every ~1/SEGMENTATION_FPS s: MediaPipe -> person mask cached in `maskCanvas`.
 * 3. Every output frame: blurred small canvas stretched as background, then the sharp
 *    camera frame clipped by the cached mask (`source-in`) drawn on top.
 * 4. Output: MediaStream via canvas.captureStream(OUTPUT_FPS), swappable into LiveKit.
 * 5. Graceful fallback: geometric contour if WebGL / the model is unavailable.
 *
 * Presets:
 * - off: 0px (Bypass)
 * - slight: 8px (Soft natural blur)
 * - standard: 16px (Teams / Meet enterprise standard blur)
 * - deep: 24px (High privacy isolation)
 */

import { SelfieSegmentation, type Results } from "@mediapipe/selfie_segmentation";

export type BlurPreset = "off" | "slight" | "standard" | "deep";

export interface BlurPresetOption {
  key: BlurPreset;
  radius: number;
  labelKey: string;
  fallbackLabel: string;
}

export const BLUR_PRESETS: BlurPresetOption[] = [
  { key: "off", radius: 0, labelKey: "meetings.blur_off", fallbackLabel: "Tắt làm mờ" },
  { key: "slight", radius: 8, labelKey: "meetings.blur_slight", fallbackLabel: "Mờ nhẹ (8px)" },
  { key: "standard", radius: 16, labelKey: "meetings.blur_standard", fallbackLabel: "Chuẩn (16px)" },
  { key: "deep", radius: 24, labelKey: "meetings.blur_deep", fallbackLabel: "Mờ sâu (24px)" },
];

/** Maximum width of the processed / published frame. Tune together with OUTPUT_FPS. */
const PROCESS_MAX_WIDTH = 640;
/** The background is blurred on a copy this many times smaller, then stretched back up. */
const BLUR_DOWNSCALE = 4;
/** Frame rate of the (expensive) segmentation model. Output frames reuse the latest mask. */
const SEGMENTATION_FPS = 15;
/** Frame rate of the published canvas stream. */
const OUTPUT_FPS = 30;
const SEGMENTATION_INTERVAL_MS = 1000 / SEGMENTATION_FPS;
const RENDER_INTERVAL_MS = 1000 / OUTPUT_FPS - 2;

function radiusForPreset(preset: BlurPreset): number {
  return BLUR_PRESETS.find((option) => option.key === preset)?.radius ?? 16;
}

export class VideoBackgroundBlurService {
  private preset: BlurPreset = "off";
  private sourceStream: MediaStream | null = null;
  private processedStream: MediaStream | null = null;
  private offscreenVideo: HTMLVideoElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private scratchCanvas: HTMLCanvasElement | null = null;
  private scratchCtx: CanvasRenderingContext2D | null = null;
  private maskCanvas: HTMLCanvasElement | null = null;
  private maskCtx: CanvasRenderingContext2D | null = null;
  private blurCanvas: HTMLCanvasElement | null = null;
  private blurCtx: CanvasRenderingContext2D | null = null;
  private hasMask = false;
  private lastSegmentationAt = 0;
  private lastRenderAt = 0;
  private animFrameId: number | null = null;
  private isProcessing = false;
  private isModelBusy = false;
  private isAiActive = false;
  private segmenter: SelfieSegmentation | null = null;
  private subscribers = new Set<(preset: BlurPreset) => void>();

  /**
   * Get currently active blur preset
   */
  public getPreset(): BlurPreset {
    return this.preset;
  }

  /**
   * Get source input camera stream
   */
  public getSourceStream(): MediaStream | null {
    return this.sourceStream;
  }

  /**
   * Get processed blurred output stream
   */
  public getProcessedStream(): MediaStream | null {
    return this.processedStream;
  }

  /**
   * Check if blur effect is currently enabled
   */
  public isBlurActive(): boolean {
    return this.preset !== "off";
  }

  /**
   * Check if MediaPipe AI segmentation is actively running
   */
  public isUsingAi(): boolean {
    return this.isAiActive;
  }

  /**
   * Subscribe to preset changes
   */
  public subscribe(callback: (preset: BlurPreset) => void): () => void {
    this.subscribers.add(callback);
    return () => {
      this.subscribers.delete(callback);
    };
  }

  private notify() {
    this.subscribers.forEach((fn) => {
      try {
        fn(this.preset);
      } catch (err) {
        console.warn("Error in blur preset subscriber:", err);
      }
    });
  }

  /**
   * Update active preset
   */
  public setPreset(newPreset: BlurPreset): void {
    if (this.preset === newPreset) return;
    this.preset = newPreset;
    this.notify();
  }

  /**
   * Initialize blur processor with an input camera MediaStream
   */
  public async initialize(
    sourceStream: MediaStream,
    initialPreset: BlurPreset = "standard"
  ): Promise<MediaStream> {
    this.cleanup();
    this.sourceStream = sourceStream;
    this.preset = initialPreset;

    const videoTrack = sourceStream.getVideoTracks()[0];
    if (!videoTrack) {
      throw new Error("No video track found in source stream");
    }

    // In non-browser / test environment fallback
    if (typeof document === "undefined") {
      this.processedStream = sourceStream;
      this.notify();
      return sourceStream;
    }

    try {
      // 1. Offscreen Video element to render camera frames
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      video.srcObject = sourceStream;
      await video.play().catch(() => {});
      this.offscreenVideo = video;

      // 2. Determine processing dimensions, preserving the camera aspect ratio
      const trackSettings = videoTrack.getSettings ? videoTrack.getSettings() : undefined;
      const rawWidth = trackSettings?.width || video.videoWidth || 1280;
      const rawHeight = trackSettings?.height || video.videoHeight || 720;
      const aspectRatio = rawWidth > 0 && rawHeight > 0 ? rawWidth / rawHeight : 16 / 9;

      const width = Math.min(rawWidth || PROCESS_MAX_WIDTH, PROCESS_MAX_WIDTH);
      const height = Math.round(width / aspectRatio) || 360;

      // 3. Canvases. GPU-backed on purpose: we never read pixels back (no willReadFrequently).
      const canvas = this.createCanvas(width, height);
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      if (this.ctx) {
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.imageSmoothingQuality = "high";
      }

      const scratchCanvas = this.createCanvas(width, height);
      this.scratchCanvas = scratchCanvas;
      this.scratchCtx = scratchCanvas.getContext("2d");

      const maskCanvas = this.createCanvas(width, height);
      this.maskCanvas = maskCanvas;
      this.maskCtx = maskCanvas.getContext("2d");
      this.hasMask = false;

      const blurCanvas = this.createCanvas(
        Math.max(1, Math.round(width / BLUR_DOWNSCALE)),
        Math.max(1, Math.round(height / BLUR_DOWNSCALE)),
      );
      this.blurCanvas = blurCanvas;
      this.blurCtx = blurCanvas.getContext("2d");

      // 4. Initialize Google MediaPipe SelfieSegmentation AI model
      await this.initMediaPipeModel(width, height);

      // 5. Obtain processed MediaStream from canvas
      const compatibleCanvas = canvas as HTMLCanvasElement & { mozCaptureStream?: (fps: number) => MediaStream };
      let stream: MediaStream | null = null;
      if (typeof canvas.captureStream === "function") {
        stream = canvas.captureStream(OUTPUT_FPS);
      } else if (typeof compatibleCanvas.mozCaptureStream === "function") {
        stream = compatibleCanvas.mozCaptureStream(OUTPUT_FPS);
      } else {
        stream = sourceStream;
      }

      this.processedStream = stream;
      this.isProcessing = true;
      this.startRenderLoop();
      this.notify();

      return stream || sourceStream;
    } catch (err) {
      console.warn("Failed to initialize AI blur pipeline, falling back to direct stream:", err);
      this.processedStream = sourceStream;
      this.notify();
      return sourceStream;
    }
  }

  private createCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  /**
   * Initialize MediaPipe Selfie Segmentation instance
   */
  private async initMediaPipeModel(width: number, height: number): Promise<void> {
    try {
      // Safe constructor check for browser / test / bundler environments
      const imported = SelfieSegmentation as typeof SelfieSegmentation & { default?: typeof SelfieSegmentation };
      const browser = window as Window & { SelfieSegmentation?: typeof SelfieSegmentation };
      const SegmenterCtor = typeof SelfieSegmentation === "function" ? SelfieSegmentation : imported.default || browser.SelfieSegmentation;

      if (!SegmenterCtor) {
        throw new Error("SelfieSegmentation constructor not found");
      }

      const segmenter = new SegmenterCtor({
        locateFile: (file: string) => `/mediapipe/${file}`,
      });

      // Model selection: 1 = landscape model (144x256), noticeably cheaper than the general
      // 256x256 model and accurate enough for a webcam framed in landscape.
      // selfieMode: false preserves natural camera orientation without horizontal flipping
      segmenter.setOptions({
        modelSelection: 1,
        selfieMode: false,
      });

      segmenter.onResults((results: Results) => {
        this.handleSegmentationResults(results, width, height);
      });

      if (typeof segmenter.initialize === "function") {
        const timeoutPromise = new Promise<void>((_, reject) => {
          setTimeout(() => reject(new Error("MediaPipe initialization timeout")), 6000);
        });
        await Promise.race([segmenter.initialize(), timeoutPromise]).catch((initErr: unknown) => {
          console.warn("MediaPipe model initialization notice/fallback:", initErr);
        });
      }

      this.segmenter = segmenter;
      this.isAiActive = true;
    } catch (modelErr) {
      console.warn("MediaPipe AI model initialization failed; activating geometric fallback:", modelErr);
      this.isAiActive = false;
      this.segmenter = null;
    }
  }

  /**
   * Cache the latest person mask. Compositing happens in the render loop on every frame.
   */
  private handleSegmentationResults(results: Results, width: number, height: number): void {
    const maskCtx = this.maskCtx;
    if (!this.isProcessing || !maskCtx || !this.maskCanvas) return;

    maskCtx.save();
    maskCtx.clearRect(0, 0, width, height);
    // Subtle smoothing of the mask edge removes aliasing without leaving an unblurred halo.
    maskCtx.filter = "blur(1px)";
    maskCtx.drawImage(results.segmentationMask, 0, 0, width, height);
    maskCtx.restore();
    this.hasMask = true;
  }

  /**
   * Draw a blurred copy of `video` over the whole output canvas.
   * The blur runs on a tiny downscaled canvas and is stretched back up (cheap).
   */
  private drawBlurredBackground(video: HTMLVideoElement, width: number, height: number): void {
    const ctx = this.ctx;
    const blurCanvas = this.blurCanvas;
    const blurCtx = this.blurCtx;
    if (!ctx || !blurCanvas || !blurCtx) return;

    const smallWidth = blurCanvas.width;
    const smallHeight = blurCanvas.height;
    const smallRadius = Math.max(1, radiusForPreset(this.preset) / BLUR_DOWNSCALE);
    // Small bleed margin prevents transparent / dark edges caused by the blur kernel.
    const bleed = Math.ceil(smallRadius);

    blurCtx.save();
    blurCtx.clearRect(0, 0, smallWidth, smallHeight);
    blurCtx.filter = `blur(${smallRadius}px)`;
    blurCtx.drawImage(video, -bleed, -bleed, smallWidth + bleed * 2, smallHeight + bleed * 2);
    blurCtx.restore();

    ctx.save();
    ctx.filter = "none";
    ctx.drawImage(blurCanvas, 0, 0, width, height);
    ctx.restore();
  }

  /**
   * Compose one output frame: blurred background + sharp person clipped by the cached mask.
   */
  private compositeFrame(video: HTMLVideoElement, width: number, height: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    if (this.preset === "off") {
      ctx.save();
      ctx.filter = "none";
      ctx.drawImage(video, 0, 0, width, height);
      ctx.restore();
      return;
    }

    this.drawBlurredBackground(video, width, height);

    const scratchCtx = this.scratchCtx;
    const maskCanvas = this.maskCanvas;
    if (!this.hasMask || !scratchCtx || !this.scratchCanvas || !maskCanvas) {
      // No mask yet: keep the whole frame blurred (privacy-safe) until the first mask arrives.
      return;
    }

    scratchCtx.save();
    scratchCtx.clearRect(0, 0, width, height);
    scratchCtx.globalCompositeOperation = "source-over";
    scratchCtx.drawImage(maskCanvas, 0, 0, width, height);
    // Clip the sharp camera frame strictly inside the person silhouette.
    scratchCtx.globalCompositeOperation = "source-in";
    scratchCtx.drawImage(video, 0, 0, width, height);
    scratchCtx.restore();

    ctx.save();
    ctx.filter = "none";
    ctx.drawImage(this.scratchCanvas, 0, 0, width, height);
    ctx.restore();
  }

  /**
   * Geometric silhouette fallback if MediaPipe is loading or WebGL is unavailable
   */
  private renderGeometricFallback(video: HTMLVideoElement, width: number, height: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    if (this.preset === "off") {
      ctx.filter = "none";
      ctx.drawImage(video, 0, 0, width, height);
      return;
    }

    // Blurred background (cheap downscaled blur)
    this.drawBlurredBackground(video, width, height);

    // Sharp foreground portrait contour
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(width * 0.5, height * 0.65, width * 0.32, height * 0.45, 0, 0, Math.PI * 2);
    ctx.ellipse(width * 0.5, height * 0.38, width * 0.19, height * 0.28, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.filter = "none";
    ctx.drawImage(video, 0, 0, width, height);
    ctx.restore();
  }

  /**
   * Fire-and-forget segmentation so a slow model never blocks the render loop.
   */
  private requestSegmentation(video: HTMLVideoElement, now: number, width: number, height: number): void {
    const segmenter = this.segmenter;
    if (!segmenter || this.isModelBusy || now - this.lastSegmentationAt < SEGMENTATION_INTERVAL_MS) {
      return;
    }

    this.isModelBusy = true;
    this.lastSegmentationAt = now;
    void segmenter
      .send({ image: video })
      .catch(() => {
        // Transient WebGL error: drop the mask so the geometric fallback keeps the stream alive.
        this.hasMask = false;
        if (this.isProcessing && this.ctx) {
          this.renderGeometricFallback(video, width, height);
        }
      })
      .finally(() => {
        this.isModelBusy = false;
      });
  }

  /**
   * Continuous render loop. Throttled to the output frame rate; never awaits the model.
   */
  private startRenderLoop = () => {
    const renderFrame = (now: number) => {
      if (!this.isProcessing || !this.canvas || !this.ctx || !this.offscreenVideo) {
        return;
      }

      this.animFrameId = requestAnimationFrame(renderFrame);

      if (now - this.lastRenderAt < RENDER_INTERVAL_MS) {
        return;
      }

      const video = this.offscreenVideo;
      if (video.readyState < 2) {
        return;
      }
      this.lastRenderAt = now;

      const width = this.canvas.width;
      const height = this.canvas.height;

      if (this.isAiActive && this.segmenter) {
        if (this.preset !== "off") {
          this.requestSegmentation(video, now, width, height);
        }
        this.compositeFrame(video, width, height);
      } else {
        this.renderGeometricFallback(video, width, height);
      }
    };

    this.animFrameId = requestAnimationFrame(renderFrame);
  };

  /**
   * Stop processing and release canvas/streams/models
   */
  public stop(): void {
    this.cleanup();
    this.preset = "off";
    this.notify();
  }

  private cleanup(): void {
    this.isProcessing = false;
    this.isModelBusy = false;
    this.isAiActive = false;
    this.hasMask = false;
    this.lastSegmentationAt = 0;
    this.lastRenderAt = 0;

    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }

    if (this.segmenter) {
      try {
        void this.segmenter.close?.();
      } catch { /* The media resource may already have been released. */ }
      this.segmenter = null;
    }

    if (this.offscreenVideo) {
      try {
        this.offscreenVideo.pause();
        this.offscreenVideo.srcObject = null;
      } catch { /* The media resource may already have been released. */ }
      this.offscreenVideo = null;
    }

    this.canvas = null;
    this.ctx = null;
    this.scratchCanvas = null;
    this.scratchCtx = null;
    this.maskCanvas = null;
    this.maskCtx = null;
    this.blurCanvas = null;
    this.blurCtx = null;
    this.sourceStream = null;
    this.processedStream = null;
  }

  public destroy(): void {
    this.cleanup();
    this.subscribers.clear();
  }
}

export const videoBackgroundBlurService = new VideoBackgroundBlurService();
