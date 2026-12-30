import React, { useState, useEffect, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  MessageSquare,
  Send,
  Loader2,
  FileText,
  Wifi,
  WifiOff,
  User,
  Paperclip,
  Reply,
  X,
  CornerDownRight,
  Image as ImageIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmojiPickerPopover } from "@/components/chat/EmojiPickerPopover";
import { projectChatService } from "@/services/project-chat.service";
import { projectFilesService } from "@/services/project-files.service";
import { useAuthStore } from "@/stores/auth.store";
import { profileService } from "@/services/profile.service";
import { getApiErrorMessage } from "@/lib/http";
import { saveBlob } from "@/lib/download";
import { authStorage } from "@/lib/storage";
import { compressImageForUpload } from "@/lib/image-compress";
import type { RealtimeAccessLossReason } from "@/lib/realtime-access";
import type { ProjectChatMessage } from "@/types/collab";

interface ProjectChatTabProps {
  projectId: number;
  isArchived?: boolean;
  currentUserId?: number | null;
  hideHeader?: boolean;
  embedded?: boolean;
}

// Max time a pending history request blocks silent polls (guards against a hung request).
const IN_FLIGHT_MAX_MS = 15000;
// While the STOMP socket is healthy, polling is only a safety net for half-open proxies.
const CONNECTED_POLL_MS = 15000;
const DISCONNECTED_POLL_MS = 2000;
const SINCE_PAGE_SIZE = 100;
const IMAGE_FILE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;

function isImageAttachment(fileName?: string): boolean {
  return Boolean(fileName && IMAGE_FILE_EXT_RE.test(fileName.trim()));
}

function parseQuotedMessageContent(raw: string): {
  quote?: { senderName: string; snippet: string };
  body: string;
} {
  const match = raw.match(/^> ↩ \*\*([^*\n]+)\*\*:\s*([^\n]*)\n---\n([\s\S]*)$/);
  if (!match) {
    return { body: raw };
  }
  return {
    quote: {
      senderName: match[1].trim(),
      snippet: match[2].trim(),
    },
    body: match[3],
  };
}

