import type { CaptionLanguage } from "@/lib/transcriptVtt";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export interface LiveCaptionEmitterOptions {
  language: CaptionLanguage;
  onSegment: (segment: {
    segmentId: string;
    text: string;
    isFinal: boolean;
    language: CaptionLanguage;
  }) => void;
  onError?: (code: string) => void;
}

export interface LiveCaptionSession {
  setLanguage: (language: CaptionLanguage) => void;
  stop: () => void;
}

export function startLiveCaptionSession(
  options: LiveCaptionEmitterOptions
): LiveCaptionSession | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    return null;
  }

  let active = true;
  let currentLanguage = options.language;
  let currentSegmentId = crypto.randomUUID();
  let recognition: SpeechRecognitionLike | null = null;
  let restartTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = () => {
    if (restartTimer !== null) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  };

  const launch = () => {
    if (!active) return;
    const instance = new Ctor();
    instance.continuous = true;
    instance.interimResults = true;
    instance.maxAlternatives = 1;
    instance.lang = currentLanguage;

    instance.onresult = (event) => {
      if (!active) return;
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcriptText = result?.[0]?.transcript?.trim();
        if (!transcriptText) continue;

        options.onSegment({
          segmentId: currentSegmentId,
          text: transcriptText,
          isFinal: Boolean(result.isFinal),
          language: currentLanguage,
        });

        if (result.isFinal) {
          currentSegmentId = crypto.randomUUID();
        }
      }
    };

    instance.onerror = (event) => {
      if (!active) return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        active = false;
        options.onError?.(event.error);
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        options.onError?.(event.error);
      }
    };

    instance.onend = () => {
      if (!active) return;
      clearTimer();
      restartTimer = setTimeout(() => {
        if (active) launch();
      }, 250);
    };

    recognition = instance;
    try {
      instance.start();
    } catch {
      // Browser may reject rapid restarts while releasing audio hardware.
      clearTimer();
      restartTimer = setTimeout(() => {
        if (active) launch();
      }, 500);
    }
  };

  launch();

  return {
    setLanguage(nextLanguage: CaptionLanguage) {
      if (currentLanguage === nextLanguage) return;
      currentLanguage = nextLanguage;
      currentSegmentId = crypto.randomUUID();
      if (!active) return;
      clearTimer();
      try {
        recognition?.stop();
      } catch {
        // Ignore stop race.
      }
    },
    stop() {
      active = false;
      clearTimer();
      if (recognition) {
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        try {
          recognition.stop();
        } catch {
          // Ignore stop race.
        }
        recognition = null;
      }
    },
  };
}
