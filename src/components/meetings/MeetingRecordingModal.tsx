import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Upload, Video, RefreshCw, ScrollText, Captions, Sparkles, Edit3, Save, FileAudio } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { meetingService } from "@/services/meeting.service";
import {
  meetingRecordingStore,
  type MeetingRecordingRecord,
  type MeetingRecordingUploadReceipt,
} from "@/services/meetingRecordingStore";
import { maxRecordingBytes, recordingChecksum, syncMeetingRecording } from "@/services/meetingRecordingSync";
import { projectFilesService } from "@/services/project-files.service";
import { buildSrtFromScript, buildWebVttFromScript, parseMeetingScript } from "@/lib/transcriptVtt";
import type {
  MeetingRecordingDto,
  MeetingRecordingPlaybackResponse,
  MeetingSummaryDto,
  ProjectMeetingDto,
} from "@/types/meeting";
import { getApiErrorMessage, getSessionGeneration } from "@/lib/http";

const sampleChecksum = "560a6e704000aa1035f92419b72b4f59aacd7d307fea059410be4e4eef892cf6";

type PlaybackState = "loading" | "ready" | "local" | "unavailable" | "denied" | "error";

interface Clip {
  key: string;
  fileId?: number;
  local?: MeetingRecordingRecord;
  createdAt: string;
  legacy?: boolean;
  origin?: MeetingRecordingDto["origin"];
  cloud?: MeetingRecordingPlaybackResponse;
}

function resolvePlaybackUrl(rawUrl: string) {
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const apiBase = import.meta.env.VITE_API_BASE_URL?.trim() || "";
  if (/^https?:\/\//i.test(apiBase)) return `${apiBase.replace(/\/api\/?$/i, "").replace(/\/+$/, "")}/${rawUrl.replace(/^\/+/, "")}`;
  return rawUrl;
}

function errorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const result = error as { status?: number; response?: { status?: number } };
  return result.response?.status ?? result.status;
}

