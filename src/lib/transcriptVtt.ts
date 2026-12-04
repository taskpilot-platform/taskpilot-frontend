export type CaptionLanguage = "vi-VN" | "en-US";

export interface ParsedScriptLine {
  id: string;
  timestampSec: number;
  timeLabel: string;
  speaker: string;
  language?: "VI" | "EN" | string;
  text: string;
  raw: string;
}

const SCRIPT_LINE_REGEX =
  /^\[(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\]\s*([^:(]+?)(?:\s*\(([^)]+)\))?:\s*(.+)$/;

export function formatTimestampLabel(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatVttTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.000`;
}

export function parseMeetingScript(transcript: string): ParsedScriptLine[] {
  if (!transcript || !transcript.trim()) {
    return [];
  }
  const lines = transcript.split(/\r?\n/);
  const parsed: ParsedScriptLine[] = [];
  let fallbackSec = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i].trim();
    if (!raw || raw === "WEBVTT") continue;

    const match = raw.match(SCRIPT_LINE_REGEX);
    if (match) {
      const hours = match[1] ? Number.parseInt(match[1], 10) : 0;
      const mins = Number.parseInt(match[2], 10);
      const secs = Number.parseInt(match[3], 10);
      const timestampSec = hours * 3600 + mins * 60 + secs;
      fallbackSec = timestampSec + 4;
      parsed.push({
        id: `cue-${i}-${timestampSec}`,
        timestampSec,
        timeLabel: formatTimestampLabel(timestampSec),
        speaker: match[4].trim(),
        language: match[5]?.trim().toUpperCase(),
        text: match[6].trim(),
        raw,
      });
    } else {
      parsed.push({
        id: `cue-${i}-${fallbackSec}`,
        timestampSec: fallbackSec,
        timeLabel: formatTimestampLabel(fallbackSec),
        speaker: "Note",
        text: raw,
        raw,
      });
      fallbackSec += 4;
    }
  }

  return parsed;
}

export function buildWebVttFromScript(transcript: string): string {
  const cues = parseMeetingScript(transcript);
  if (cues.length === 0) {
    return "WEBVTT\n\n";
  }

  const blocks = cues.map((cue, index) => {
    const nextStart = cues[index + 1]?.timestampSec;
    const endSec =
      nextStart !== undefined && nextStart > cue.timestampSec
        ? Math.min(nextStart, cue.timestampSec + 8)
        : cue.timestampSec + 5;
    const prefix = cue.speaker && cue.speaker !== "Note" ? `${cue.speaker}: ` : "";
    return `${formatVttTimestamp(cue.timestampSec)} --> ${formatVttTimestamp(endSec)}\n${prefix}${cue.text}`;
  });

  return `WEBVTT\n\n${blocks.join("\n\n")}\n`;
}

export function buildSrtFromScript(transcript: string): string {
  const cues = parseMeetingScript(transcript);
  if (cues.length === 0) {
    return "";
  }
  return cues
    .map((cue, index) => {
      const nextStart = cues[index + 1]?.timestampSec;
      const endSec =
        nextStart !== undefined && nextStart > cue.timestampSec
          ? Math.min(nextStart, cue.timestampSec + 8)
          : cue.timestampSec + 5;
      const startLabel = formatVttTimestamp(cue.timestampSec).replace(".", ",");
      const endLabel = formatVttTimestamp(endSec).replace(".", ",");
      const prefix = cue.speaker && cue.speaker !== "Note" ? `${cue.speaker}: ` : "";
      return `${index + 1}\n${startLabel} --> ${endLabel}\n${prefix}${cue.text}`;
    })
    .join("\n\n");
}
