import type { AxiosError } from "axios";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  ScreenShare,
  PhoneOff,
  Users,
  MessageSquare,
  Copy,
  Check,
  Send,
  X,
  Disc,
  Sparkles,
  ChevronUp,
  Captions,
  ScrollText,
  Download,
  Languages,
} from "lucide-react";
import { Room, RoomEvent, Track, VideoPresets } from "livekit-client";
import { toast } from "react-toastify";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useConfirm } from "@/components/ui/confirm-context";
import { meetingService } from "@/services/meeting.service";
import { meetingRecordingStore } from "@/services/meetingRecordingStore";
import { createMeetingCapture, startMeetingCapture } from "@/services/meetingCaptureSession";
import { getSessionGeneration } from "@/lib/http";
import { recordingFilename } from "@/services/meetingRecordingSync";
import type { MeetingRecordingRecord } from "@/services/meetingRecordingStore";
import { RemoteAudioRenderer } from "./RemoteAudioRenderer";
import {
  videoBackgroundBlurService,
  BLUR_PRESETS,
  type BlurPreset,
} from "@/services/videoBackgroundBlurService";
import {
  isSpeechRecognitionSupported,
  startLiveCaptionSession,
  type LiveCaptionSession,
} from "@/services/meetingCaptionService";
import {
  buildWebVttFromScript,
  formatTimestampLabel,
  parseMeetingScript,
  type CaptionLanguage,
} from "@/lib/transcriptVtt";
import { EmojiPickerPopover } from "@/components/chat/EmojiPickerPopover";
import type { MeetingTokenResponse, ProjectMeetingDto, TranscriptSegmentInput } from "@/types/meeting";

interface LiveMeetingRoomProps {
  projectId: number;
  meetingId: number;
  currentUserId: number;
  onLeave: () => void;
  onEndMeeting?: () => void;
}

interface InMeetingMessage {
  id: string;
  senderName: string;
  senderId: number;
  content: string;
  time: string;
  isSelf: boolean;
}

interface LiveCaptionLine {
  id: string;
  speakerName: string;
  language: string;
  text: string;
  isFinal: boolean;
  timestampSec: number;
}

interface ScriptEntryLine {
  id: string;
  timestampSec: number;
  timeLabel: string;
  speakerName: string;
  language: string;
  text: string;
}

interface ParticipantView {
  identity: string;
  name: string;
  isHost: boolean;
  isLocal: boolean;
  isSpeaking: boolean;
  isMuted: boolean;
  isCameraOff: boolean;
  avatarUrl?: string;
  track?: Track;
}