export function MeetingRecordingModal({
  isOpen, onClose, meeting, currentUserId, onUpdated, onMeetingUpdated,
}: {
  isOpen: boolean;
  onClose: () => void;
  meeting: ProjectMeetingDto | null;
  currentUserId?: number | null;
  onUpdated?: () => void;
  onMeetingUpdated?: (meeting: ProjectMeetingDto) => void;
}) {
  const { t, i18n } = useTranslation();
  const fileInput = useRef<HTMLInputElement>(null);
  const audioTranscribeInput = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mounted = useRef(false);
  const [clips, setClips] = useState<Clip[]>([]);
  const [chosenKey, setChosenKey] = useState("");
  const [listVersion, setListVersion] = useState(0);
  const [state, setState] = useState<PlaybackState>("loading");
  const [video, setVideo] = useState<{ url: string; type: string; clipKey: string }>();
  const [localPlaybackBlob, setLocalPlaybackBlob] = useState<Blob>();
  const [busy, setBusy] = useState(false);
  const [playbackInfo, setPlaybackInfo] = useState<MeetingRecordingPlaybackResponse>();

  // Video Script & Subtitles / AI Summary state
  const [scriptText, setScriptText] = useState("");
  const [editingScript, setEditingScript] = useState(false);
  const [scriptDraft, setScriptDraft] = useState("");
  const [ccVisibleOnPlayer, setCcVisibleOnPlayer] = useState(true);
  const [currentVideoTime, setCurrentVideoTime] = useState(0);
  const [transcribeLang, setTranscribeLang] = useState<"auto" | "vi" | "en">("auto");
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSavingScript, setIsSavingScript] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [aiSummary, setAiSummary] = useState<MeetingSummaryDto | null>(null);
  const [rightPanelTab, setRightPanelTab] = useState<"script" | "summary">("script");
  const operation = useRef(0);
  const receiptCacheRef = useRef<Map<string, MeetingRecordingUploadReceipt | undefined>>(new Map());
  const projectId = meeting?.projectId;
  const meetingId = meeting?.id;
  const legacyFileId = meeting?.recordingFileId;
  const ownerScopeRef = useRef({ userId: currentUserId, projectId, meetingId });
  ownerScopeRef.current = { userId: currentUserId, projectId, meetingId };
  const chosen = clips.find((clip) => clip.key === chosenKey);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!isOpen) receiptCacheRef.current.clear();
  }, [isOpen, currentUserId, projectId, meetingId]);

  useEffect(() => {
    if (!isOpen || !projectId || !meetingId || typeof meetingService.getTranscript !== "function") {
      setScriptText("");
      setScriptDraft("");
      setEditingScript(false);
      setAiSummary(null);
      return;
    }
    let active = true;
    const generation = getSessionGeneration();
    void meetingService.getTranscript(projectId, meetingId).then((res) => {
      if (!active || generation !== getSessionGeneration()) return;
      const text = res?.transcript || "";
      setScriptText(text);
      setScriptDraft(text);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [isOpen, projectId, meetingId]);

  const parsedScript = useMemo(() => parseMeetingScript(scriptText), [scriptText]);

  const vttBlobUrl = useMemo(() => {
    if (!ccVisibleOnPlayer || parsedScript.length === 0) return undefined;
    const vttContent = buildWebVttFromScript(scriptText);
    return URL.createObjectURL(new Blob([vttContent], { type: "text/vtt;charset=utf-8" }));
  }, [ccVisibleOnPlayer, parsedScript.length, scriptText]);

  useEffect(() => {
    return () => {
      if (vttBlobUrl) URL.revokeObjectURL(vttBlobUrl);
    };
  }, [vttBlobUrl]);

  useEffect(() => {
    operation.current += 1;
    if (!isOpen || !projectId || !meetingId) return;
    let active = true;
    const generation = getSessionGeneration();
    const current = () => active && generation === getSessionGeneration();
    const load = async () => {
      setState("loading");
      setBusy(false);
      setVideo(undefined);
      setClips([]);
      setChosenKey("");
      setPlaybackInfo(undefined);
      let cloud: MeetingRecordingPlaybackResponse | undefined;
      try {
        if (typeof meetingService.getRecordingPlaybackUrl === "function") {
          cloud = await meetingService.getRecordingPlaybackUrl(projectId, meetingId);
          if (!current()) return;
          setPlaybackInfo(cloud);
        }
      } catch (error) {
        if (errorStatus(error) === 403 || errorStatus(error) === 401) {
          if (current()) setState("denied");
          return;
        }
      }
      let remote: MeetingRecordingDto[] = [];
      let listFailed = false;
      try {
        if (typeof meetingService.getRecordings === "function") remote = await meetingService.getRecordings(projectId, meetingId);
      } catch (error) {
        const status = errorStatus(error);
        if (status === 403 || status === 401) {
          if (current()) setState("denied");
          return;
        }
        listFailed = status !== 404;
      }
      if (!current()) return;
      const ready: Clip[] = remote.flatMap((clip) =>
        clip.state === "READY" && clip.fileId
          ? [{ key: clip.id, fileId: clip.fileId, createdAt: clip.createdAt, origin: clip.origin }]
          : []
      );
      if (cloud?.url) {
        const existingIndex = cloud.recordingFileId != null
          ? ready.findIndex((clip) => clip.fileId === cloud.recordingFileId)
          : -1;
        if (existingIndex >= 0) {
          ready[existingIndex] = { ...ready[existingIndex], cloud };
        } else {
          ready.unshift({
            key: "cloud",
            fileId: cloud.recordingFileId ?? undefined,
            createdAt: "",
            origin: "CLOUD_EGRESS",
            cloud,
          });
        }
      }
      if (legacyFileId && !ready.some((clip) => clip.fileId === legacyFileId)) {
        ready.push({ key: `legacy-${legacyFileId}`, fileId: legacyFileId, createdAt: "", legacy: true });
      }

      const recovery = currentUserId
        ? await meetingRecordingStore.list({ projectId, meetingId, userId: currentUserId }).catch(() => [])
        : [];
      if (!current()) return;
      const hasMatchingServerClip = (record: MeetingRecordingRecord) =>
        ready.some((clip) => clip.key === record.recordingId || (record.fileId != null && clip.fileId === record.fileId));
      const list = [
        ...ready,
        ...recovery
          .filter((record) => !hasMatchingServerClip(record))
          .map((local) => ({ key: local.recordingId, local, createdAt: local.recordedAt, origin: local.origin })),
      ];
      setClips(list);
      setChosenKey(list[0]?.key ?? "");
      if (!list.length) setState(listFailed ? "error" : "unavailable");
    };
    void load();
    return () => { active = false; operation.current += 1; };
  }, [isOpen, projectId, meetingId, legacyFileId, currentUserId, listVersion]);

  useEffect(() => {
    if (!isOpen || !projectId || !chosen) return;
    let active = true;
    const generation = getSessionGeneration();
    const current = () => active && generation === getSessionGeneration();
    let url: string | undefined;
    setState("loading");
    setVideo(undefined);
    setLocalPlaybackBlob(undefined);
    const load = async () => {
      try {
        if (chosen.cloud?.url) {
          if (current()) {
            setVideo({ url: resolvePlaybackUrl(chosen.cloud.url), type: chosen.cloud.contentType || "video/mp4", clipKey: chosen.key });
            setState("ready");
          }
          return;
        }
        if (chosen.fileId && typeof meetingService.getRecordingPlaybackUrl === "function") {
          const proxied = await meetingService.getRecordingPlaybackUrl(projectId, meetingId!, chosen.fileId);
          if (!current()) return;
          if (proxied?.url) {
            setVideo({ url: resolvePlaybackUrl(proxied.url), type: proxied.contentType || "video/mp4", clipKey: chosen.key });
            setState("ready");
            return;
          }
        }
        const blob = chosen.fileId
          ? await projectFilesService.downloadFileBlob(projectId, chosen.fileId)
          : chosen.local?.blob ?? (chosen.local && await meetingRecordingStore.recoverChunks(chosen.local));
        if (!current()) return;
        const wasDemoFile = chosen.legacy && blob?.size === 2_019_927 && await recordingChecksum(blob) === sampleChecksum;
        if (!current()) return;
        if (!blob?.size || wasDemoFile) {
          setState("unavailable");
          return;
        }
        url = URL.createObjectURL(blob);
        setVideo({ url, type: blob.type, clipKey: chosen.key });
        setLocalPlaybackBlob(chosen.fileId ? undefined : blob);
        setState(chosen.fileId ? "ready" : "local");
      } catch (error) {
        if (!current()) return;
        const status = errorStatus(error);
        setState(status === 403 || status === 401 ? "denied" : status === 404 ? "unavailable" : "error");
      }
    };
    void load();
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [isOpen, projectId, meetingId, chosen]);

  const synchronize = async (record: MeetingRecordingRecord, generation: number) => {
    const version = operation.current;
    const isCurrent = () =>
      mounted.current
      && getSessionGeneration() === generation
      && operation.current === version
      && ownerScopeRef.current.userId === record.userId
      && ownerScopeRef.current.projectId === record.projectId
      && ownerScopeRef.current.meetingId === record.meetingId;
    if (!isCurrent()) return;
    setBusy(true);
    try {
      if (record.uploadTarget === "B2") {
        const receiptKey = `${record.userId}:${record.projectId}:${record.meetingId}:${record.recordingId}`;
        let persistedReceipt: MeetingRecordingUploadReceipt | undefined = receiptCacheRef.current.has(receiptKey)
          ? receiptCacheRef.current.get(receiptKey)
          : record.pendingUpload;
        if (!persistedReceipt) {
          const latestRecords = await meetingRecordingStore
            .list({ userId: record.userId, projectId: record.projectId, meetingId: record.meetingId })
            .catch(() => []);
          if (!isCurrent()) return;
          persistedReceipt = latestRecords.find((item) => item.recordingId === record.recordingId)?.pendingUpload;
        }
        if (!isCurrent()) return;
        let currentRecord: MeetingRecordingRecord = { ...record, pendingUpload: persistedReceipt };
        const updated = await meetingService.uploadFallbackRecordingToB2(record.projectId, record.meetingId, record.blob!, {
          fileName: `meeting_${record.meetingId}_fallback_${record.recordingId}.${record.mimeType.startsWith("video/mp4") ? "mp4" : "webm"}`,
          durationSeconds: record.durationMs ? Math.round(record.durationMs / 1000) : undefined,
          origin: record.origin,
          coverage: record.coverage,
          clientRecordingId: record.recordingId,
          pendingUpload: persistedReceipt,
          onUploadReceipt: async (receipt) => {
            if (getSessionGeneration() !== generation) return;
            receiptCacheRef.current.set(receiptKey, receipt);
            currentRecord = { ...currentRecord, pendingUpload: receipt };
            if (isCurrent()) {
              setClips((prev) =>
                prev.map((clip) =>
                  clip.local?.recordingId === record.recordingId
                    ? { ...clip, local: { ...clip.local, pendingUpload: receipt } }
                    : clip
                )
              );
            }
            await meetingRecordingStore.save(currentRecord).catch(() => undefined);
          },
        });
        if (getSessionGeneration() !== generation) return;
        receiptCacheRef.current.delete(receiptKey);
        await meetingRecordingStore.save({
          ...currentRecord,
          uploadState: "READY",
          fileId: updated.completedRecordingFileId ?? updated.recordingFileId ?? undefined,
          pendingUpload: undefined,
        });
        if (isCurrent()) onMeetingUpdated?.(updated);
      } else {
        await syncMeetingRecording(record, generation);
      }
      if (!isCurrent()) return;
      toast.success(t("meetings.recording_shared", { defaultValue: "Bản ghi đã sẵn sàng cho dự án" }));
      onUpdated?.();
      setListVersion((version) => version + 1);
    } catch {
      if (isCurrent()) toast.warning(t("meetings.recording_recoverable_upload_failure", {
        defaultValue: "Chưa gửi được bản ghi. Bạn có thể thử tải lên lại hoặc tải tệp xuống.",
      }));
    } finally {
      if (isCurrent()) setBusy(false);
    }
  };

  const importRecording = async (file: File | undefined) => {
    if (!file || !meeting?.isHost || !currentUserId || busy) return;
    const generation = getSessionGeneration();
    const version = operation.current;
    if (!/^video\/(webm|mp4)$/.test(file.type) || !file.size || file.size > maxRecordingBytes) {
      toast.warning(t("meetings.import_recording_limit", { defaultValue: "Chọn video WebM hoặc MP4 tối đa 50 MiB." }));
      return;
    }
    const record: MeetingRecordingRecord = {
      userId: currentUserId,
      projectId: meeting.projectId,
      meetingId: meeting.id,
      recordingId: crypto.randomUUID(),
      recordedAt: new Date().toISOString(),
      title: meeting.title,
      mimeType: file.type,
      origin: "IMPORT",
      uploadTarget: "B2",
      coverage: "IMPORTED_FILE",
      uploadState: "LOCAL_ONLY",
      blob: file,
    };
    try {
      setBusy(true);
      await meetingRecordingStore.save(record);
    } catch {
      if (mounted.current && getSessionGeneration() === generation) {
        setBusy(false);
        toast.error(t("meetings.recording_store_failed", { defaultValue: "Thiết bị không lưu được dữ liệu bản ghi." }));
      }
      return;
    }
    if (!mounted.current || getSessionGeneration() !== generation || operation.current !== version) return;
    await synchronize(record, generation);
    if (mounted.current && getSessionGeneration() === generation) setListVersion((version) => version + 1);
  };

  const handleSaveEditedScript = async () => {
    if (!projectId || !meetingId || isSavingScript) return;
    setIsSavingScript(true);
    try {
      const updated = await meetingService.updateTranscript(projectId, meetingId, { transcript: scriptDraft });
      setScriptText(updated.transcript || "");
      setScriptDraft(updated.transcript || "");
      setEditingScript(false);
      if (meeting) {
        onMeetingUpdated?.({ ...meeting, hasTranscript: Boolean(updated.transcript?.trim()) });
      }
      toast.success(t("meetings.script_saved", { defaultValue: "Đã lưu kịch bản video" }));
    } catch (err) {
      toast.error(getApiErrorMessage(err) || "Không thể lưu kịch bản");
    } finally {
      setIsSavingScript(false);
    }
  };

  const handleTranscribeRecording = async (customFile?: File) => {
    if (!projectId || !meetingId || isTranscribing) return;
    setIsTranscribing(true);
    try {
      const targetFileId = customFile ? undefined : (chosen?.fileId ?? meeting?.recordingFileId ?? undefined);
      const fileToSend = customFile ?? (!targetFileId && localPlaybackBlob ? localPlaybackBlob : undefined);
      const updated = await meetingService.transcribeAudio(projectId, meetingId, {
        file: fileToSend,
        fileId: targetFileId,
        language: transcribeLang,
        append: false,
      });
      setScriptText(updated.transcript || "");
      setScriptDraft(updated.transcript || "");
      setEditingScript(false);
      setRightPanelTab("script");
      if (meeting) {
        onMeetingUpdated?.({ ...meeting, hasTranscript: Boolean(updated.transcript?.trim()) });
      }
      toast.success(t("meetings.transcribe_success", { defaultValue: "Đã tạo kịch bản video bằng AI!" }));
    } catch (err) {
      toast.error(getApiErrorMessage(err) || "Không thể chép lời video lúc này");
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleSummarizeMeeting = async (forceRegenerate = false) => {
    if (!projectId || !meetingId || isSummarizing) return;
    setIsSummarizing(true);
    try {
      const summary = await meetingService.summarizeMeeting(projectId, meetingId, { forceRegenerate });
      setAiSummary(summary);
      setRightPanelTab("summary");
    } catch (err) {
      toast.error(getApiErrorMessage(err) || "Không thể tạo tóm tắt AI");
    } finally {
      setIsSummarizing(false);
    }
  };

  const downloadTextArtifact = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const syncCloudStatus = async () => {
    if (!meeting || busy) return;
    const generation = getSessionGeneration();
    const version = operation.current;
    setBusy(true);
    try {
      const updated = await meetingService.syncRecording(meeting.projectId, meeting.id);
      if (!mounted.current || generation !== getSessionGeneration() || version !== operation.current) return;
      onMeetingUpdated?.(updated);
      setListVersion((value) => value + 1);
    } catch {
      if (mounted.current && generation === getSessionGeneration() && version === operation.current)
        toast.error(t("meetings.sync_recording_failed", { defaultValue: "Không thể đồng bộ trạng thái bản ghi" }));
    } finally {
      if (mounted.current && generation === getSessionGeneration() && version === operation.current) setBusy(false);
    }
  };
  const cloudStatus = playbackInfo?.recordingStatus ?? meeting?.recordingStatus;
  const processing = ["STARTING", "RECORDING", "PROCESSING"].includes(cloudStatus || "");
  const backupStorageUsed = playbackInfo?.backupStorageUsed ?? meeting?.backupStorageUsed;
  const egressId = playbackInfo?.egressId ?? meeting?.egressId;
  const isPlayerVisible = (state === "ready" || state === "local") && video?.clipKey === chosenKey;
  const unavailableMessages = {
    loading: t("meetings.loading_recording", { defaultValue: "Đang tải bản ghi…" }),
    unavailable: t("meetings.recording_unavailable", { defaultValue: "Chưa có bản ghi để xem." }),
    denied: t("meetings.recording_denied", { defaultValue: "Bạn không có quyền xem bản ghi này." }),
    error: t("meetings.recording_load_error", { defaultValue: "Không thể tải bản ghi. Hãy thử lại." }),
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-[1040px] max-h-[92vh] flex flex-col">
        <DialogTitle className="flex items-center gap-2">
          <Video className="size-5 text-emerald-600" />
          {meeting?.title || t("meetings.recording_title", { defaultValue: "Bản ghi hình cuộc họp" })}
        </DialogTitle>
        <DialogDescription>{meeting?.hostName}</DialogDescription>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-y-auto pr-1">
          <div className="lg:col-span-7 space-y-3">
        {clips.length > 1 && (
          <select className="w-full rounded-md border bg-background p-2 text-sm" value={chosenKey}
            aria-label={t("meetings.choose_recording", { defaultValue: "Chọn bản ghi" })}
            onChange={(event) => setChosenKey(event.target.value)}>
            {clips.map((clip, index) => {
              const originLabel = clip.origin === "CLOUD_EGRESS"
                ? t("meetings.origin_cloud", { defaultValue: "Đám mây" })
                : clip.origin === "IMPORT"
                ? t("meetings.origin_import", { defaultValue: "Tải lên" })
                : clip.origin === "BROWSER"
                ? t("meetings.origin_browser", { defaultValue: "Trình duyệt" })
                : "";
              return (
                <option key={clip.key} value={clip.key}>
                  {clip.createdAt ? new Date(clip.createdAt).toLocaleString(i18n.language) : `#${index + 1}`}
                  {originLabel ? ` · ${originLabel}` : ""}
                  {clip.local ? ` · ${t("meetings.local_copy", { defaultValue: "Chỉ có trên thiết bị này" })}` : ""}
                </option>
              );
            })}
          </select>
        )}
        {isPlayerVisible && video ? (
          <>
            <video
              ref={videoRef}
              src={video.url}
              controls
              playsInline
              onTimeUpdate={(e) => setCurrentVideoTime(e.currentTarget.currentTime)}
              className="aspect-video w-full rounded-lg bg-black"
              data-testid="recording-video-player"
              onError={() => setState("error")}
            >
              {vttBlobUrl && (
                <track
                  kind="subtitles"
                  src={vttBlobUrl}
                  srcLang="vi"
                  label="CC (VI/EN)"
                  default
                />
              )}
            </video>
            {state === "local" && (
              <p role="status" className="text-sm text-muted-foreground" data-testid="local-fallback-recording-badge">
                {t("meetings.local_copy", { defaultValue: "Chỉ có trên thiết bị này" })}
              </p>
            )}
          </>
        ) : state === "unavailable" && (processing || backupStorageUsed) ? (
          <div className="flex aspect-video flex-col items-center justify-center rounded-lg border p-6 text-center gap-3"
            role="status" data-testid={backupStorageUsed ? "recording-backup-storage-alert" : "recording-processing-view"}>
            <p>{backupStorageUsed
              ? t("meetings.backup_storage_title", { defaultValue: "Bản ghi nằm trong kho lưu trữ dự phòng của LiveKit Cloud" })
              : t("meetings.recording_processing_title", { defaultValue: "Bản ghi đám mây đang được xử lý" })}</p>
            {egressId && <p className="font-mono text-xs">Egress ID: {egressId}</p>}
            <Button variant="outline" disabled={busy} onClick={() => void syncCloudStatus()} data-testid="sync-recording-btn">
              <RefreshCw className="size-4" />{t("meetings.sync_recording_status", { defaultValue: "Đồng bộ trạng thái" })}
            </Button>
          </div>
        ) : (
          <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground"
            role="status" data-testid={`recording-${isPlayerVisible ? "loading" : state}`}>
            {state === "ready" || state === "local" ? unavailableMessages.loading : unavailableMessages[state]}
          </div>
        )}
          </div>

          {/* Right Panel: Interactive Video Script & AI Summary */}
          <div className="lg:col-span-5 flex flex-col border rounded-lg bg-muted/20 overflow-hidden min-h-[320px] max-h-[460px]" data-testid="recording-script-panel">
            <div className="flex items-center justify-between px-3 py-2 border-b bg-card/80 gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRightPanelTab("script")}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    rightPanelTab === "script" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <ScrollText className="size-3.5" />
                  Kịch bản ({parsedScript.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRightPanelTab("summary");
                    if (!aiSummary && !isSummarizing) void handleSummarizeMeeting(false);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    rightPanelTab === "summary" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Sparkles className="size-3.5" />
                  AI Tóm tắt
                </button>
              </div>

              {rightPanelTab === "script" && (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant={ccVisibleOnPlayer ? "secondary" : "ghost"}
                    className="h-7 w-7"
                    onClick={() => setCcVisibleOnPlayer((prev) => !prev)}
                    title={ccVisibleOnPlayer ? "Đang bật phụ đề CC trên video" : "Bật phụ đề CC trên video"}
                    data-testid="toggle-player-cc-btn"
                  >
                    <Captions className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant={editingScript ? "secondary" : "ghost"}
                    className="h-7 w-7"
                    onClick={() => {
                      setScriptDraft(scriptText);
                      setEditingScript((prev) => !prev);
                    }}
                    title="Chỉnh sửa kịch bản"
                  >
                    <Edit3 className="size-3.5" />
                  </Button>
                </div>
              )}
            </div>

            {rightPanelTab === "script" ? (
              <>
                {/* Whisper Transcribe + Export Action Strip */}
                <div className="px-3 py-2 border-b bg-background/60 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <select
                      aria-label="Ngôn ngữ chép lời"
                      value={transcribeLang}
                      onChange={(e) => setTranscribeLang(e.target.value as "auto" | "vi" | "en")}
                      className="h-7 rounded border bg-background px-1.5 text-[11px]"
                    >
                      <option value="auto">VI / EN (Auto)</option>
                      <option value="vi">Tiếng Việt</option>
                      <option value="en">English</option>
                    </select>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isTranscribing || (!chosen?.fileId && !meeting?.recordingFileId && !localPlaybackBlob)}
                      onClick={() => void handleTranscribeRecording()}
                      className="h-7 px-2 text-[11px] gap-1"
                      data-testid="ai-transcribe-btn"
                    >
                      <Sparkles className="size-3 text-emerald-500" />
                      {isTranscribing ? "Đang chép..." : "AI Chép lời"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isTranscribing}
                      onClick={() => audioTranscribeInput.current?.click()}
                      className="h-7 px-2 text-[11px] gap-1"
                      title="Tải file audio/video ngắn (<= 25MB) để tạo kịch bản"
                    >
                      <FileAudio className="size-3" />
                      Upload audio
                    </Button>
                  </div>

                  {parsedScript.length > 0 && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-1.5 text-[11px]"
                        onClick={() => downloadTextArtifact(buildWebVttFromScript(scriptText), `meeting_${meetingId}.vtt`, "text/vtt;charset=utf-8")}
                      >
                        .VTT
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-1.5 text-[11px]"
                        onClick={() => downloadTextArtifact(buildSrtFromScript(scriptText), `meeting_${meetingId}.srt`, "text/plain;charset=utf-8")}
                      >
                        .SRT
                      </Button>
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {editingScript ? (
                    <div className="space-y-2 h-full flex flex-col">
                      <Textarea
                        value={scriptDraft}
                        onChange={(e) => setScriptDraft(e.target.value)}
                        rows={11}
                        placeholder="[00:05] Nguyễn Văn A (VI): Xin chào mọi người..."
                        className="text-xs font-mono flex-1"
                        data-testid="edit-script-textarea"
                      />
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="ghost" onClick={() => setEditingScript(false)}>Hủy</Button>
                        <Button type="button" size="sm" disabled={isSavingScript} onClick={() => void handleSaveEditedScript()} className="gap-1">
                          <Save className="size-3.5" />
                          {isSavingScript ? "Đang lưu..." : "Lưu kịch bản"}
                        </Button>
                      </div>
                    </div>
                  ) : parsedScript.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center text-xs text-muted-foreground py-8 space-y-2">
                      <ScrollText className="size-8 opacity-30" />
                      <p>Cuộc họp này chưa có kịch bản.</p>
                      <p className="text-[11px] opacity-80">
                        Bật Live CC khi họp hoặc bấm <strong>AI Chép lời</strong> / nút Sửa để tạo kịch bản & phụ đề.
                      </p>
                    </div>
                  ) : (
                    parsedScript.map((cue, index) => {
                      const nextStart = parsedScript[index + 1]?.timestampSec ?? Number.POSITIVE_INFINITY;
                      const isActiveCue =
                        isPlayerVisible &&
                        currentVideoTime >= cue.timestampSec &&
                        currentVideoTime < nextStart;
                      return (
                        <button
                          key={cue.id}
                          type="button"
                          onClick={() => {
                            if (videoRef.current) {
                              videoRef.current.currentTime = cue.timestampSec;
                              void videoRef.current.play().catch(() => undefined);
                            }
                          }}
                          className={`w-full text-left rounded-lg border p-2 text-xs transition-colors space-y-0.5 ${
                            isActiveCue
                              ? "border-emerald-500 bg-emerald-500/10"
                              : "border-border/60 bg-background hover:bg-accent/50"
                          }`}
                          data-testid={`script-cue-${index}`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-foreground truncate">{cue.speaker}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {cue.language && (
                                <Badge variant="outline" className="text-[10px] px-1 py-0 font-mono">
                                  {cue.language}
                                </Badge>
                              )}
                              <span className="font-mono text-emerald-600 dark:text-emerald-400">{cue.timeLabel}</span>
                            </div>
                          </div>
                          <p className="text-foreground/90 leading-relaxed whitespace-pre-wrap">{cue.text}</p>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">Tóm tắt AI từ Script / Notes</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSummarizing}
                    onClick={() => void handleSummarizeMeeting(true)}
                    className="h-7 px-2 text-[11px] gap-1"
                  >
                    <RefreshCw className={`size-3 ${isSummarizing ? "animate-spin" : ""}`} />
                    Tạo lại
                  </Button>
                </div>
                {isSummarizing ? (
                  <p className="text-muted-foreground py-6 text-center">Đang tổng hợp nội dung cuộc họp...</p>
                ) : aiSummary ? (
                  <div className="space-y-3">
                    <div className="rounded-lg border bg-background p-2.5 leading-relaxed whitespace-pre-wrap">
                      {aiSummary.overview}
                    </div>
                    {aiSummary.keyDecisions?.length > 0 && (
                      <div>
                        <div className="font-semibold mb-1">Quyết định chính:</div>
                        <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                          {aiSummary.keyDecisions.map((d, i) => <li key={i}>{d}</li>)}
                        </ul>
                      </div>
                    )}
                    {aiSummary.actionItems?.length > 0 && (
                      <div>
                        <div className="font-semibold mb-1">Action items:</div>
                        <ul className="space-y-1">
                          {aiSummary.actionItems.map((item, i) => (
                            <li key={i} className="rounded border bg-background p-2">
                              <div className="font-medium text-foreground">{item.title}</div>
                              {item.assigneeName && <div className="text-[11px] text-muted-foreground">Phụ trách: {item.assigneeName}</div>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-muted-foreground py-6 text-center">Bấm nút Tạo lại để phân tích kịch bản cuộc họp.</p>
                )}
              </div>
            )}
          </div>
        </div>
        <DialogFooter className="gap-2">
          {state === "error" && (
            <Button variant="outline" onClick={() => setListVersion((version) => version + 1)}>
              {t("common.retry", { defaultValue: "Thử lại" })}
            </Button>
          )}
          {isPlayerVisible && video && (
            <Button asChild variant="outline" data-testid="download-recording-btn">
              <a href={video.url} download={`meeting_${meetingId}_recording.${video.type.startsWith("video/mp4") ? "mp4" : "webm"}`}>
                <Download className="size-4" />
                {t("meetings.download_recording", { defaultValue: "Tải video" })}
              </a>
            </Button>
          )}
          {state === "local" && chosen?.local && localPlaybackBlob && meeting?.isHost && (
            <Button disabled={busy} onClick={() => { if (chosen.local && localPlaybackBlob) void synchronize({ ...chosen.local, blob: localPlaybackBlob }, getSessionGeneration()); }} data-testid="retry-local-b2-upload-btn">
              {t("meetings.retry_recording_upload", { defaultValue: "Thử tải lên lại" })}
            </Button>
          )}
          {meeting?.isHost && currentUserId && state !== "denied" && (
            <>
              <Button variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>
                <Upload className="size-4" />
                {t("meetings.import_recording", { defaultValue: "Nhập tệp ghi hình" })}
              </Button>
              <input data-testid="custom-recording-upload-input" ref={fileInput} type="file" accept="video/webm,video/mp4" className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  void importRecording(file);
                }} />
            </>
          )}
          <input
            data-testid="audio-transcribe-upload-input"
            ref={audioTranscribeInput}
            type="file"
            accept="audio/*,video/webm,video/mp4"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void handleTranscribeRecording(f);
            }}
          />
          <Button variant="ghost" onClick={onClose}>{t("common.close", { defaultValue: "Đóng" })}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