function ChatInlineImagePreview({
  projectId,
  fileId,
  fileName,
  onOpenLightbox,
}: {
  projectId: number;
  fileId: number;
  fileName: string;
  onOpenLightbox: (url: string, name: string) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (typeof projectFilesService.downloadFileBlob !== "function") {
      return;
    }
    void projectFilesService
      .downloadFileBlob(projectId, fileId)
      .then((blob) => {
        if (!active || !blob?.size) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [projectId, fileId]);

  if (failed || !previewUrl) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={() => onOpenLightbox(previewUrl, fileName)}
      className="mt-2 block overflow-hidden rounded-lg border border-current/20 bg-black/10 hover:opacity-95 transition-opacity max-w-[260px]"
      title={`Xem ảnh ${fileName}`}
      data-testid={`chat-inline-image-${fileId}`}
    >
      <img
        src={previewUrl}
        alt={fileName}
        className="max-h-48 w-auto object-contain rounded-lg"
      />
    </button>
  );
}

export const ProjectChatTab: React.FC<ProjectChatTabProps> = ({
  projectId,
  isArchived = false,
  currentUserId: propUserId,
  hideHeader = false,
  embedded = false,
}) => {
  const { t } = useTranslation();
  const token = useAuthStore((state) => state.accessToken);
  const [currentUserId, setCurrentUserId] = useState<number | null>(propUserId ?? null);
  const [messages, setMessages] = useState<ProjectChatMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isConnected, setIsConnected] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendingStatus, setSendingStatus] = useState<string | null>(null);
  const [accessRevoked, setAccessRevoked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingFilePreviewUrl, setPendingFilePreviewUrl] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ProjectChatMessage | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const activeProjectIdRef = useRef(projectId);
  activeProjectIdRef.current = projectId;
  const projectEpochRef = useRef(0);
  const requestSeqRef = useRef(0);
  // Tracks the request currently awaiting a response so background polls never supersede it.
  const inFlightRef = useRef<{ seq: number; startedAt: number } | null>(null);
  const sinceInFlightRef = useRef(false);
  const sinceSupportedRef = useRef(true);
  const isConnectedRef = useRef(isConnected);
  isConnectedRef.current = isConnected;
  const lastMessageIdRef = useRef<number | null>(null);
  const stompConfirmedIdsRef = useRef<Set<number>>(new Set());
  const stompWaitersRef = useRef<Map<number, (confirmed: boolean) => void>>(new Map());

  const waitForStompBroadcast = useCallback((messageId: number, timeoutMs = 3500): Promise<boolean> => {
    if (stompConfirmedIdsRef.current.has(messageId)) {
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const prevWaiter = stompWaitersRef.current.get(messageId);
      if (prevWaiter) {
        prevWaiter(false);
      }
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        stompWaitersRef.current.delete(messageId);
        resolve(false);
      }, timeoutMs);
      stompWaitersRef.current.set(messageId, (confirmed: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        stompWaitersRef.current.delete(messageId);
        resolve(confirmed);
      });
    });
  }, []);

  useEffect(() => {
    if (!pendingFile || !pendingFile.type.startsWith("image/")) {
      setPendingFilePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPendingFilePreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [pendingFile]);

  useEffect(() => {
    if (propUserId) {
      setCurrentUserId(propUserId);
    } else {
      void profileService.getMe()
        .then((res) => {
          if (res.data?.id) {
            setCurrentUserId(res.data.id);
          }
        })
        .catch(() => {
          // ignore profile fetch failure in chat tab
        });
    }
  }, [propUserId]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    messagesEndRef.current?.scrollIntoView?.({ behavior });
  };

  const fetchHistory = useCallback(
    async (isCancelled?: () => boolean, silent = false) => {
      const targetProjectId = projectId;
      const targetEpoch = projectEpochRef.current;
      if (silent) {
        // A silent poll must not invalidate a request that is still waiting for its response,
        // otherwise a slow API (> poll interval) would discard every response forever.
        const inFlight = inFlightRef.current;
        if (inFlight && Date.now() - inFlight.startedAt < IN_FLIGHT_MAX_MS) {
          return;
        }
      }
      const seq = ++requestSeqRef.current;
      inFlightRef.current = { seq, startedAt: Date.now() };
      const isStale = () =>
        Boolean(isCancelled?.()) ||
        activeProjectIdRef.current !== targetProjectId ||
        projectEpochRef.current !== targetEpoch ||
        requestSeqRef.current !== seq;

      if (!silent) {
        setIsLoadingHistory(true);
        setError(null);
      }
      try {
        const res = await projectChatService.getMessages(targetProjectId, 0, 50);
        if (isStale()) {
          return;
        }
        if (res.data?.content) {
          // Reverse because history is returned in desc order
          const items = [...res.data.content].reverse();
          const nextLastId = items.length > 0 ? items[items.length - 1].id : null;
          const hasNewLastMessage = nextLastId !== null && nextLastId !== lastMessageIdRef.current;
          lastMessageIdRef.current = nextLastId;
          setMessages((prev) => {
            if (
              silent &&
              prev.length === items.length &&
              prev.every((m, idx) => m.id === items[idx].id && m.content === items[idx].content && m.fileId === items[idx].fileId)
            ) {
              return prev;
            }
            return items;
          });
          setAccessRevoked(false);
          if (!silent || hasNewLastMessage) {
            setTimeout(() => {
              if (!isStale()) {
                scrollToBottom(silent ? "smooth" : "auto");
              }
            }, 100);
          }
        }
      } catch (err: unknown) {
        if (isStale()) {
          return;
        }
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 403 || status === 404) {
          setMessages([]);
          setInputValue("");
          setAccessRevoked(true);
          setError(t("chat.access_revoked", { defaultValue: "Bạn không còn quyền truy cập phòng trò chuyện dự án này." }));
        } else if (!silent) {
          const msg = getApiErrorMessage(err) || "Failed to load chat history";
          setError(msg);
        }
      } finally {
        if (inFlightRef.current?.seq === seq) {
          inFlightRef.current = null;
        }
        if (!silent && !isStale()) {
          setIsLoadingHistory(false);
        }
      }
    },
    [projectId, t],
  );

  // Cheap incremental sync: ask only for messages newer than the last known id.
  // Falls back to a full silent history refresh when the endpoint is unavailable or on any error
  // (the full path also owns access-revoked handling).
  const syncNewMessages = useCallback(
    async (isCancelled: () => boolean) => {
      const afterId = lastMessageIdRef.current;
      if (afterId === null || !sinceSupportedRef.current) {
        await fetchHistory(isCancelled, true);
        return;
      }
      if (sinceInFlightRef.current) {
        return;
      }

      const targetProjectId = projectId;
      const targetEpoch = projectEpochRef.current;
      const isStale = () =>
        isCancelled() ||
        activeProjectIdRef.current !== targetProjectId ||
        projectEpochRef.current !== targetEpoch;

      sinceInFlightRef.current = true;
      try {
        const res = await projectChatService.getMessagesSince(targetProjectId, afterId, SINCE_PAGE_SIZE);
        if (isStale()) {
          return;
        }
        const incoming = res.data ?? [];
        if (incoming.length === 0) {
          return;
        }
        if (incoming.length >= SINCE_PAGE_SIZE) {
          // Large gap (e.g. tab was asleep): resync from the latest page instead of paging forward.
          sinceInFlightRef.current = false;
          await fetchHistory(isCancelled, true);
          return;
        }
        const newestId = incoming.reduce((max, m) => (m.id > max ? m.id : max), afterId);
        lastMessageIdRef.current = newestId;
        setMessages((prev) => {
          const known = new Set(prev.map((m) => m.id));
          const fresh = incoming.filter((m) => !known.has(m.id));
          return fresh.length === 0 ? prev : [...prev, ...fresh];
        });
        setTimeout(() => {
          if (!isStale()) {
            scrollToBottom("smooth");
          }
        }, 100);
      } catch (err: unknown) {
        if (isStale()) {
          return;
        }
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 404 || status === 405) {
          // Older backend without the endpoint: stop trying for this project.
          sinceSupportedRef.current = false;
        }
        sinceInFlightRef.current = false;
        await fetchHistory(isCancelled, true);
      } finally {
        sinceInFlightRef.current = false;
      }
    },
    [fetchHistory, projectId],
  );

  // Fetch initial history and reset transient project state on project switch
  useEffect(() => {
    let cancelled = false;
    projectEpochRef.current += 1;
    requestSeqRef.current += 1;
    inFlightRef.current = null;
    sinceInFlightRef.current = false;
    sinceSupportedRef.current = true;
    lastMessageIdRef.current = null;
    stompConfirmedIdsRef.current.clear();
    for (const waiter of stompWaitersRef.current.values()) {
      waiter(false);
    }
    stompWaitersRef.current.clear();
    setMessages([]);
    setInputValue("");
    setPendingFile(null);
    setReplyingTo(null);
    setLightboxImage(null);
    setError(null);
    setIsConnected(false);
    setIsSending(false);
    setSendingStatus(null);
    setAccessRevoked(false);
    void fetchHistory(() => cancelled);
    const waiters = stompWaitersRef.current;
    return () => {
      cancelled = true;
      projectEpochRef.current += 1;
      for (const waiter of waiters.values()) {
        waiter(false);
      }
      waiters.clear();
    };
  }, [fetchHistory]);

  // Connect WebSocket STOMP
  useEffect(() => {
    if (!token || accessRevoked) {
      setIsConnected(false);
      return;
    }

    let disposed = false;
    const targetProjectId = projectId;
    const targetEpoch = projectEpochRef.current;

    const stompClient = projectChatService.createStompClient(
      targetProjectId,
      token,
      (incomingMessage) => {
        if (
          disposed ||
          activeProjectIdRef.current !== targetProjectId ||
          projectEpochRef.current !== targetEpoch
        ) {
          return;
        }
        stompConfirmedIdsRef.current.add(incomingMessage.id);
        if (lastMessageIdRef.current === null || incomingMessage.id > lastMessageIdRef.current) {
          lastMessageIdRef.current = incomingMessage.id;
        }
        const waiter = stompWaitersRef.current.get(incomingMessage.id);
        if (waiter) {
          waiter(true);
        }
        setMessages((prev) => {
          // Avoid duplicate messages if already present
          if (prev.some((m) => m.id === incomingMessage.id)) return prev;
          return [...prev, incomingMessage];
        });
        setTimeout(() => {
          if (!disposed && activeProjectIdRef.current === targetProjectId) {
            scrollToBottom("smooth");
          }
        }, 50);
      },
      (connected, reason?: RealtimeAccessLossReason) => {
        if (
          disposed ||
          activeProjectIdRef.current !== targetProjectId ||
          projectEpochRef.current !== targetEpoch
        ) {
          return;
        }
        setIsConnected(connected);
        if (!connected && reason === "PROJECT_ACCESS_REVOKED") {
          // Invalidate already-authorized HTTP writes/history still in flight, not just the socket.
          projectEpochRef.current += 1;
          requestSeqRef.current += 1;
          setIsLoadingHistory(false);
          setMessages([]);
          setInputValue("");
          setAccessRevoked(true);
          setError(t("chat.access_revoked", { defaultValue: "Bạn không còn quyền truy cập phòng trò chuyện dự án này." }));
        } else if (!connected && (reason === "SESSION_REVOKED" || reason === "AUTH_EXPIRED")) {
          if (reason === "SESSION_REVOKED") projectEpochRef.current += 1;
          requestSeqRef.current += 1;
          setIsLoadingHistory(false);
          setMessages([]);
          setInputValue("");
        } else if (connected) {
          setError(null);
        }
      },
      {
        getToken: () => authStorage.getAccessToken() ?? useAuthStore.getState().accessToken,
        onReconnect: () => {
          if (
            !disposed &&
            activeProjectIdRef.current === targetProjectId &&
            projectEpochRef.current === targetEpoch
          ) {
            void fetchHistory(() => disposed, true);
          }
        },
      },
    );

    return () => {
      disposed = true;
      void stompClient.deactivate();
    };
  }, [projectId, token, accessRevoked, fetchHistory, t]);

  // Always-on lightweight live sync + immediate refresh when switching back to tab/window
  // (resilient against half-open/zombie WebSocket proxies behind Hugging Face Spaces)
  useEffect(() => {
    if (!token || accessRevoked) {
      return;
    }
    let cancelled = false;
    const pollMs = isConnected ? CONNECTED_POLL_MS : DISCONNECTED_POLL_MS;
    const syncNow = () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      void syncNewMessages(() => cancelled);
    };
    const timer = window.setInterval(syncNow, pollMs);
    const handleWakeSync = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        syncNow();
      }
    };
    window.addEventListener("focus", handleWakeSync);
    document.addEventListener("visibilitychange", handleWakeSync);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", handleWakeSync);
      document.removeEventListener("visibilitychange", handleWakeSync);
    };
  }, [token, isConnected, accessRevoked, syncNewMessages]);

  const handleInsertEmoji = (emoji: string) => {
    const el = textInputRef.current;
    if (el && typeof el.selectionStart === "number" && typeof el.selectionEnd === "number") {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = inputValue.slice(0, start) + emoji + inputValue.slice(end);
      setInputValue(next);
      setTimeout(() => {
        el.focus();
        el.setSelectionRange(start + emoji.length, start + emoji.length);
      }, 0);
      return;
    }
    setInputValue((prev) => `${prev}${emoji}`);
    textInputRef.current?.focus();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (isArchived || accessRevoked || isSending) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const blobFile = item.getAsFile();
        if (blobFile) {
          e.preventDefault();
          const ext = blobFile.type.split("/")[1] || "png";
          const namedFile =
            blobFile.name && blobFile.name !== "image.png"
              ? blobFile
              : new File([blobFile], `screenshot-${Date.now()}.${ext}`, { type: blobFile.type });
          setPendingFile(namedFile);
          break;
        }
      }
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const rawText = inputValue.trim();
    if ((!rawText && !pendingFile) || isSending || isArchived || accessRevoked) return;

    const targetProjectId = projectId;
    const targetEpoch = projectEpochRef.current;
    setIsSending(true);
    setSendingStatus(
      pendingFile
        ? t("chat.uploading_attachment", { defaultValue: "Đang tải tệp lên máy chủ..." })
        : t("chat.sending_sync", { defaultValue: "Đang gửi & xác nhận đồng bộ..." })
    );
    setError(null);
    setTimeout(() => scrollToBottom("smooth"), 30);

    try {
      let uploadedFileId: number | undefined;
      if (pendingFile) {
        const fileToUpload = await compressImageForUpload(pendingFile);
        const uploadRes = await projectFilesService.uploadFile(
          targetProjectId,
          fileToUpload,
          "Chat attachment"
        );
        if (
          activeProjectIdRef.current !== targetProjectId ||
          projectEpochRef.current !== targetEpoch
        ) {
          return;
        }
        uploadedFileId = uploadRes.data?.id;
      }

      setSendingStatus(t("chat.sending_sync", { defaultValue: "Đang gửi & xác nhận đồng bộ..." }));
      const baseBody = rawText || pendingFile?.name || "";
      const finalContent = replyingTo
        ? `> ↩ **${replyingTo.senderName}**: ${parseQuotedMessageContent(replyingTo.content).body.replace(/\s+/g, " ").slice(0, 120)}\n---\n${baseBody}`
        : baseBody;

      const res = await projectChatService.sendMessage(targetProjectId, {
        content: finalContent,
        messageType: uploadedFileId ? "FILE" : "TEXT",
        fileId: uploadedFileId,
      });
      if (
        activeProjectIdRef.current !== targetProjectId ||
        projectEpochRef.current !== targetEpoch
      ) {
        return;
      }
      if (!res.data) {
        setError("Failed to send message");
        return;
      }

      const sent = res.data;
      if (isConnectedRef.current) {
        setSendingStatus(
          t("chat.waiting_delivery", { defaultValue: "Đang chờ xác nhận đồng bộ thời gian thực..." })
        );
        const stompConfirmed = await waitForStompBroadcast(sent.id, 1800);
        if (
          activeProjectIdRef.current !== targetProjectId ||
          projectEpochRef.current !== targetEpoch
        ) {
          return;
        }
        if (!stompConfirmed) {
          const verifyRes = await projectChatService.getMessages(targetProjectId, 0, 50);
          if (
            activeProjectIdRef.current !== targetProjectId ||
            projectEpochRef.current !== targetEpoch
          ) {
            return;
          }
          const verifiedItems = verifyRes.data?.content ? [...verifyRes.data.content].reverse() : [];
          if (!verifiedItems.some((m) => m.id === sent.id)) {
            setError("Tin nhắn chưa được xác nhận đồng bộ trên kênh dự án. Vui lòng thử lại.");
            return;
          }
          lastMessageIdRef.current = verifiedItems[verifiedItems.length - 1].id;
          setMessages(verifiedItems);
        } else {
          if (lastMessageIdRef.current === null || sent.id > lastMessageIdRef.current) {
            lastMessageIdRef.current = sent.id;
          }
          setMessages((prev) => {
            if (prev.some((m) => m.id === sent.id)) return prev;
            return [...prev, sent];
          });
        }
      } else {
        if (lastMessageIdRef.current === null || sent.id > lastMessageIdRef.current) {
          lastMessageIdRef.current = sent.id;
        }
        setMessages((prev) => {
          if (prev.some((m) => m.id === sent.id)) return prev;
          return [...prev, sent];
        });
      }

      setInputValue("");
      setPendingFile(null);
      setReplyingTo(null);
      setTimeout(() => scrollToBottom("smooth"), 50);
    } catch (err: unknown) {
      if (
        activeProjectIdRef.current !== targetProjectId ||
        projectEpochRef.current !== targetEpoch
      ) {
        return;
      }
      const msg = getApiErrorMessage(err) || "Failed to send message";
      setError(msg);
    } finally {
      if (
        activeProjectIdRef.current === targetProjectId &&
        projectEpochRef.current === targetEpoch
      ) {
        setIsSending(false);
        setSendingStatus(null);
      }
    }
  };

  return (
    <div
      className={embedded ? "flex-1 flex flex-col h-full min-h-0" : "space-y-4 py-4"}
      data-testid="project-chat-tab"
    >
      {/* Header bar */}
      {!hideHeader && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <MessageSquare className="h-6 w-6 text-primary" />
              {t("chat.chat_room_title", { defaultValue: "Phòng Trò Chuyện Dự Án" })}
            </h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              {t("chat.chat_room_subtitle", { defaultValue: "Trao đổi và thảo luận nhóm theo thời gian thực" })}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isConnected ? (
              <Badge variant="outline" className="gap-1 border-emerald-500/30 text-emerald-600 bg-emerald-500/10">
                <Wifi className="h-3.5 w-3.5" />
                {t("chat.connected", { defaultValue: "Đã kết nối" })}
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1 border-amber-500/30 text-amber-600 bg-amber-500/10">
                <WifiOff className="h-3.5 w-3.5" />
                {t("chat.connecting", { defaultValue: "Đang kết nối..." })}
              </Badge>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive shrink-0">
          {error}
        </div>
      )}

      {/* Chat Container Card */}
      <Card
        className={
          embedded
            ? "border-0 shadow-none bg-transparent flex flex-col flex-1 min-h-0 rounded-none"
            : "border-muted/60 shadow-sm flex flex-col h-[600px]"
        }
      >
        {!embedded && (
          <CardHeader className="pb-3 border-b border-border/40 bg-muted/10 shrink-0">
            <CardTitle className="text-sm font-semibold flex items-center justify-between">
              <span>{t("chat.tab_title", { defaultValue: "Kênh Trò Chuyện" })}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {t("chat.members_count", { count: messages.length, defaultValue: `${messages.length} tin nhắn` })}
              </span>
            </CardTitle>
          </CardHeader>
        )}

        {/* Messages Stream */}
        <CardContent className="flex-1 p-4 overflow-y-auto space-y-4">
          {isLoadingHistory && messages.length === 0 ? (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin mr-2" />
              {t("chat.loading", { defaultValue: "Đang tải tin nhắn..." })}
            </div>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
              <MessageSquare className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-base font-medium">{t("chat.empty_messages", { defaultValue: "Chưa có tin nhắn nào. Hãy bắt đầu cuộc trò chuyện!" })}</p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMe = currentUserId && msg.senderId === currentUserId;
              const parsed = parseQuotedMessageContent(msg.content);
              return (
                <div
                  key={msg.id}
                  className={`group flex items-start gap-2.5 ${isMe ? "flex-row-reverse" : "flex-row"}`}
                >
                  {/* Avatar */}
                  <div className="h-8 w-8 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 overflow-hidden text-xs font-semibold text-primary">
                    {msg.senderAvatarUrl ? (
                      <img
                        src={msg.senderAvatarUrl}
                        alt={msg.senderName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      msg.senderName?.charAt(0).toUpperCase() || <User className="h-4 w-4" />
                    )}
                  </div>

                  {/* Bubble */}
                  <div className={`max-w-[85%] sm:max-w-[70%] min-w-0 space-y-1 flex flex-col ${isMe ? "items-end text-right" : "items-start text-left"}`}>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground px-1">
                      <span className="font-medium text-foreground">{msg.senderName}</span>
                      <span>•</span>
                      <time>{new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
                    </div>

                    <div className="relative max-w-full">
                      <div
                        className={`p-3 rounded-xl text-sm leading-relaxed shadow-sm inline-block text-left max-w-full ${
                          isMe
                            ? "bg-primary text-primary-foreground rounded-tr-xs"
                            : "bg-muted/60 text-foreground border border-border/40 rounded-tl-xs"
                        }`}
                      >
                        {parsed.quote && (
                          <div
                            className={`mb-2 rounded-lg px-2.5 py-1.5 text-xs border-l-2 space-y-0.5 ${
                              isMe
                                ? "bg-black/15 border-primary-foreground/70 text-primary-foreground/90"
                                : "bg-background/70 border-primary text-muted-foreground"
                            }`}
                          >
                            <div className="font-semibold flex items-center gap-1 text-[11px]">
                              <CornerDownRight className="h-3 w-3 shrink-0" />
                              <span>{parsed.quote.senderName}</span>
                            </div>
                            <p className="line-clamp-2 opacity-90">{parsed.quote.snippet}</p>
                          </div>
                        )}

                        <p className="whitespace-pre-wrap break-words">{parsed.body}</p>

                        {msg.fileId && msg.fileName && isImageAttachment(msg.fileName) && (
                          <ChatInlineImagePreview
                            projectId={projectId}
                            fileId={msg.fileId}
                            fileName={msg.fileName}
                            onOpenLightbox={(url, name) => setLightboxImage({ url, name })}
                          />
                        )}

                        {msg.fileId && msg.fileName && (
                          <div className="mt-2 pt-2 border-t border-current/20 flex items-center gap-2 text-xs">
                            <FileText className="h-4 w-4 shrink-0" />
                            <button
                              type="button"
                              onClick={() => {
                                const targetProjectId = projectId;
                                const targetEpoch = projectEpochRef.current;
                                void projectFilesService
                                  .downloadFileBlob(targetProjectId, msg.fileId!)
                                  .then((blob) => saveBlob(blob, msg.fileName!))
                                  .catch((err: unknown) => {
                                    if (
                                      activeProjectIdRef.current === targetProjectId &&
                                      projectEpochRef.current === targetEpoch
                                    ) {
                                      setError(getApiErrorMessage(err) || "Download failed");
                                    }
                                  });
                              }}
                              className="underline truncate hover:opacity-80 cursor-pointer bg-transparent border-0 p-0 text-inherit"
                            >
                              {msg.fileName}
                            </button>
                          </div>
                        )}
                      </div>

                      {!isArchived && !accessRevoked && (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingTo(msg);
                            textInputRef.current?.focus();
                          }}
                          className={`absolute -top-3 ${
                            isMe ? "-left-3" : "-right-3"
                          } opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity h-7 w-7 rounded-full border border-border/70 bg-card hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground shadow-sm`}
                          title="Trả lời trích dẫn"
                          data-testid={`project-reply-btn-${msg.id}`}
                        >
                          <Reply className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          {isSending && sendingStatus && (
            <div className="flex justify-end" data-testid="project-msg-sending-indicator">
              <div className="max-w-[85%] sm:max-w-[70%] rounded-xl rounded-tr-xs bg-primary/75 text-primary-foreground p-3 text-sm leading-relaxed shadow-xs space-y-2">
                {inputValue.trim() && (
                  <p className="whitespace-pre-wrap break-words">{inputValue.trim()}</p>
                )}
                {pendingFilePreviewUrl && (
                  <img
                    src={pendingFilePreviewUrl}
                    alt={pendingFile?.name || "Uploading image"}
                    className="max-h-48 max-w-full rounded-lg object-contain opacity-85 border border-primary-foreground/20"
                  />
                )}
                <div className="flex items-center justify-end gap-1.5 text-[11px] text-primary-foreground/85">
                  <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                  <span className="truncate">
                    {sendingStatus}
                    {pendingFile && !pendingFilePreviewUrl ? ` (${pendingFile.name})` : ""}
                  </span>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </CardContent>

        {/* Input Bar */}
        <div className="p-3 border-t border-border/40 bg-background shrink-0 space-y-2">
          {replyingTo && (
            <div
              className="flex items-center justify-between gap-2 rounded-lg border-l-2 border-primary bg-muted/50 px-3 py-1.5 text-xs"
              data-testid="project-reply-banner"
            >
              <div className="min-w-0">
                <div className="font-semibold text-primary flex items-center gap-1">
                  <Reply className="h-3 w-3" />
                  Đang trả lời {replyingTo.senderName}
                </div>
                <p className="truncate text-muted-foreground">
                  {parseQuotedMessageContent(replyingTo.content).body}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="text-muted-foreground hover:text-foreground shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {pendingFile && (
            <div
              className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-2.5 py-1.5 text-xs"
              data-testid="project-pending-attachment"
            >
              <div className="flex items-center gap-2 min-w-0">
                {pendingFilePreviewUrl ? (
                  <img
                    src={pendingFilePreviewUrl}
                    alt={pendingFile.name}
                    className="h-8 w-8 rounded object-cover border shrink-0"
                  />
                ) : (
                  <ImageIcon className="h-4 w-4 text-primary shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-medium truncate">{pendingFile.name}</div>
                  <div className="text-[10px] text-muted-foreground">
                    {(pendingFile.size / 1024).toFixed(1)} KB
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingFile(null)}
                className="text-muted-foreground hover:text-foreground shrink-0"
                aria-label="Gỡ tệp đính kèm"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <form onSubmit={handleSendMessage} className="flex items-center gap-1.5 sm:gap-2">
            <EmojiPickerPopover
              onSelect={handleInsertEmoji}
              disabled={isArchived || isSending || accessRevoked}
              testId="project-chat-emoji-btn"
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled={isArchived || isSending || accessRevoked}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
              title="Đính kèm ảnh hoặc tài liệu (hoặc dán Ctrl+V)"
              aria-label="Đính kèm tệp"
              data-testid="project-chat-attach-btn"
            >
              <Paperclip className="h-4 w-4" />
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) setPendingFile(f);
              }}
              data-testid="project-chat-file-input"
            />
            <Input
              ref={textInputRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onPaste={handlePaste}
              placeholder={isArchived ? t("chat.input_archived", { defaultValue: "Dự án đã lưu trữ, chỉ đọc" }) : t("chat.input_placeholder", { defaultValue: "Nhập tin nhắn hoặc dán ảnh... (Enter để gửi)" })}
              disabled={isArchived || isSending || accessRevoked}
              className="flex-1 bg-muted/20 border-muted"
            />
            <Button
              type="submit"
              disabled={(!inputValue.trim() && !pendingFile) || isSending || isArchived || accessRevoked}
              className="gap-1.5 shrink-0"
            >
              {isSending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">{t("chat.send", { defaultValue: "Gửi" })}</span>
                </>
              )}
            </Button>
          </form>
        </div>
      </Card>

      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="relative max-w-4xl max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={() => setLightboxImage(null)}
              className="absolute -top-3 -right-3 rounded-full h-8 w-8 shadow-lg"
            >
              <X className="h-4 w-4" />
            </Button>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              className="max-h-[85vh] max-w-full rounded-xl object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