// ---------------------------------------------------------------------------
// Participant Video Tile Component (Real LiveKit Track / Direct WebCam Feed)
// ---------------------------------------------------------------------------
function ParticipantTile({
  view,
  room,
  blurStream,
  blurPreset = "off",
}: {
  view: ParticipantView;
  room: Room | null;
  blurStream?: MediaStream | null;
  blurPreset?: BlurPreset;
}) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const camera = view.isLocal
    ? room?.localParticipant.getTrackPublication(Track.Source.Camera)
    : room?.remoteParticipants.get(view.identity)?.getTrackPublication(Track.Source.Camera);
  const track = view.isCameraOff || (!view.isLocal && !camera?.isSubscribed) ? undefined : camera?.track;
  const processed = !view.isCameraOff && view.isLocal && blurPreset !== "off" ? blurStream : null;
  const hasVideoStream = Boolean(processed || track);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (processed) {
      video.srcObject = processed;
      void video.play().catch(() => undefined);
      return () => { video.srcObject = null; };
    }
    if (!track) return;
    track.attach(video);
    return () => { track.detach(video); };
  }, [processed, track]);

  return (
    <div
      className={`relative bg-[#1A1A1A] border rounded-xl overflow-hidden aspect-video flex flex-col items-center justify-center transition-all duration-200 shadow-xl ${
        view.isSpeaking
          ? "border-[#5B5FC7] ring-2 ring-[#5B5FC7]/70 shadow-[#5B5FC7]/20"
          : "border-white/10 hover:border-white/20"
      }`}
      data-testid={`participant-tile-${view.identity}`}
    >
      {/* Video or Avatar Placeholder */}
      {!view.isCameraOff ? (
        <div className="w-full h-full relative overflow-hidden bg-[#141414] flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover transition-opacity duration-300 ${
              hasVideoStream ? "opacity-100" : "opacity-0"
            }`}
          />
          {!hasVideoStream && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#1F1F1F]">
              <Avatar className="w-20 h-20 sm:w-28 sm:h-28 border-2 border-[#5B5FC7]/50 shadow-2xl">
                <AvatarFallback className="bg-[#3D3E66] text-white font-bold text-2xl sm:text-3xl">
                  {view.name.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="mt-2.5 text-xs text-zinc-300 font-medium flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#5B5FC7] animate-pulse"></span>
                HD Camera Active
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-[#242424]">
          <Avatar className="w-20 h-20 sm:w-28 sm:h-28 border border-white/15 shadow-2xl">
            <AvatarFallback className="bg-[#383838] text-zinc-100 font-bold text-2xl sm:text-3xl">
              {view.name.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span className="mt-2 text-xs text-zinc-400 font-medium">Camera đã tắt</span>
        </div>
      )}

      {/* Badges Overlay */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none z-10">
        <div className="flex items-center gap-1.5 bg-black/65 backdrop-blur-md px-2.5 py-1 rounded-md text-xs font-medium text-white border border-white/10 shadow-sm">
          {view.isHost && (
            <Badge variant="outline" className="bg-amber-500/20 text-amber-300 border-amber-400/40 px-1 py-0 text-[10px] font-normal">
              Host
            </Badge>
          )}
          <span className="truncate max-w-[120px] sm:max-w-[180px]">{view.name}</span>
          {view.isLocal && blurPreset !== "off" && (
            <Badge
              variant="outline"
              className="bg-[#5B5FC7]/25 text-[#C5C8FF] border-[#5B5FC7]/50 px-1.5 py-0 text-[10px] gap-1 font-medium pointer-events-auto"
              data-testid="blur-active-badge"
            >
              <Sparkles className="w-2.5 h-2.5 text-[#9CA2FF]" />
              <span>
                {blurPreset === "slight"
                  ? t("meetings.blur_slight_label", { defaultValue: "Mờ nhẹ" })
                  : blurPreset === "deep"
                  ? t("meetings.blur_deep_label", { defaultValue: "Mờ sâu" })
                  : t("meetings.blur_standard_label", { defaultValue: "Mờ nền" })}
              </span>
            </Badge>
          )}
        </div>

        <div className="bg-black/65 backdrop-blur-md p-1.5 rounded-md border border-white/10 shadow-sm">
          {view.isMuted ? (
            <MicOff className="w-3.5 h-3.5 text-[#F47B7B]" />
          ) : (
            <Mic className="w-3.5 h-3.5 text-emerald-400" />
          )}
        </div>
      </div>

      {/* Speaking indicator label */}
      {view.isSpeaking && (
        <div className="absolute top-2.5 left-2.5 bg-[#5B5FC7] text-white text-[10px] px-2 py-0.5 rounded font-semibold tracking-wide uppercase shadow-sm z-10">
          {t("meetings.speaking", { defaultValue: "Đang nói" })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Screen Share Viewer Component
// ---------------------------------------------------------------------------
function ScreenShareViewer({
  room,
  stream,
}: {
  room: Room | null;
  stream: MediaStream | null;
}) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);

  const remoteTrack = [...(room?.remoteParticipants.values() ?? [])]
    .map((participant) => participant.getTrackPublication(Track.Source.ScreenShare))
    .find((publication) => publication?.isSubscribed && publication.track)?.track;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (stream) {
      video.srcObject = stream;
      void video.play().catch(() => undefined);
      return () => { video.srcObject = null; };
    }
    if (!remoteTrack) return;
    remoteTrack.attach(video);
    return () => { remoteTrack.detach(video); };
  }, [stream, remoteTrack]);

  return (
    <div className="w-full h-full min-h-[320px] max-h-[720px] bg-[#141414] rounded-xl overflow-hidden border border-[#5B5FC7]/40 shadow-2xl relative flex items-center justify-center" data-testid="screen-share-viewer">
      <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-contain" />
      <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-md text-xs font-semibold text-[#C5C8FF] border border-white/10 shadow-md flex items-center gap-2">
        <ScreenShare className="w-4 h-4 text-[#7F85F5] animate-pulse" />
        <span>{t("meetings.screen_share_live", { defaultValue: "Màn hình đang chia sẻ (Live HD)" })}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main LiveMeetingRoom Component
// ---------------------------------------------------------------------------
export function LiveMeetingRoom({
  projectId,
  meetingId,
  currentUserId,
  onLeave,
  onEndMeeting,
}: LiveMeetingRoomProps) {
  const { t, i18n } = useTranslation();
  const confirm = useConfirm();
  const [tokenData, setTokenData] = useState<MeetingTokenResponse | null>(null);
  const [meeting, setMeeting] = useState<ProjectMeetingDto | null>(null);
  const [connectionState, setConnectionState] = useState<"connecting" | "connected" | "disconnected" | "error">("connecting");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Audio / Video / Screen controls
  const [isMicOn, setIsMicOn] = useState(true);
  const [isCamOn, setIsCamOn] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);

  // Background blur controls
  const [blurPreset, setBlurPreset] = useState<BlurPreset>("off");
  const [blurStream, setBlurStream] = useState<MediaStream | null>(null);
  const [isBlurMenuOpen, setIsBlurMenuOpen] = useState(false);
  const rawWebcamStreamRef = useRef<MediaStream | null>(null);

  // Cloud Egress + Tier 3 fallback browser recording controls
  const [isRecording, setIsRecording] = useState(false);
  const [recordingMode, setRecordingMode] = useState<"none" | "cloud" | "fallback">("none");
  const [isRecordingBusy, setIsRecordingBusy] = useState(false);
  const [isUploadingFallback, setIsUploadingFallback] = useState(false);
  const captureRef = useRef<ReturnType<typeof startMeetingCapture> | null>(null);
  const leavingRef = useRef(false);
  const retryingRef = useRef(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const mountedRef = useRef(true);
  const ownerContextRef = useRef({ userId: currentUserId, projectId, meetingId });
  ownerContextRef.current = { userId: currentUserId, projectId, meetingId };
  const isSameOwnerSession = (
    generation: number,
    owner: { userId: number; projectId: number; meetingId: number }
  ) =>
    mountedRef.current
    && getSessionGeneration() === generation
    && ownerContextRef.current.userId === owner.userId
    && ownerContextRef.current.projectId === owner.projectId
    && ownerContextRef.current.meetingId === owner.meetingId;
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [temporaryRecording, setTemporaryRecording] = useState<MeetingRecordingRecord>();
  const temporaryRecordingRef = useRef<MeetingRecordingRecord | undefined>(undefined);
  const rememberTemporaryRecording = (record: MeetingRecordingRecord | undefined) => {
    temporaryRecordingRef.current = record;
    setTemporaryRecording(record);
  };
  const fallbackCompletionRef = useRef<{
    persistPromise: Promise<boolean>;
    uploadPromise: Promise<void>;
    abortUpload: () => void;
    resolvePersist: (durable: boolean) => void;
    resolveUpload: () => void;
  } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const existing = temporaryRecordingRef.current;
    if (
      existing
      && (existing.userId !== currentUserId || existing.projectId !== projectId || existing.meetingId !== meetingId)
    ) {
      rememberTemporaryRecording(undefined);
    }
  }, [currentUserId, projectId, meetingId]);

  // Drawers
  const [isParticipantsOpen, setIsParticipantsOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isScriptOpen, setIsScriptOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Live CC & Video Script (Vietnamese / English)
  const speechSupported = isSpeechRecognitionSupported();
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [speechLang, setSpeechLang] = useState<CaptionLanguage>(() =>
    i18n.language?.startsWith("en") ? "en-US" : "vi-VN"
  );
  const [liveCaptions, setLiveCaptions] = useState<LiveCaptionLine[]>([]);
  const [scriptEntries, setScriptEntries] = useState<ScriptEntryLine[]>([]);
  const [scriptSearch, setScriptSearch] = useState("");
  const [isSavingScript, setIsSavingScript] = useState(false);
  const captionSessionRef = useRef<LiveCaptionSession | null>(null);
  const pendingTranscriptBufferRef = useRef<TranscriptSegmentInput[]>([]);
  const scriptBottomRef = useRef<HTMLDivElement>(null);

  // Meeting duration timer
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const elapsedSecondsRef = useRef(0);
  elapsedSecondsRef.current = elapsedSeconds;

  // Chat
  const [messages, setMessages] = useState<InMeetingMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Participants views
  const [views, setViews] = useState<ParticipantView[]>([]);

  // LiveKit Room instance ref
  const roomRef = useRef<Room | null>(null);
  const tokenDataRef = useRef<MeetingTokenResponse | null>(null);

  const updateParticipantViews = useEffectEvent((room: Room, currentToken: MeetingTokenResponse) => {
    const list: ParticipantView[] = [];

    // Local participant
    const local = room.localParticipant;
    const identity = currentToken?.identity || local.identity || "user_local";
    const displayName = currentToken?.participantName || local.name || "Bạn";

    list.push({
      identity,
      name: displayName + " (Bạn)",
      isHost: currentToken?.isHost ?? false,
      isLocal: true,
      isSpeaking: local.isSpeaking,
      isMuted: !local.isMicrophoneEnabled,
      isCameraOff: !local.isCameraEnabled,
    });

    // Remote participants
    room.remoteParticipants.forEach((p) => {
      list.push({
        identity: p.identity,
        name: p.name || p.identity,
        isHost: false,
        isLocal: false,
        isSpeaking: p.isSpeaking,
        isMuted: !p.isMicrophoneEnabled,
        isCameraOff: !p.isCameraEnabled,
      });
    });

    setViews(list);
  });

  const notifyRoomEnded = useEffectEvent(() => {
    if (!temporaryRecordingRef.current) (onEndMeeting ?? onLeave)();
  });

  useEffect(() => {
    let active = true;
    let joinedRoom: Room | undefined;
    const generation = getSessionGeneration();
    const isCurrentRoom = () => active && generation === getSessionGeneration() && roomRef.current === joinedRoom;
    async function confirmSession(room: Room) {
      const sid = room.localParticipant.sid;
      if (!sid) throw new Error("LiveKit did not establish a participant session");
      for (let attempt = 0; attempt < 3 && isCurrentRoom(); attempt += 1) {
        try {
          await meetingService.confirmAttendance(projectId, meetingId, sid);
          return;
        } catch (error) {
          if (attempt === 2) throw error;
          await new Promise((resolve) => setTimeout(resolve, 350));
        }
      }
    }

    async function init() {
      if (!active || generation !== getSessionGeneration()) return;
      leavingRef.current = false;
      setConnectionState("connecting");
      setErrorMessage(null);
      setIsRecordingBusy(false);
      if (!fallbackCompletionRef.current) setIsUploadingFallback(false);
      const pendingExport = temporaryRecordingRef.current;
      if (
        pendingExport
        && (pendingExport.userId !== currentUserId
          || pendingExport.projectId !== projectId
          || pendingExport.meetingId !== meetingId)
      ) {
        rememberTemporaryRecording(undefined);
      }
      setViews([]);
      setScreenStream(null);
      setIsScreenSharing(false);
      setTokenData(null);
      tokenDataRef.current = null;
      try {
        const res = await meetingService.joinMeeting(projectId, meetingId);
        if (!active || generation !== getSessionGeneration()) return;
        if (!res?.token || res.token.startsWith("mock-") || !res.livekitUrl) {
          throw new Error("LIVEKIT_UNAVAILABLE");
        }
        setTokenData(res);
        tokenDataRef.current = res;
        setMeeting(res.meeting);
        if (res.meeting.status === "ENDED" || res.meeting.status === "ENDING") throw new Error("LIVEKIT_UNAVAILABLE");
        const cloudActive = res.meeting.recordingStatus === "STARTING" || res.meeting.recordingStatus === "RECORDING";
        setIsRecording(cloudActive);
        setRecordingMode(cloudActive ? "cloud" : "none");

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
          videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
          publishDefaults: {
            screenShareEncoding: { maxBitrate: 3_000_000, maxFramerate: 30 },
            screenShareSimulcastLayers: [],
          },
        });
        joinedRoom = room;
        roomRef.current = room;
        const refresh = () => { if (isCurrentRoom()) updateParticipantViews(room, res); };

        room.on(RoomEvent.TrackSubscribed, refresh);
        room.on(RoomEvent.TrackUnsubscribed, refresh);
        room.on(RoomEvent.TrackMuted, refresh);
        room.on(RoomEvent.TrackUnmuted, refresh);
        room.on(RoomEvent.ParticipantConnected, refresh);
        room.on(RoomEvent.ParticipantDisconnected, refresh);
        room.on(RoomEvent.Reconnecting, () => {
          if (isCurrentRoom()) setConnectionState("connecting");
        });
        room.on(RoomEvent.Reconnected, () => {
          void confirmSession(room).then(() => {
            if (isCurrentRoom() && room.state === "connected") {
              setConnectionState("connected");
              refresh();
            }
          }).catch(() => { if (isCurrentRoom()) void room.disconnect(); });
        });
        room.on(RoomEvent.Disconnected, () => {
          if (!isCurrentRoom()) return;
          const saved = flushFallbackRecordingBeforeExit();
          setConnectionState("disconnected");
          void meetingService.getMeetingById(projectId, meetingId).then(async (latest) => {
            if (latest.status === "ENDED" || latest.status === "ENDING") {
              await saved;
              if (isCurrentRoom() && !leavingRef.current) notifyRoomEnded();
            }
          }).catch(() => undefined);
        });
        room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
          if (!isCurrentRoom()) return;
          const activeSpeakers = new Set(speakers.map((speaker) => speaker.identity));
          setViews((previous) => previous.map((view) => ({ ...view, isSpeaking: activeSpeakers.has(view.identity) })));
        });
        room.on(RoomEvent.DataReceived, (payload, participant) => {
          if (!isCurrentRoom()) return;
          try {
            const message = JSON.parse(new TextDecoder().decode(payload));
            if (message.type === "chat" && typeof message.content === "string") {
              setMessages((previous) => [...previous, {
                id: message.id || crypto.randomUUID(),
                senderName: participant?.name || participant?.identity || "Participant",
                senderId: message.senderId || 0,
                content: message.content,
                time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                isSelf: false,
              }]);
            } else if (message.type === "caption" && typeof message.text === "string") {
              const segId = String(message.id || crypto.randomUUID());
              const speakerName = String(
                message.speakerName || participant?.name || participant?.identity || "Participant"
              );
              const langLabel = String(message.language || "VI").toUpperCase().startsWith("EN") ? "EN" : "VI";
              const timestampSec = typeof message.timestampSec === "number" ? message.timestampSec : elapsedSecondsRef.current;
              const isFinal = Boolean(message.isFinal);
              const captionText = message.text.trim();
              if (!captionText) return;

              setLiveCaptions((prev) => {
                const idx = prev.findIndex((item) => item.id === segId);
                const updatedItem: LiveCaptionLine = {
                  id: segId,
                  speakerName,
                  language: langLabel,
                  text: captionText,
                  isFinal,
                  timestampSec,
                };
                if (idx >= 0) {
                  const copy = [...prev];
                  copy[idx] = updatedItem;
                  return copy;
                }
                return [...prev.slice(-3), updatedItem];
              });

              if (isFinal) {
                setScriptEntries((prev) => {
                  if (prev.some((entry) => entry.id === segId)) return prev;
                  return [
                    ...prev,
                    {
                      id: segId,
                      timestampSec,
                      timeLabel: formatTimestampLabel(timestampSec),
                      speakerName,
                      language: langLabel,
                      text: captionText,
                    },
                  ];
                });
              }
            }
          } catch {
            // Ignore incomplete or unsupported data messages.
          }
        });

        await room.connect(res.livekitUrl, res.token);
        if (!isCurrentRoom()) {
          await room.disconnect();
          return;
        }
        await confirmSession(room);
        if (!isCurrentRoom() || room.state !== "connected") return;
        setConnectionState("connected");
        setIsMicOn(room.localParticipant.isMicrophoneEnabled);
        setIsCamOn(room.localParticipant.isCameraEnabled);
        refresh();
        if (typeof meetingService.getTranscript === "function") {
          void meetingService.getTranscript(projectId, meetingId).then((resTranscript) => {
            if (!isCurrentRoom() || !resTranscript?.transcript) return;
            const parsed = parseMeetingScript(resTranscript.transcript);
            if (parsed.length > 0) {
              setScriptEntries(
                parsed.map((item) => ({
                  id: item.id,
                  timestampSec: item.timestampSec,
                  timeLabel: item.timeLabel,
                  speakerName: item.speaker,
                  language: item.language || "VI",
                  text: item.text,
                }))
              );
            }
          }).catch(() => undefined);
        }
        await Promise.allSettled([
          room.localParticipant.setMicrophoneEnabled(true),
          room.localParticipant.setCameraEnabled(true),
        ]);
        if (isCurrentRoom()) {
          setIsMicOn(room.localParticipant.isMicrophoneEnabled);
          setIsCamOn(room.localParticipant.isCameraEnabled);
          refresh();
        }
      } catch (error) {
        if (!active || generation !== getSessionGeneration()) return;
        if (roomRef.current === joinedRoom) roomRef.current = null;
        if (joinedRoom) void joinedRoom.disconnect();
        setErrorMessage(error instanceof Error ? error.message : null);
        setConnectionState("error");
      }
    }

    queueMicrotask(() => { void init(); });
    return () => {
      active = false;
      leavingRef.current = true;
      if (roomRef.current === joinedRoom) roomRef.current = null;
      void captureRef.current?.stop();
      if (joinedRoom) void joinedRoom.disconnect();
      captionSessionRef.current?.stop();
    captionSessionRef.current = null;
    videoBackgroundBlurService.stop();
      rawWebcamStreamRef.current?.getTracks().forEach((track) => track.stop());
      rawWebcamStreamRef.current = null;
    };
  }, [projectId, meetingId, currentUserId, connectionAttempt]);


  // Timer counter
  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const flushBufferedTranscript = async () => {
    const batch = pendingTranscriptBufferRef.current;
    if (batch.length === 0 || typeof meetingService.appendTranscript !== "function") {
      return;
    }
    pendingTranscriptBufferRef.current = [];
    const generation = getSessionGeneration();
    const owner = { ...ownerContextRef.current };
    try {
      await meetingService.appendTranscript(owner.projectId, owner.meetingId, { segments: batch });
    } catch {
      if (isSameOwnerSession(generation, owner)) {
        pendingTranscriptBufferRef.current = [...batch, ...pendingTranscriptBufferRef.current];
      }
    }
  };

  // Start / stop browser Web Speech live captions when CC + Mic are active
  useEffect(() => {
    captionSessionRef.current?.stop();
    captionSessionRef.current = null;

    if (connectionState !== "connected" || !captionsEnabled || !isMicOn || !speechSupported) {
      return;
    }

    const generation = getSessionGeneration();
    const owner = { ...ownerContextRef.current };
    const localName =
      tokenDataRef.current?.participantName ||
      roomRef.current?.localParticipant?.name ||
      "Bạn";

    const session = startLiveCaptionSession({
      language: speechLang,
      onSegment: ({ segmentId, text, isFinal, language }) => {
        if (!isSameOwnerSession(generation, owner)) return;
        const langShort = language.startsWith("en") ? "EN" : "VI";
        const timestampSec = elapsedSecondsRef.current;

        setLiveCaptions((prev) => {
          const idx = prev.findIndex((item) => item.id === segmentId);
          const nextItem: LiveCaptionLine = {
            id: segmentId,
            speakerName: localName,
            language: langShort,
            text,
            isFinal,
            timestampSec,
          };
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = nextItem;
            return copy;
          }
          return [...prev.slice(-3), nextItem];
        });

        if (isFinal) {
          setScriptEntries((prev) => {
            if (prev.some((entry) => entry.id === segmentId)) return prev;
            return [
              ...prev,
              {
                id: segmentId,
                timestampSec,
                timeLabel: formatTimestampLabel(timestampSec),
                speakerName: localName,
                language: langShort,
                text,
              },
            ];
          });
          pendingTranscriptBufferRef.current.push({
            timestampSec,
            speakerName: localName,
            language: langShort,
            text,
          });
        }

        if (roomRef.current?.localParticipant) {
          try {
            const payload = new TextEncoder().encode(
              JSON.stringify({
                type: "caption",
                id: segmentId,
                speakerName: localName,
                language: langShort,
                text,
                isFinal,
                timestampSec,
              })
            );
            roomRef.current.localParticipant.publishData(payload, { reliable: true });
          } catch {
            // Non-fatal LiveKit data publish error.
          }
        }
      },
      onError: (code) => {
        if (!isSameOwnerSession(generation, owner)) return;
        if (code === "not-allowed" || code === "service-not-allowed") {
          toast.warning(
            t("meetings.cc_mic_permission_denied", {
              defaultValue: "Trình duyệt chặn quyền micro cho phụ đề trực tiếp (Live CC).",
            })
          );
        }
      },
    });

    captionSessionRef.current = session;
    return () => {
      session?.stop();
      if (captionSessionRef.current === session) {
        captionSessionRef.current = null;
      }
    };
  }, [connectionState, captionsEnabled, isMicOn, speechSupported, speechLang, t]);

  const flushTranscriptOnInterval = useEffectEvent(flushBufferedTranscript);

  // Flush finalized Live CC segments periodically to meeting transcript
  useEffect(() => {
    if (connectionState !== "connected") return;
    const timer = setInterval(() => {
      void flushTranscriptOnInterval();
    }, 10_000);
    return () => clearInterval(timer);
  }, [connectionState]);

  const handleToggleCaptions = () => {
    setCaptionsEnabled((prev) => !prev);
  };

  const handleChangeSpeechLang = (nextLang: CaptionLanguage) => {
    setSpeechLang(nextLang);
    captionSessionRef.current?.setLanguage(nextLang);
  };

  const buildFullScriptText = () =>
    scriptEntries
      .map((entry) => `[${entry.timeLabel}] ${entry.speakerName} (${entry.language}): ${entry.text}`)
      .join("\n");

  const handleCopyScript = async () => {
    const content = buildFullScriptText();
    if (!content) return;
    await navigator.clipboard.writeText(content);
    toast.success(t("meetings.script_copied", { defaultValue: "Đã chép kịch bản cuộc họp" }));
  };

  const handleDownloadScriptVtt = () => {
    const vtt = buildWebVttFromScript(buildFullScriptText());
    const blob = new Blob([vtt], { type: "text/vtt;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `meeting_${meetingId}_subtitles.vtt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleManualSaveScript = async () => {
    if (isSavingScript) return;
    setIsSavingScript(true);
    try {
      await flushBufferedTranscript();
      const text = buildFullScriptText();
      if (text && typeof meetingService.updateTranscript === "function") {
        await meetingService.updateTranscript(projectId, meetingId, { transcript: text });
      }
      toast.success(t("meetings.script_saved", { defaultValue: "Đã lưu kịch bản cuộc họp lên máy chủ" }));
    } catch {
      toast.error(t("meetings.script_save_failed", { defaultValue: "Không thể lưu kịch bản lúc này" }));
    } finally {
      setIsSavingScript(false);
    }
  };

  // Warn user before closing tab while Tier 3 local fallback recording or B2 upload is in progress
  useEffect(() => {
    const protectTab = (recordingMode === "fallback" && isRecording) || isUploadingFallback || Boolean(temporaryRecording);
    if (!protectTab) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [recordingMode, isRecording, isUploadingFallback, temporaryRecording]);

  // Periodically sync server-side Cloud Egress status so all participants see live REC / PROCESSING state
  useEffect(() => {
    if (connectionState !== "connected" || typeof meetingService.getMeetingById !== "function") return;
    let active = true;
    const generation = getSessionGeneration();
    const current = () => active && generation === getSessionGeneration();
    const interval = setInterval(async () => {
      if (!current()) return;
      try {
        const latest = await meetingService.getMeetingById(projectId, meetingId);
        if (!current() || !latest) return;
        setMeeting(latest);
        if (latest.status === "ENDED" || latest.status === "ENDING") {
          await flushFallbackRecordingBeforeExit();
          if (current() && !leavingRef.current) notifyRoomEnded();
          return;
        }
        if (recordingMode === "fallback") return;
        const cloudActive = latest.recordingStatus === "STARTING" || latest.recordingStatus === "RECORDING";
        setIsRecording(cloudActive);
        setRecordingMode(cloudActive ? "cloud" : "none");
      } catch {
        // Non-fatal background refresh
      }
    }, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [connectionState, projectId, meetingId, recordingMode]);

  // Format timer
  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const cleanupRoom = () => {
    captionSessionRef.current?.stop();
    captionSessionRef.current = null;
    videoBackgroundBlurService.stop();
    if (rawWebcamStreamRef.current) {
      rawWebcamStreamRef.current.getTracks().forEach((t) => t.stop());
      rawWebcamStreamRef.current = null;
    }
    setBlurStream(null);
    setBlurPreset("off");

    void captureRef.current?.stop();
    if (screenStream) {
      screenStream.getTracks().forEach((t) => t.stop());
      setScreenStream(null);
    }
    if (roomRef.current) {
      try {
        roomRef.current.disconnect();
      } catch (e) {
        console.warn("Error disconnecting room", e);
      }
      roomRef.current = null;
    }
  };

  // Toggle Microphone
  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      if (isMicOn) captureRef.current?.setMicEnabled(false);
      await room.localParticipant.setMicrophoneEnabled(!isMicOn);
    } catch {
      toast.warning(t("meetings.mic_change_failed", { defaultValue: "Không đổi được trạng thái mic." }));
    } finally {
      const enabled = room.localParticipant.isMicrophoneEnabled;
      captureRef.current?.setMicEnabled(enabled);
      setIsMicOn(enabled);
      setViews((previous) => previous.map((view) => view.isLocal
        ? { ...view, isMuted: !room.localParticipant.isMicrophoneEnabled, isCameraOff: !room.localParticipant.isCameraEnabled }
        : view));
    }
  };

  const toggleCam = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setCameraEnabled(!isCamOn);
    } catch {
      toast.warning(t("meetings.camera_change_failed", { defaultValue: "Không đổi được trạng thái camera." }));
    } finally {
      setIsCamOn(room.localParticipant.isCameraEnabled);
      setViews((previous) => previous.map((view) => view.isLocal
        ? { ...view, isMuted: !room.localParticipant.isMicrophoneEnabled, isCameraOff: !room.localParticipant.isCameraEnabled }
        : view));
    }
  };

  // Background blur management
  const applyBlurPreset = async (preset: BlurPreset) => {
    setIsBlurMenuOpen(false);
    if (preset === "off") {
      try {
        const cameraTrack = rawWebcamStreamRef.current?.getVideoTracks()[0];
        const published = roomRef.current?.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
        if (cameraTrack && published && typeof published.replaceTrack === "function") {
          await published.replaceTrack(cameraTrack, true);
        }
      } catch (error) {
        console.warn("Unable to restore the unprocessed camera track:", error);
        toast.warning(t("meetings.blur_error", { defaultValue: "Không thể khởi tạo làm mờ nền" }));
        return;
      }
      captionSessionRef.current?.stop();
    captionSessionRef.current = null;
    videoBackgroundBlurService.stop();
      setBlurPreset("off");
      setBlurStream(null);
      toast.info(t("meetings.blur_disabled_toast", { defaultValue: "Đã tắt làm mờ nền" }));
      return;
    }

    try {
      // 1. Obtain raw webcam stream if not cached or active
      let sourceStream = rawWebcamStreamRef.current;
      if (!sourceStream || sourceStream.getTracks().every((t) => t.readyState === "ended")) {
        if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
          sourceStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
          rawWebcamStreamRef.current = sourceStream;
        }
      }

      if (!sourceStream) {
        // Fallback for headless / test environment
        const mockCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
        if (mockCanvas && typeof mockCanvas.captureStream === "function") {
          sourceStream = mockCanvas.captureStream(30);
          rawWebcamStreamRef.current = sourceStream;
        }
      }

      if (!sourceStream) {
        toast.warning(t("meetings.blur_no_camera", { defaultValue: "Không tìm thấy thiết bị camera để làm mờ nền" }));
        return;
      }

      const processed = await videoBackgroundBlurService.initialize(sourceStream, preset);
      setBlurPreset(preset);
      setBlurStream(processed);

      // Attempt swapping LiveKit track if available
      if (roomRef.current?.localParticipant) {
        const pub = roomRef.current.localParticipant.getTrackPublication(Track.Source.Camera);
        if (pub?.track && typeof pub.track.replaceTrack === "function") {
          const newVideoTrack = processed.getVideoTracks()[0];
          if (newVideoTrack) {
            try {
              await pub.track.replaceTrack(newVideoTrack, true);
            } catch (trackErr) {
              console.warn("LiveKit track replacement fallback:", trackErr);
            }
          }
        }
      }

      toast.success(t("meetings.blur_enabled_toast", { defaultValue: "Đã bật tính năng làm mờ nền" }));
    } catch (err) {
      console.warn("Error applying background blur:", err);
      toast.warning(t("meetings.blur_error", { defaultValue: "Không thể khởi tạo làm mờ nền" }));
    }
  };

  const toggleBlur = () => {
    if (blurPreset === "off") {
      applyBlurPreset("standard");
    } else {
      applyBlurPreset("off");
    }
  };

  const toggleScreenShare = async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      if (screenStream && captureRef.current) void captureRef.current.stop();
      const publication = await room.localParticipant.setScreenShareEnabled(!isScreenSharing, {
        audio: true,
        resolution: { width: 1920, height: 1080, frameRate: 30 },
        contentHint: "detail",
      });
      if (roomRef.current !== room) return;
      const video = publication?.track?.mediaStreamTrack;
      if (video && !isScreenSharing) {
        const audio = room.localParticipant.getTrackPublication(Track.Source.ScreenShareAudio)?.track?.mediaStreamTrack;
        setScreenStream(new MediaStream(audio ? [video, audio] : [video]));
        setIsScreenSharing(true);
        video.addEventListener("ended", () => {
          if (roomRef.current === room) {
            setScreenStream(null);
            setIsScreenSharing(false);
          }
        }, { once: true });
      } else {
        setIsScreenSharing(false);
        setScreenStream(null);
      }
    } catch {
      toast.warning(t("meetings.screen_sharing_failed", { defaultValue: "Không thể chia sẻ màn hình." }));
    }
  };

  const startFallbackBrowserRecording = async (): Promise<boolean> => {
    const room = roomRef.current;
    const generation = getSessionGeneration();
    const owner = { userId: currentUserId, projectId, meetingId };
    const current = () => roomRef.current === room && isSameOwnerSession(generation, owner);
    const sameOwner = () => isSameOwnerSession(generation, owner);
    if (!room || !currentUserId || captureRef.current || temporaryRecordingRef.current || typeof MediaRecorder === "undefined") return false;
    let source: MediaStream | undefined;
    let input: ReturnType<typeof createMeetingCapture> | undefined;
    try {
      source = screenStream ?? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      if (!current() || leavingRef.current) throw new Error("Meeting session changed");
      const mic = room.localParticipant.getTrackPublication(Track.Source.Microphone);
      input = createMeetingCapture(source, !screenStream, mic?.isMuted ? undefined : mic?.track?.mediaStreamTrack);
      await input.ready;
      if (input.coverage === "SCREEN_ONLY" && !await confirm({
        title: t("meetings.video_only_title", { defaultValue: "Ghi hình không âm thanh" }),
        message: t("meetings.video_only_confirm", { defaultValue: "Nguồn đang chọn không có âm thanh. Ghi chỉ hình ảnh, tối đa 5 phút?" }),
        confirmText: t("meetings.video_only_action", { defaultValue: "Chỉ ghi hình" }),
        cancelText: t("common.cancel", { defaultValue: "Hủy" }),
      })) {
        input.dispose();
        return false;
      }
      if (!current() || leavingRef.current) throw new Error("Meeting session changed");
      const draft: MeetingRecordingRecord = {
        userId: currentUserId, projectId, meetingId, recordingId: crypto.randomUUID(),
        recordedAt: new Date().toISOString(), title: meeting?.title || tokenData?.meeting.title || `#${meetingId}`,
        origin: "BROWSER", uploadTarget: "B2", coverage: input.coverage,
        mimeType: "video/webm", uploadState: "CAPTURING",
      };
      const capture = startMeetingCapture(input, draft, {
        onFinalizing: () => { if (sameOwner()) { setIsRecording(false); setIsUploadingFallback(true); } },
        onSizeWarning: () => { if (sameOwner()) toast.warning(t("meetings.recording_near_limit", { defaultValue: "Bản ghi sắp đạt giới hạn dung lượng." })); },
        onStorageError: () => { if (sameOwner()) toast.warning(t("meetings.recording_storage_warning", { defaultValue: "Thiết bị không lưu được dữ liệu bản ghi. Hãy giữ tab mở." })); },
      });
      captureRef.current = capture;
      let resolvePersist!: (durable: boolean) => void;
      let resolveUpload!: () => void;
      const uploadAbortController = new AbortController();
      const completion = {
        persistPromise: new Promise<boolean>((done) => { resolvePersist = done; }),
        uploadPromise: new Promise<void>((done) => { resolveUpload = done; }),
        abortUpload: () => uploadAbortController.abort(),
        resolvePersist: (durable: boolean) => resolvePersist(durable),
        resolveUpload: () => resolveUpload(),
      };
      fallbackCompletionRef.current = completion;
      void capture.finished.then(async ({ record, durable }) => {
        if (sameOwner()) { setIsRecording(false); setRecordingMode("none"); setIsUploadingFallback(true); }
        if (!record.blob?.size) {
          completion.resolvePersist(true);
          return;
        }
        // Preserve non-durable export path across disconnect/room replacement for the original owner session only.
        if (!durable && sameOwner()) rememberTemporaryRecording(record);
        // Release the R1 persistence barrier once capture finalization & local durability/export setup is complete.
        completion.resolvePersist(durable);
        // Unmount or account/session switch still persists the creator's bytes, but never uploads as another account.
        if (!sameOwner()) return;
        let currentRecord = record;
        try {
          const updated = await meetingService.uploadFallbackRecordingToB2(projectId, meetingId, record.blob, {
            fileName: `meeting_${meetingId}_fallback_${record.recordingId}.${record.mimeType.startsWith("video/mp4") ? "mp4" : "webm"}`,
            durationSeconds: Math.max(1, Math.round((record.durationMs || 1000) / 1000)),
            origin: record.origin,
            coverage: record.coverage,
            clientRecordingId: record.recordingId,
            pendingUpload: record.pendingUpload,
            onUploadReceipt: async (receipt) => {
              currentRecord = { ...currentRecord, pendingUpload: receipt };
              await meetingRecordingStore.save(currentRecord).catch(() => undefined);
            },
            signal: uploadAbortController.signal,
          });
          if (getSessionGeneration() !== generation) return;
          await meetingRecordingStore.save({
            ...currentRecord,
            uploadState: "READY",
            fileId: updated.completedRecordingFileId ?? updated.recordingFileId ?? undefined,
            pendingUpload: undefined,
          }).catch(() => undefined);
          if (!sameOwner()) return;
          rememberTemporaryRecording(undefined);
          setMeeting(updated);
          toast.success(t("meetings.fallback_upload_success", { defaultValue: "Đã tải bản ghi dự phòng lên Backblaze B2 thành công!" }));
        } catch {
          if (sameOwner()) toast.warning(t("meetings.recording_local_only", { defaultValue: "Bản ghi chưa được chia sẻ lên dự án." }));
        }
      }).catch(() => {
        completion.resolvePersist(true);
        if (sameOwner()) toast.error(t("meetings.recording_empty", { defaultValue: "Bản ghi không có dữ liệu video." }));
      }).finally(() => {
        if (captureRef.current === capture) captureRef.current = null;
        if (fallbackCompletionRef.current === completion) fallbackCompletionRef.current = null;
        if (sameOwner()) { setIsUploadingFallback(false); setIsRecording(false); setRecordingMode("none"); }
        completion.resolvePersist(true);
        completion.resolveUpload();
      });
      setIsRecording(true);
      setRecordingMode("fallback");
      toast.warning(t("meetings.recording_fallback_started", { defaultValue: "Đang ghi (chế độ dự phòng trên trình duyệt) — đừng đóng tab cho đến khi dừng ghi." }));
      return true;
    } catch {
      input?.dispose();
      if (!input && source && source !== screenStream) source.getTracks().forEach((track) => track.stop());
      return false;
    }
  };

  // Cloud Egress recording toggle with graceful degradation to Tier 3 browser fallback
  const handleToggleCloudRecording = async () => {
    if (isRecordingBusy || isUploadingFallback || leavingRef.current || connectionState !== "connected") return;
    const activeRoom = roomRef.current;
    const generation = getSessionGeneration();
    const current = () => activeRoom !== null && roomRef.current === activeRoom && generation === getSessionGeneration();
    if (!tokenData?.isHost) {
      toast.error(
        t("meetings.recording_host_only", {
          defaultValue: "Chỉ chủ phòng hoặc quản lý dự án mới có quyền ghi hình cuộc họp.",
        })
      );
      return;
    }
    setIsRecordingBusy(true);
    try {
      if (isRecording) {
        if (recordingMode === "fallback") {
          void captureRef.current?.stop();
          toast.info(
            t("meetings.fallback_stopping", {
              defaultValue: "Đã dừng ghi hình dự phòng. Đang tải video lên Backblaze B2...",
            })
          );
          return;
        }

        const updated = await meetingService.stopRecording(projectId, meetingId);
        if (!current()) return;
        if (updated) {
          setMeeting(updated);
        }
        setIsRecording(false);
        setRecordingMode("none");
        toast.success(
          t("meetings.recording_stopping", {
            defaultValue: "Đã dừng ghi hình đám mây. Video đang được xử lý và lưu tự động.",
          })
        );
      } else {
        try {
          const updated = await meetingService.startRecording(projectId, meetingId);
          if (!current()) return;
          if (updated) {
            setMeeting(updated);
          }
          setIsRecording(true);
          setRecordingMode("cloud");
          toast.info(
            t("meetings.recording_started_cloud", {
              defaultValue: "Đã bắt đầu ghi hình đám mây (LiveKit Egress)",
            })
          );
        } catch (cloudErrUnknown) {
      const cloudErr = cloudErrUnknown as AxiosError<{ message?: string }>;
          if (!current()) return;
          const status = cloudErr?.response?.status ?? cloudErr?.status;
          // Never fall back to local browser recording on authorization, conflict, or bad-request errors.
          if (status === 409) {
            if (typeof meetingService.getMeetingById === "function") {
              try {
                const latest = await meetingService.getMeetingById(projectId, meetingId);
                if (!current()) return;
                if (latest) {
                  setMeeting(latest);
                  const cloudActive =
                    latest.recordingStatus === "STARTING" || latest.recordingStatus === "RECORDING";
                  setIsRecording(cloudActive);
                  setRecordingMode(cloudActive ? "cloud" : "none");
                }
              } catch {
                // Keep existing state if refresh fails
              }
            }
            toast.info(
              cloudErr?.response?.data?.message ||
                t("meetings.recording_already_active", {
                  defaultValue: "Cuộc họp đang có bản ghi đám mây đang chạy hoặc đang xử lý.",
                })
            );
            return;
          }
          if (typeof status === "number" && status >= 400 && status < 500) {
            const msg =
              cloudErr?.response?.data?.message ||
              cloudErr?.message ||
              t("meetings.recording_toggle_error", {
                defaultValue: "Không thể bắt đầu ghi hình đám mây",
              });
            toast.error(msg);
            return;
          }

          console.warn("LiveKit Egress start failed, attempting Tier 3 browser fallback:", cloudErr);
          const startedFallback = await startFallbackBrowserRecording();
          if (!startedFallback) {
            const msg =
              cloudErr?.response?.data?.message ||
              cloudErr?.message ||
              t("meetings.recording_toggle_error", {
                defaultValue: "Không thể bắt đầu ghi hình đám mây hoặc chế độ dự phòng",
              });
            toast.error(msg);
          }
        }
      }
    } catch (errUnknown) {
      const err = errUnknown as AxiosError<{ message?: string }>;
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        t("meetings.recording_toggle_error", {
          defaultValue: "Không thể điều khiển ghi hình",
        });
      if (current()) toast.error(msg);
    } finally {
      if (current()) setIsRecordingBusy(false);
    }
  };

  const flushFallbackRecordingBeforeExit = async () => {
    const completion = fallbackCompletionRef.current;
    void captureRef.current?.stop();
    if (completion) {
      // R1 barrier: always wait for capture finalization & local durability/export setup before leaving or retrying.
      const durable = await completion.persistPromise;
      // F5 bounded wait: give fast uploads a short grace window to finish cleanly; if a durable clip's PUT stalls,
      // abort the hung upload cleanly (single-owner, zero duplicate background uploads) so Retry/Leave never freezes.
      let uploadSettled = false;
      const uploadDone = completion.uploadPromise.then(() => { uploadSettled = true; });
      const graceTimer = new Promise<void>((resolve) => setTimeout(resolve, 1_500));
      await Promise.race([uploadDone, graceTimer]);
      if (!uploadSettled) {
        if (durable) {
          completion.abortUpload();
          await Promise.race([uploadDone, new Promise<void>((resolve) => setTimeout(resolve, 500))]);
        } else if (temporaryRecordingRef.current) {
          // Non-durable clip still in memory: keep export UI visible and do NOT proceed with Retry/Leave.
          leavingRef.current = false;
          return false;
        }
      }
    }
    if (temporaryRecordingRef.current) {
      leavingRef.current = false;
      return false;
    }
    return true;
  };

  const handleRetry = async () => {
    if (retryingRef.current || leavingRef.current || temporaryRecordingRef.current) return;
    retryingRef.current = true;
    setIsRetrying(true);
    const generation = getSessionGeneration();
    const owner = { ...ownerContextRef.current };
    try {
      const ready = await flushFallbackRecordingBeforeExit();
      if (!ready || leavingRef.current || !isSameOwnerSession(generation, owner)) return;
      setConnectionAttempt((attempt) => attempt + 1);
    } finally {
      retryingRef.current = false;
      if (mountedRef.current) setIsRetrying(false);
    }
  };

  // Leave Meeting
  const handleLeave = async () => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    const generation = getSessionGeneration();
    await flushBufferedTranscript().catch(() => undefined);
    if (!await flushFallbackRecordingBeforeExit() || generation !== getSessionGeneration()) return;
    try {
      const sid = roomRef.current?.localParticipant.sid;
      if (sid) await meetingService.leaveMeeting(projectId, meetingId, sid);
    } catch (e) {
      console.warn("Leave meeting error", e);
    }
    cleanupRoom();
    onLeave();
  };

  // End Meeting for all (Host)
  const handleEndMeeting = async () => {
    const isConfirmed = await confirm({
      title: t("meetings.end_meeting_confirm_title", { defaultValue: "Kết thúc cuộc họp" }),
      message: t("meetings.end_meeting_confirm_desc", { defaultValue: "Bạn có chắc chắn muốn kết thúc cuộc họp này cho tất cả thành viên?" }),
      confirmText: t("meetings.end_meeting_for_all", { defaultValue: "Kết thúc tất cả" }),
      cancelText: t("meetings.cancel", { defaultValue: "Hủy" }),
      variant: "destructive",
    });

    if (isConfirmed && !leavingRef.current) {
      leavingRef.current = true;
      const generation = getSessionGeneration();
      await flushBufferedTranscript().catch(() => undefined);
      if (!await flushFallbackRecordingBeforeExit() || generation !== getSessionGeneration()) return;
      try {
        const result = await meetingService.endMeeting(projectId, meetingId);
        if (generation !== getSessionGeneration()) return;
        if (result.status === "ENDED") toast.success(t("meetings.end_meeting_success", { defaultValue: "Cuộc họp đã kết thúc" }));
        else if (result.status === "ENDING") toast.info(t("meetings.meeting_closing", { defaultValue: "Đang chờ máy chủ đóng phòng họp." }));
        else throw new Error("Meeting closure was not accepted");
      } catch {
        leavingRef.current = false;
        toast.error(t("meetings.end_meeting_failed", { defaultValue: "Chưa thể yêu cầu kết thúc cuộc họp. Hãy thử lại." }));
        return;
      }
      cleanupRoom();
      if (onEndMeeting) {
        onEndMeeting();
      } else {
        onLeave();
      }
    }
  };

  // Copy meeting invite link
  const copyInviteLink = () => {
    const link = `${window.location.origin}/projects/${projectId}/meetings?join=${meetingId}`;
    navigator.clipboard.writeText(link).then(() => {
      setCopiedLink(true);
      toast.success(t("meetings.copy_link_success", { defaultValue: "Đã sao chép liên kết cuộc họp" }));
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  // Send in-meeting chat message
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const newMsg: InMeetingMessage = {
      id: "msg-" + Date.now(),
      senderName: tokenData?.participantName || t("meetings.you_badge", { defaultValue: "Bạn" }),
      senderId: currentUserId,
      content: chatInput.trim(),
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      isSelf: true,
    };

    setMessages((prev) => [...prev, newMsg]);
    setChatInput("");

    // Broadcast over LiveKit Data Channel
    if (roomRef.current?.localParticipant) {
      try {
        const payload = new TextEncoder().encode(
          JSON.stringify({
            type: "chat",
            id: newMsg.id,
            senderId: currentUserId,
            content: newMsg.content,
          })
        );
        roomRef.current.localParticipant.publishData(payload, { reliable: true });
      } catch (err) {
        console.warn("Failed to publish chat data", err);
      }
    }

    setTimeout(() => {
      chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 100);
  };

  const recoveryNotice = temporaryRecording && (
    <div className="flex flex-wrap items-center gap-2 px-5 pt-2 text-sm" role="alert">
      <p>{t("meetings.export_before_leaving", { defaultValue: "Thiết bị chưa lưu được bản ghi. Hãy tải video xuống trước khi rời phòng." })}</p>
      <Button size="sm" onClick={() => {
        if (!temporaryRecording.blob) return;
        const url = URL.createObjectURL(temporaryRecording.blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = recordingFilename(temporaryRecording);
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        rememberTemporaryRecording(undefined);
      }}>{t("meetings.download_recording", { defaultValue: "Tải video" })}</Button>
      <Button size="sm" variant="ghost" onClick={async () => {
        if (!await confirm({
          title: t("meetings.discard_recording", { defaultValue: "Bỏ bản ghi trên thiết bị" }),
          message: t("meetings.discard_unsaved_recording", { defaultValue: "Bản ghi này đang được giữ trong tab và sẽ mất khi bỏ." }),
          confirmText: t("meetings.discard_recording_action", { defaultValue: "Bỏ bản ghi" }),
          variant: "destructive",
        })) return;
        rememberTemporaryRecording(undefined);
      }}>{t("meetings.discard_recording_action", { defaultValue: "Bỏ bản ghi" })}</Button>
    </div>
  );

  if (connectionState !== "connected") {
    return (
      <div
        className="dark flex flex-col items-center justify-center min-h-[560px] h-[calc(100vh-140px)] p-6 text-center bg-[#1F1F1F] text-zinc-100 rounded-xl border border-[#2E2E2E] shadow-2xl relative"
        data-testid={connectionState === "connecting" ? "meeting-connecting" : "meeting-connection-error"}
      >
        {connectionState === "connecting" ? (
          <div className="relative mb-6 flex items-center justify-center">
            <span className="absolute w-36 h-36 rounded-full bg-[#5B5FC7]/20 animate-ping" />
            <Avatar className="w-28 h-28 border-2 border-[#5B5FC7]/60 shadow-2xl relative z-10">
              <AvatarFallback className="bg-[#3D3E66] text-white text-3xl font-bold">
                {(meeting?.title || tokenData?.participantName || "TP").slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          </div>
        ) : (
          <div className="w-20 h-20 rounded-full bg-[#C4314B]/15 text-[#F47B7B] flex items-center justify-center mb-5 border border-[#C4314B]/30">
            <PhoneOff className="w-9 h-9" />
          </div>
        )}
        <h3 className="text-xl font-semibold mb-2 text-white">
          {connectionState === "connecting"
            ? t("meetings.connecting_room", { defaultValue: "Đang kết nối phòng họp…" })
            : t("meetings.error_cannot_join", { defaultValue: "Không thể tham gia cuộc họp" })}
        </h3>
        {recoveryNotice}
        {connectionState !== "connecting" && (
          <>
            <p className="text-zinc-400 max-w-md mb-6 text-sm">{errorMessage === "LIVEKIT_UNAVAILABLE"
              ? t("meetings.media_unavailable", { defaultValue: "Dịch vụ họp trực tuyến hiện không khả dụng." })
              : errorMessage || t("meetings.connection_lost", { defaultValue: "Kết nối phòng họp đã dừng." })}</p>
            <Button disabled={Boolean(temporaryRecording) || isRetrying} onClick={() => void handleRetry()} className="mb-3 bg-[#5B5FC7] hover:bg-[#4F52B2] text-white">
              {t("common.retry", { defaultValue: "Thử lại" })}
            </Button>
          </>
        )}
        <Button disabled={Boolean(temporaryRecording)} onClick={() => void handleLeave()} variant="outline" className="border-white/20 bg-white/5 text-zinc-100 hover:bg-white/10 hover:text-white" data-testid="back-to-meetings-btn">
          {t("meetings.back_to_meetings", { defaultValue: "Quay lại danh sách cuộc họp" })}
        </Button>
      </div>
    );
  }

  const hasRemoteScreen = [...(roomRef.current?.remoteParticipants.values() ?? [])]
    .some((participant) => {
      const publication = participant.getTrackPublication(Track.Source.ScreenShare);
      return Boolean(publication?.isSubscribed && publication.track);
    });
  const isTwoOrFewerNoScreen = !(isScreenSharing || hasRemoteScreen) && views.length <= 2;

  return (
    <div className="dark flex flex-col h-[calc(100vh-140px)] min-h-[600px] w-full bg-[#1F1F1F] text-zinc-100 rounded-xl overflow-hidden border border-[#2E2E2E] shadow-2xl relative" data-testid="live-meeting-room">
      {recoveryNotice}
      {roomRef.current && <RemoteAudioRenderer room={roomRef.current} />}
      {/* 1. MS Teams Top Control Bar (NO overflow-x-auto so blur dropdown is never clipped) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2 bg-[#141414] border-b border-[#2E2E2E] z-30 shadow-md relative">
        {/* Left: status dot, title, timer, recording badges, copy link */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-2.5 w-2.5 relative shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
            </span>
            <h2 className="font-semibold text-sm sm:text-base text-white truncate max-w-[160px] sm:max-w-[260px]" data-testid="meeting-title">
              {meeting?.title || tokenData?.meeting?.title || tokenDataRef.current?.meeting?.title || t("meetings.title", { defaultValue: "Cuộc họp trực tuyến" })}
            </h2>
          </div>
          <Badge variant="outline" className="bg-white/5 text-zinc-200 border-white/10 text-xs gap-1 font-mono shrink-0" data-testid="meeting-timer">
            {formatTime(elapsedSeconds)}
          </Badge>
          {recordingMode === "fallback" && isRecording ? (
            <Badge
              variant="outline"
              className="bg-amber-500/20 text-amber-300 border-amber-500/40 text-xs gap-1.5 font-medium"
              title={t("meetings.recording_fallback_tooltip", {
                defaultValue: "Ghi hình cục bộ trên trình duyệt — đóng tab sẽ mất dữ liệu chưa tải lên.",
              })}
              data-testid="meeting-fallback-recording-badge"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
              {t("meetings.recording_fallback_badge", { defaultValue: "Đang ghi (chế độ dự phòng)" })}
            </Badge>
          ) : (
            (isRecording ||
              meeting?.recordingStatus === "STARTING" ||
              meeting?.recordingStatus === "RECORDING") && (
              <Badge
                variant="outline"
                className="bg-red-500/15 text-red-400 border-red-500/40 text-xs gap-1 font-medium"
                data-testid="meeting-recording-badge"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
                REC
              </Badge>
            )
          )}
          {isUploadingFallback && (
            <Badge
              variant="outline"
              className="bg-sky-500/20 text-sky-300 border-sky-500/40 text-xs gap-1 font-medium"
              data-testid="meeting-fallback-uploading-badge"
            >
              {t("meetings.recording_uploading_b2", { defaultValue: "Đang tải bản ghi lên B2..." })}
            </Badge>
          )}
          {meeting?.recordingStatus === "PROCESSING" && (
            <Badge
              variant="outline"
              className="bg-amber-500/15 text-amber-300 border-amber-500/40 text-xs gap-1 font-medium"
              data-testid="meeting-recording-processing-badge"
            >
              {t("meetings.recording_processing", { defaultValue: "Đang xử lý bản ghi..." })}
            </Badge>
          )}
          {meeting?.backupStorageUsed && (
            <Badge
              variant="outline"
              className="bg-amber-500/20 text-amber-300 border-amber-500/40 text-xs gap-1 font-medium"
              data-testid="meeting-backup-storage-badge"
            >
              {t("meetings.recording_backup_short", {
                defaultValue: "Upload lỗi — đang ở kho dự phòng LiveKit",
              })}
            </Badge>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={copyInviteLink}
            className="h-8 px-2 text-zinc-300 hover:text-white hover:bg-white/10 text-xs gap-1"
            data-testid="copy-meeting-link-btn"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden xl:inline">{copiedLink ? t("meetings.copied", { defaultValue: "Đã chép" }) : t("meetings.copy_link", { defaultValue: "Sao chép link" })}</span>
          </Button>
        </div>

        {/* Right: MS Teams icon-above-label control bar + prominent red Leave button */}
        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
          {/* Chat */}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setIsChatOpen(!isChatOpen);
              if (!isChatOpen) {
                setIsParticipantsOpen(false);
                setIsScriptOpen(false);
              }
            }}
            className={`relative h-12 px-2.5 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              isChatOpen ? "bg-[#5B5FC7]/25 text-[#C5C8FF]" : "text-zinc-200 hover:bg-white/10"
            }`}
            data-testid="toggle-in-meeting-chat-btn"
          >
            <MessageSquare className="w-4 h-4" />
            <span className="hidden sm:inline">{t("meetings.chat", { defaultValue: "Chat" })}</span>
            {messages.length > 0 && !isChatOpen && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#5B5FC7]" />
            )}
          </Button>

          {/* People */}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setIsParticipantsOpen(!isParticipantsOpen);
              if (!isParticipantsOpen) {
                setIsChatOpen(false);
                setIsScriptOpen(false);
              }
            }}
            className={`h-12 px-2.5 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              isParticipantsOpen ? "bg-[#5B5FC7]/25 text-[#C5C8FF]" : "text-zinc-200 hover:bg-white/10"
            }`}
            data-testid="toggle-participants-drawer-btn"
          >
            <Users className="w-4 h-4" />
            <span className="hidden sm:inline">{t("meetings.people_short", { defaultValue: "Mọi người" })} ({views.length})</span>
          </Button>

          {/* Script */}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setIsScriptOpen(!isScriptOpen);
              if (!isScriptOpen) {
                setIsParticipantsOpen(false);
                setIsChatOpen(false);
              }
            }}
            className={`h-12 px-2.5 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              isScriptOpen ? "bg-[#5B5FC7]/25 text-[#C5C8FF]" : "text-zinc-200 hover:bg-white/10"
            }`}
            data-testid="toggle-script-drawer-btn"
          >
            <ScrollText className="w-4 h-4" />
            <span className="hidden sm:inline">{t("meetings.script_btn", { defaultValue: "Kịch bản" })}{scriptEntries.length > 0 ? ` (${scriptEntries.length})` : ""}</span>
          </Button>

          {/* Live CC + VI/EN */}
          <div className="flex items-center">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleToggleCaptions}
              className={`h-12 px-2 rounded-l-lg rounded-r-none flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                captionsEnabled ? "bg-[#5B5FC7]/30 text-white" : "text-zinc-200 hover:bg-white/10"
              }`}
              title={t("meetings.toggle_cc_title", { defaultValue: "Bật/tắt phụ đề trực tiếp (Live CC VI/EN)" })}
              data-testid="toggle-cc-btn"
            >
              <Captions className="w-4 h-4" />
              <span className="hidden sm:inline">CC</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => handleChangeSpeechLang(speechLang === "vi-VN" ? "en-US" : "vi-VN")}
              className={`h-12 px-1.5 rounded-r-lg rounded-l-none text-[10px] font-bold flex flex-col items-center justify-center gap-0.5 ${
                captionsEnabled ? "bg-[#5B5FC7]/40 text-white" : "text-zinc-300 hover:bg-white/10"
              }`}
              title={t("meetings.switch_cc_language", { defaultValue: "Đổi ngôn ngữ thoại: Tiếng Việt / English" })}
              data-testid="toggle-cc-lang-btn"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{speechLang === "vi-VN" ? "VI" : "EN"}</span>
            </Button>
          </div>

          <div className="h-7 w-px bg-white/15 mx-0.5 hidden sm:block" aria-hidden="true" />

          {/* Camera + Blur Split Control (menu opens downward) */}
          <div className="relative flex items-center">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={toggleCam}
              className={`h-12 px-2.5 rounded-l-lg rounded-r-none flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                isCamOn ? "text-white hover:bg-white/10" : "bg-[#C4314B]/20 text-[#F47B7B] hover:bg-[#C4314B]/30"
              }`}
              data-testid="toggle-cam-btn"
            >
              {isCamOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              <span className="hidden sm:inline">{t("meetings.camera_short", { defaultValue: "Camera" })}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={toggleBlur}
              className={`h-12 px-1.5 rounded-none flex flex-col items-center justify-center gap-0.5 text-[10px] ${
                blurPreset !== "off" ? "bg-[#5B5FC7]/30 text-[#C5C8FF]" : "text-zinc-300 hover:bg-white/10"
              }`}
              title={blurPreset !== "off" ? t("meetings.blur_active", { defaultValue: "Đang bật làm mờ nền" }) : t("meetings.background_blur", { defaultValue: "Làm mờ nền" })}
              data-testid="toggle-blur-btn"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{t("meetings.blur_short", { defaultValue: "Mờ" })}</span>
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => setIsBlurMenuOpen(!isBlurMenuOpen)}
              className="h-12 w-6 rounded-r-lg rounded-l-none text-zinc-400 hover:text-white hover:bg-white/10"
              title={t("meetings.blur_settings", { defaultValue: "Tùy chọn độ mờ" })}
              data-testid="blur-menu-trigger-btn"
            >
              <ChevronUp className={`w-3.5 h-3.5 transition-transform duration-200 ${isBlurMenuOpen ? "rotate-0" : "rotate-180"}`} />
            </Button>

            {isBlurMenuOpen && (
              <div
                className="absolute top-full right-0 mt-2 w-52 bg-[#242424] border border-white/15 rounded-xl p-1.5 shadow-2xl z-50 space-y-1"
                data-testid="blur-preset-menu"
              >
                <div className="px-2.5 py-1 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider border-b border-white/10 mb-1">
                  {t("meetings.blur_settings_title", { defaultValue: "Mức độ làm mờ nền" })}
                </div>
                {BLUR_PRESETS.map((p) => {
                  const isSelected = blurPreset === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => applyBlurPreset(p.key)}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg transition-colors text-left ${
                        isSelected
                          ? "bg-[#5B5FC7] text-white font-medium"
                          : "hover:bg-white/10 text-zinc-200"
                      }`}
                      data-testid={`blur-preset-option-${p.key}`}
                    >
                      <span>{t(p.labelKey, { defaultValue: p.fallbackLabel })}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 ml-2 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mic */}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={toggleMic}
            className={`h-12 px-2.5 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              isMicOn ? "text-white hover:bg-white/10" : "bg-[#C4314B]/20 text-[#F47B7B] hover:bg-[#C4314B]/30"
            }`}
            data-testid="toggle-mic-btn"
          >
            {isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            <span className="hidden sm:inline">{t("meetings.mic_short", { defaultValue: "Mic" })}</span>
          </Button>

          {/* Share */}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={toggleScreenShare}
            className={`h-12 px-2.5 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              isScreenSharing ? "bg-[#5B5FC7] text-white hover:bg-[#4F52B2]" : "text-zinc-200 hover:bg-white/10"
            }`}
            data-testid="toggle-screen-share-btn"
          >
            <ScreenShare className="w-4 h-4" />
            <span className="hidden sm:inline">{t("meetings.share_short", { defaultValue: "Chia sẻ" })}</span>
          </Button>

          {/* Record (Host only) */}
          {tokenData?.isHost && (
            <Button
              type="button"
              size="sm"
              disabled={isRecordingBusy || isUploadingFallback || meeting?.recordingStatus === "PROCESSING"}
              variant="ghost"
              onClick={handleToggleCloudRecording}
              className={`h-12 px-2.5 rounded-lg flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                isRecording
                  ? "bg-red-600/90 text-white hover:bg-red-600 animate-pulse"
                  : "text-zinc-200 hover:bg-white/10"
              }`}
              title={isRecording ? t("meetings.stop_record", { defaultValue: "Dừng ghi" }) : t("meetings.record", { defaultValue: "Ghi hình đám mây" })}
              data-testid="toggle-recording-btn"
            >
              <Disc className={`w-4 h-4 ${isRecording ? "text-white" : "text-red-400"}`} />
              <span className="hidden sm:inline">
                {isRecordingBusy || isUploadingFallback
                  ? t("meetings.recording_busy_short", { defaultValue: "Xử lý..." })
                  : isRecording
                  ? t("meetings.stop_record", { defaultValue: "Dừng ghi" })
                  : t("meetings.record_short", { defaultValue: "Ghi" })}
              </span>
            </Button>
          )}

          {tokenData?.isHost && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleEndMeeting}
              className="h-10 px-2.5 rounded-lg text-xs text-red-300 hover:text-white hover:bg-[#C4314B]/40 border border-[#C4314B]/40 gap-1"
              data-testid="end-meeting-btn"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{t("meetings.end_meeting_for_all", { defaultValue: "Kết thúc tất cả" })}</span>
            </Button>
          )}

          {/* Prominent MS Teams Red Leave Button */}
          <Button
            type="button"
            size="sm"
            onClick={handleLeave}
            className="h-10 px-3.5 rounded-lg bg-[#C4314B] hover:bg-[#A6273E] text-white text-xs font-semibold gap-1.5 shadow-sm"
            data-testid="leave-meeting-btn"
          >
            <PhoneOff className="w-4 h-4" />
            <span>{t("meetings.leave_room", { defaultValue: "Rời phòng" })}</span>
          </Button>
        </div>
      </div>

      {/* 2. Main Area: Immersive Dark #1F1F1F Video Stage & Dark Side Drawers */}
      <div className="flex flex-1 overflow-hidden relative bg-[#1F1F1F]">
        {isScreenSharing || hasRemoteScreen ? (
          <div className="flex-1 p-3 sm:p-4 overflow-hidden flex flex-col gap-3 bg-[#1F1F1F]">
            <div className="flex-1 w-full min-h-0 relative">
              <ScreenShareViewer room={roomRef.current} stream={screenStream} />
            </div>

            <div className="h-28 sm:h-32 flex gap-3 overflow-x-auto justify-center items-center py-1 shrink-0 px-2" data-testid="screen-share-filmstrip">
              {views.map((v) => (
                <div key={v.identity} className="h-full aspect-video shrink-0 max-w-[200px]">
                  <ParticipantTile
                    view={v}
                    room={roomRef.current}
                    blurStream={blurStream}
                    blurPreset={blurPreset}
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-1 p-3 sm:p-5 overflow-hidden flex flex-col items-center justify-center bg-[#1F1F1F] relative">
            {/* Single flat video-grid parent so moving 2 -> 3 participants NEVER remounts <video> */}
            <div
              className={
                isTwoOrFewerNoScreen
                  ? "relative w-full h-full flex items-center justify-center"
                  : `w-full h-full max-h-[750px] grid gap-3 sm:gap-4 items-center justify-center ${
                      views.length <= 4
                        ? "grid-cols-1 sm:grid-cols-2 max-w-5xl"
                        : "grid-cols-2 lg:grid-cols-3 max-w-6xl"
                    }`
              }
              data-testid="video-grid"
            >
              {isTwoOrFewerNoScreen && views.length === 1 && (
                <div className="flex flex-col items-center justify-center text-center pointer-events-none select-none pb-8">
                  <div className="w-24 h-24 rounded-full bg-[#2B2B2B] border border-white/10 flex items-center justify-center mb-3 shadow-xl">
                    <Users className="w-10 h-10 text-zinc-400" />
                  </div>
                  <p className="text-sm font-medium text-zinc-300">
                    {t("meetings.waiting_for_others", {
                      defaultValue: "Đang chờ người khác tham gia...",
                    })}
                  </p>
                </div>
              )}

              {views.map((v) => {
                const isPipLocal = isTwoOrFewerNoScreen && v.isLocal;
                const isCenteredRemote = isTwoOrFewerNoScreen && !v.isLocal;
                const wrapperClass = isPipLocal
                  ? `absolute right-4 w-44 sm:w-56 aspect-video z-20 rounded-xl shadow-2xl border border-white/15 bg-[#141414] transition-all duration-200 ${
                      captionsEnabled ? "bottom-28" : "bottom-4"
                    }`
                  : isCenteredRemote
                    ? "w-full max-w-4xl max-h-full flex items-center justify-center"
                    : "w-full";
                return (
                  <div
                    key={v.identity}
                    className={wrapperClass}
                    data-testid={isPipLocal ? "local-pip-tile" : undefined}
                  >
                    <ParticipantTile
                      view={v}
                      room={roomRef.current}
                      blurStream={blurStream}
                      blurPreset={blurPreset}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Side Drawer: Participants List */}
        {isParticipantsOpen && (
          <div className="w-72 sm:w-80 bg-card border-l border-border flex flex-col z-10 transition-all shadow-xl" data-testid="participants-drawer">
            <div className="flex items-center justify-between p-3.5 border-b border-border">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-500" />
                <h3 className="font-semibold text-sm">{t("meetings.participants", { defaultValue: "Người tham gia" })} ({views.length})</h3>
              </div>
              <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => setIsParticipantsOpen(false)}>
                <X className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {views.map((p) => (
                <div key={p.identity} className="flex items-center justify-between p-2 rounded-lg hover:bg-accent text-xs transition-colors">
                  <div className="flex items-center gap-2">
                    <Avatar className="w-7 h-7">
                      <AvatarFallback className="bg-muted text-muted-foreground text-xs font-semibold">
                        {p.name.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="font-medium flex items-center gap-1.5">
                        <span className="truncate max-w-[130px]">{p.name}</span>
                        {p.isHost && <span className="text-[10px] bg-amber-500/10 text-amber-600 dark:text-amber-400 px-1 rounded border border-amber-500/30">Host</span>}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {p.isSpeaking ? t("meetings.speaking", { defaultValue: "Đang nói" }) : p.isMuted ? t("meetings.muted", { defaultValue: "Đã tắt mic" }) : t("meetings.unmuted", { defaultValue: "Đang mở mic" })}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-muted-foreground">
                    {p.isMuted ? <MicOff className="w-3.5 h-3.5 text-destructive" /> : <Mic className="w-3.5 h-3.5 text-emerald-500" />}
                    {p.isCameraOff ? <VideoOff className="w-3.5 h-3.5 text-muted-foreground/60" /> : <Video className="w-3.5 h-3.5 text-emerald-500" />}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Side Drawer: In-Meeting Realtime Chat */}
        {isChatOpen && (
          <div className="w-72 sm:w-80 bg-card border-l border-border flex flex-col z-10 transition-all shadow-xl" data-testid="in-meeting-chat-drawer">
            <div className="flex items-center justify-between p-3.5 border-b border-border">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-500" />
                <h3 className="font-semibold text-sm">{t("meetings.in_meeting_chat", { defaultValue: "Tin nhắn trong cuộc họp" })}</h3>
              </div>
              <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => setIsChatOpen(false)}>
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {messages.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground text-xs">
                  <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  {t("meetings.empty_in_meeting_chat", { defaultValue: "Chưa có tin nhắn nào trong cuộc họp." })}
                </div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={`flex flex-col text-xs ${m.isSelf ? "items-end" : "items-start"}`}>
                    <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground mb-0.5">
                      <span className="font-medium">{m.senderName}</span>
                      <span>{m.time}</span>
                    </div>
                    <div
                      className={`px-3 py-1.5 rounded-lg max-w-[85%] break-words leading-relaxed ${
                        m.isSelf ? "bg-primary text-primary-foreground rounded-tr-none shadow-sm" : "bg-muted text-foreground rounded-tl-none border border-border/80"
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                ))
              )}
              <div ref={chatBottomRef} />
            </div>

            <form onSubmit={handleSendMessage} className="p-2.5 border-t border-border flex items-center gap-1.5">
              <EmojiPickerPopover
                onSelect={(emoji) => setChatInput((prev) => `${prev}${emoji}`)}
                align="end"
                side="top"
                testId="in-meeting-chat-emoji-btn"
              />
              <Input
                placeholder={t("meetings.type_message_placeholder", { defaultValue: "Nhắn tin cho mọi người..." })}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                className="text-xs h-9"
                data-testid="in-meeting-chat-input"
              />
              <Button type="submit" size="icon" className="h-9 w-9 bg-primary hover:bg-primary/90 shrink-0" data-testid="in-meeting-chat-send-btn">
                <Send className="w-3.5 h-3.5 text-primary-foreground" />
              </Button>
            </form>
          </div>
        )}

        {/* Side Drawer: Live Video Script / Transcript */}
        {isScriptOpen && (
          <div className="w-80 sm:w-96 bg-card border-l border-border flex flex-col z-10 transition-all shadow-xl" data-testid="meeting-script-drawer">
            <div className="flex items-center justify-between p-3.5 border-b border-border gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ScrollText className="w-4 h-4 text-emerald-500 shrink-0" />
                <h3 className="font-semibold text-sm truncate">
                  {t("meetings.script_drawer_title", { defaultValue: "Kịch bản cuộc họp (Script)" })}
                </h3>
              </div>
              <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0" onClick={() => setIsScriptOpen(false)}>
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="p-2.5 border-b border-border/70 bg-muted/20 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-background border border-border p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleChangeSpeechLang("vi-VN")}
                    className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                      speechLang === "vi-VN" ? "bg-emerald-600 text-white" : "text-muted-foreground hover:text-foreground"
                    }`}
                    data-testid="script-lang-vi-btn"
                  >
                    Tiếng Việt
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeSpeechLang("en-US")}
                    className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                      speechLang === "en-US" ? "bg-emerald-600 text-white" : "text-muted-foreground hover:text-foreground"
                    }`}
                    data-testid="script-lang-en-btn"
                  >
                    English
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => void handleCopyScript()}
                    disabled={scriptEntries.length === 0}
                    title={t("meetings.copy_script", { defaultValue: "Chép kịch bản" })}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={handleDownloadScriptVtt}
                    disabled={scriptEntries.length === 0}
                    title={t("meetings.download_vtt", { defaultValue: "Tải phụ đề (.vtt)" })}
                  >
                    <Download className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-[11px]"
                    onClick={() => void handleManualSaveScript()}
                    disabled={isSavingScript || scriptEntries.length === 0}
                    data-testid="save-script-btn"
                  >
                    {isSavingScript ? "..." : t("common.save", { defaultValue: "Lưu" })}
                  </Button>
                </div>
              </div>

              <Input
                value={scriptSearch}
                onChange={(e) => setScriptSearch(e.target.value)}
                placeholder={t("meetings.search_script", { defaultValue: "Tìm trong kịch bản..." })}
                className="h-8 text-xs"
              />
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {scriptEntries.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground text-xs space-y-2">
                  <Captions className="w-8 h-8 mx-auto opacity-30" />
                  <p>
                    {t("meetings.empty_script_hint", {
                      defaultValue: "Bật nút Phụ đề (CC) và nói tiếng Việt hoặc English để tự động ghi kịch bản cuộc họp theo thời gian thực.",
                    })}
                  </p>
                </div>
              ) : (
                scriptEntries
                  .filter((entry) => {
                    if (!scriptSearch.trim()) return true;
                    const q = scriptSearch.toLowerCase();
                    return entry.text.toLowerCase().includes(q) || entry.speakerName.toLowerCase().includes(q);
                  })
                  .map((entry) => (
                    <div key={entry.id} className="rounded-lg border border-border/60 bg-muted/30 p-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-foreground truncate">{entry.speakerName}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge variant="outline" className="text-[10px] px-1 py-0 font-mono">
                            {entry.language}
                          </Badge>
                          <span className="font-mono text-muted-foreground">{entry.timeLabel}</span>
                        </div>
                      </div>
                      <p className="text-foreground/90 leading-relaxed whitespace-pre-wrap">{entry.text}</p>
                    </div>
                  ))
              )}
              <div ref={scriptBottomRef} />
            </div>
          </div>
        )}

        {/* Live Closed Captions (CC) Overlay */}
        {captionsEnabled && (
          <div
            className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[92%] max-w-2xl flex flex-col items-center gap-1.5"
            data-testid="live-cc-overlay"
          >
            <div className="pointer-events-auto w-full rounded-xl bg-slate-950/90 text-white border border-white/15 px-4 py-2.5 shadow-2xl backdrop-blur-md space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-300 border-b border-white/10 pb-1">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    LIVE CC
                  </span>
                  <div className="flex items-center gap-1 bg-white/10 rounded-md p-0.5">
                    <button
                      type="button"
                      onClick={() => handleChangeSpeechLang("vi-VN")}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                        speechLang === "vi-VN" ? "bg-emerald-500 text-white" : "text-zinc-300 hover:text-white"
                      }`}
                      data-testid="cc-overlay-lang-vi"
                    >
                      VI
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChangeSpeechLang("en-US")}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                        speechLang === "en-US" ? "bg-emerald-500 text-white" : "text-zinc-300 hover:text-white"
                      }`}
                      data-testid="cc-overlay-lang-en"
                    >
                      EN
                    </button>
                  </div>
                  {!isMicOn && (
                    <span className="text-amber-300 text-[10px]">
                      {t("meetings.cc_mic_muted", { defaultValue: "(Mic đang tắt — chỉ xem phụ đề người khác)" })}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setCaptionsEnabled(false)}
                  className="text-zinc-400 hover:text-white"
                  aria-label="Hide live captions"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {liveCaptions.length === 0 ? (
                <p className="text-xs text-zinc-300 italic text-center py-0.5">
                  {speechSupported
                    ? speechLang === "vi-VN"
                      ? t("meetings.cc_listening_vi", { defaultValue: "Đang lắng nghe tiếng Việt..." })
                      : t("meetings.cc_listening_en", { defaultValue: "Listening for English speech..." })
                    : t("meetings.cc_browser_unsupported", {
                        defaultValue: "Trình duyệt chưa hỗ trợ Web Speech API — vẫn hiển thị phụ đề từ người nói khác.",
                      })}
                </p>
              ) : (
                <div className="space-y-1 max-h-24 overflow-y-auto">
                  {liveCaptions.slice(-2).map((line) => (
                    <div key={line.id} className="text-xs sm:text-sm leading-snug">
                      <span className="font-semibold text-emerald-300 mr-1.5">
                        {line.speakerName} [{line.language}]:
                      </span>
                      <span className={line.isFinal ? "text-white" : "text-zinc-300 italic"}>
                        {line.text}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
