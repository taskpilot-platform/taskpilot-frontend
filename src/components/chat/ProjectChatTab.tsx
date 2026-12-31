import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  MessageSquare,
  Loader2,
  FileText,
  Wifi,
  WifiOff,
  User,
  Reply,
  X,
  CornerDownRight,
  Image as ImageIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmojiPickerPopover } from "@/components/chat/EmojiPickerPopover";
import { QUICK_REACTION_EMOJIS } from "@/components/chat/reactionEmojis";
import { ChatMessageMarkdown } from "@/components/chat/ChatMessageMarkdown";
import { TeamsRichComposer } from "@/components/chat/TeamsRichComposer";
import { ChatMeetingTimelineItem } from "@/components/chat/ChatMeetingTimelineItem";
import { MeetingRecordingModal } from "@/components/meetings/MeetingRecordingModal";
import {
  getDateDividerLabel,
  isDifferentCalendarDay,
  shouldGroupWithPrevious,
} from "@/components/chat/messageGrouping";
import { projectChatService } from "@/services/project-chat.service";
import { projectFilesService } from "@/services/project-files.service";
import { meetingService } from "@/services/meeting.service";
import { useAuthStore } from "@/stores/auth.store";
import { profileService } from "@/services/profile.service";
import { getApiErrorMessage } from "@/lib/http";
import { saveBlob } from "@/lib/download";
import { authStorage } from "@/lib/storage";
import { compressImageForUpload } from "@/lib/image-compress";
import type { RealtimeAccessLossReason } from "@/lib/realtime-access";
import type { ProjectChatMessage } from "@/types/collab";
import type { ProjectMeetingDto } from "@/types/meeting";

interface ProjectChatTabProps {
  projectId: number;
  isArchived?: boolean;
  currentUserId?: number | null;
  hideHeader?: boolean;
  embedded?: boolean;
  searchQuery?: string;
  onJoinMeeting?: (meetingId: number) => void;
  onActiveMeetingChange?: (meeting: ProjectMeetingDto | null) => void;
}

const IN_FLIGHT_MAX_MS = 15000;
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

function reactionSignature(list?: ProjectChatMessage["reactions"]): string {
  return (list || []).map((r) => `${r.emoji}:${r.count}:${r.userIds.join(",")}`).join("|");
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
      onClick={(e) => {
        e.stopPropagation();
        onOpenLightbox(previewUrl, fileName);
      }}
      className="mt-2 block overflow-hidden rounded-lg border border-black/10 dark:border-white/10 bg-black/5 hover:opacity-95 transition-opacity max-w-[260px]"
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

type TimelineItem =
  | { kind: "MESSAGE"; sortMs: number; key: string; createdAt: string; message: ProjectChatMessage }
  | { kind: "MEETING"; sortMs: number; key: string; createdAt: string; meeting: ProjectMeetingDto };

export const ProjectChatTab: React.FC<ProjectChatTabProps> = ({
  projectId,
  isArchived = false,
  currentUserId: propUserId,
  hideHeader = false,
  embedded = false,
  searchQuery = "",
  onJoinMeeting,
  onActiveMeetingChange,
}) => {
  const { t, i18n } = useTranslation();
  const token = useAuthStore((state) => state.accessToken);
  const [currentUserId, setCurrentUserId] = useState<number | null>(propUserId ?? null);
  const [messages, setMessages] = useState<ProjectChatMessage[]>([]);
  const [meetings, setMeetings] = useState<ProjectMeetingDto[]>([]);
  const [selectedRecordingMeeting, setSelectedRecordingMeeting] = useState<ProjectMeetingDto | null>(null);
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
  const [activeMessageId, setActiveMessageId] = useState<number | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const activeProjectIdRef = useRef(projectId);
  activeProjectIdRef.current = projectId;
  const projectEpochRef = useRef(0);
  const meetingsReqSeqRef = useRef(0);
  const requestSeqRef = useRef(0);
  const inFlightRef = useRef<{ seq: number; startedAt: number } | null>(null);
  const sinceInFlightRef = useRef(false);
  const sinceSupportedRef = useRef(true);
  const isConnectedRef = useRef(isConnected);
  isConnectedRef.current = isConnected;
  const lastMessageIdRef = useRef<number | null>(null);
  const stompConfirmedIdsRef = useRef<Set<number>>(new Set());
  const stompWaitersRef = useRef<Map<number, (confirmed: boolean) => void>>(new Map());
  const onActiveMeetingChangeRef = useRef(onActiveMeetingChange);
  onActiveMeetingChangeRef.current = onActiveMeetingChange;

  const normalizedFilter = searchQuery.trim().toLowerCase();
  const visibleMessages = useMemo(() => {
    if (!normalizedFilter) return messages;
    return messages.filter(
      (m) =>
        m.content?.toLowerCase().includes(normalizedFilter) ||
        m.senderName?.toLowerCase().includes(normalizedFilter) ||
        m.fileName?.toLowerCase().includes(normalizedFilter)
    );
  }, [messages, normalizedFilter]);

  const timelineItems = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = visibleMessages.map((msg) => ({
      kind: "MESSAGE",
      sortMs: new Date(msg.createdAt).getTime() || 0,
      key: `msg-${msg.id}`,
      createdAt: msg.createdAt,
      message: msg,
    }));

    if (!normalizedFilter) {
      for (const meeting of meetings) {
        const ts = meeting.endedAt || meeting.startedAt || meeting.scheduledStartTime || "";
        items.push({
          kind: "MEETING",
          sortMs: ts ? new Date(ts).getTime() || 0 : 0,
          key: `mtg-${meeting.id}`,
          createdAt: ts,
          meeting,
        });
      }
    }

    return items.sort((a, b) => a.sortMs - b.sortMs);
  }, [visibleMessages, meetings, normalizedFilter]);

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

  // Load project meetings safely (guarded so unit tests without meetingService mock never break)
  useEffect(() => {
    let active = true;
    const targetProjectId = projectId;
    const seq = ++meetingsReqSeqRef.current;
    setMeetings([]);
    setSelectedRecordingMeeting(null);
    onActiveMeetingChangeRef.current?.(null);

    if (typeof meetingService?.getMeetings !== "function") {
      return;
    }
    void meetingService
      .getMeetings(targetProjectId)
      .then((list) => {
        if (!active || activeProjectIdRef.current !== targetProjectId || meetingsReqSeqRef.current !== seq) {
          return;
        }
        const safeList = Array.isArray(list) ? list : [];
        setMeetings(safeList);
        const activeMtg = safeList.find((m) => m.status === "ACTIVE") || null;
        onActiveMeetingChangeRef.current?.(activeMtg);
      })
      .catch(() => {
        if (active && activeProjectIdRef.current === targetProjectId && meetingsReqSeqRef.current === seq) {
          setMeetings([]);
          onActiveMeetingChangeRef.current?.(null);
        }
      });

    return () => {
      active = false;
    };
  }, [projectId]);

  const fetchHistory = useCallback(
    async (isCancelled?: () => boolean, silent = false) => {
      const targetProjectId = projectId;
      const targetEpoch = projectEpochRef.current;
      if (silent) {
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
          const items = [...res.data.content].reverse();
          const nextLastId = items.length > 0 ? items[items.length - 1].id : null;
          const hasNewLastMessage = nextLastId !== null && nextLastId !== lastMessageIdRef.current;
          lastMessageIdRef.current = nextLastId;
          setMessages((prev) => {
            if (
              silent &&
              prev.length === items.length &&
              prev.every(
                (m, idx) =>
                  m.id === items[idx].id &&
                  m.content === items[idx].content &&
                  m.fileId === items[idx].fileId &&
                  reactionSignature(m.reactions) === reactionSignature(items[idx].reactions)
              )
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
          setError(
            t("chat.access_revoked", {
              defaultValue: "Bạn không còn quyền truy cập phòng trò chuyện dự án này.",
            })
          );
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
    [projectId, t]
  );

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
          sinceSupportedRef.current = false;
        }
        sinceInFlightRef.current = false;
        await fetchHistory(isCancelled, true);
      } finally {
        sinceInFlightRef.current = false;
      }
    },
    [fetchHistory, projectId]
  );

  // Reset transient state on project switch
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
    setActiveMessageId(null);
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

  // Connect WebSocket STOMP (replace-in-place for reaction updates without scrolling!)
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
        const waiter = stompWaitersRef.current.get(incomingMessage.id);
        if (waiter) {
          waiter(true);
        }

        let isNewMessage = false;
        setMessages((prev) => {
          const existingIdx = prev.findIndex((m) => m.id === incomingMessage.id);
          if (existingIdx >= 0) {
            const copy = [...prev];
            copy[existingIdx] = incomingMessage;
            return copy;
          }
          // Ignore unknown older message updates (e.g. reaction on unpaged message)
          if (lastMessageIdRef.current !== null && incomingMessage.id < lastMessageIdRef.current) {
            return prev;
          }
          isNewMessage = true;
          return [...prev, incomingMessage];
        });

        if (lastMessageIdRef.current === null || incomingMessage.id > lastMessageIdRef.current) {
          lastMessageIdRef.current = incomingMessage.id;
        }

        if (isNewMessage) {
          setTimeout(() => {
            if (!disposed && activeProjectIdRef.current === targetProjectId) {
              scrollToBottom("smooth");
            }
          }, 50);
        }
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
          projectEpochRef.current += 1;
          requestSeqRef.current += 1;
          setIsLoadingHistory(false);
          setMessages([]);
          setInputValue("");
          setAccessRevoked(true);
          setError(
            t("chat.access_revoked", {
              defaultValue: "Bạn không còn quyền truy cập phòng trò chuyện dự án này.",
            })
          );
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
      }
    );

    return () => {
      disposed = true;
      void stompClient.deactivate();
    };
  }, [projectId, token, accessRevoked, fetchHistory, t]);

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

  const handleToggleReaction = async (messageId: number, emoji: string) => {
    if (isArchived || accessRevoked) return;
    const targetProjectId = projectId;
    const targetEpoch = projectEpochRef.current;
    try {
      const res = await projectChatService.toggleReaction(targetProjectId, messageId, emoji);
      if (activeProjectIdRef.current !== targetProjectId || projectEpochRef.current !== targetEpoch) {
        return;
      }
      if (res.data) {
        setMessages((prev) => prev.map((m) => (m.id === res.data!.id ? res.data! : m)));
      }
    } catch (err) {
      if (activeProjectIdRef.current === targetProjectId && projectEpochRef.current === targetEpoch) {
        setError(getApiErrorMessage(err) || "Không thể thả biểu cảm");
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

  const dateLabels = {
    today: t("chat.today", { defaultValue: "Hôm nay" }),
    yesterday: t("chat.yesterday", { defaultValue: "Hôm qua" }),
  };

  return (
    <div
      className={embedded ? "flex-1 flex flex-col h-full min-h-0 bg-background" : "space-y-4 py-4"}
      data-testid="project-chat-tab"
    >
      {!hideHeader && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <MessageSquare className="h-6 w-6 text-[#5B5FC7] dark:text-[#7F85F5]" />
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

      {embedded && !isConnected && !isLoadingHistory && !accessRevoked && (
        <div className="px-4 py-1 border-b border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] flex items-center justify-center gap-1.5 shrink-0">
          <WifiOff className="h-3 w-3 shrink-0" />
          <span>{t("chat.reconnecting", { defaultValue: "Đang kết nối lại..." })}</span>
        </div>
      )}

      {error && (
        <div className={embedded ? "mx-auto w-full max-w-[920px] px-3 sm:px-6 pt-2 shrink-0" : "shrink-0"}>
          <div className="rounded-md border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="ml-2 hover:opacity-70">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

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

        <CardContent className="flex-1 p-0 overflow-y-auto min-h-0">
          <div className="mx-auto w-full max-w-[920px] px-3 sm:px-6 pt-10 pb-4 flex flex-col min-h-full">
            {normalizedFilter && (
              <div className="mb-3 text-center text-[11px] text-muted-foreground">
                {visibleMessages.length === 0
                  ? t("chat.search_no_matches", { defaultValue: "Không tìm thấy tin nhắn phù hợp" })
                  : t("chat.search_loaded_hint", {
                      count: messages.length,
                      defaultValue: `Đang lọc trong ${messages.length} tin nhắn đã tải`,
                    })}
              </div>
            )}

            {isLoadingHistory && timelineItems.length === 0 ? (
              <div className="flex flex-1 items-center justify-center text-muted-foreground text-sm">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                {t("chat.loading", { defaultValue: "Đang tải tin nhắn..." })}
              </div>
            ) : timelineItems.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center text-muted-foreground py-12">
                <MessageSquare className="h-10 w-10 text-muted-foreground/30 mb-3" />
                <p className="text-sm font-medium">
                  {normalizedFilter
                    ? t("chat.search_no_matches", { defaultValue: "Không tìm thấy tin nhắn phù hợp" })
                    : t("chat.empty_messages", {
                        defaultValue: "Chưa có tin nhắn nào. Hãy bắt đầu cuộc trò chuyện!",
                      })}
                </p>
              </div>
            ) : (
              <>
                {messages.length === 0 && !normalizedFilter && (
                  <div className="mb-4 rounded-md border border-dashed border-border/70 bg-muted/20 py-3 px-4 text-center text-xs text-muted-foreground">
                    {t("chat.empty_messages", {
                      defaultValue: "Chưa có tin nhắn nào. Hãy bắt đầu cuộc trò chuyện!",
                    })}
                  </div>
                )}

                {timelineItems.map((item, idx) => {
                  const prevItem = idx > 0 ? timelineItems[idx - 1] : undefined;
                  const showDateDivider = isDifferentCalendarDay(prevItem?.createdAt, item.createdAt);
                  const dateLabel = showDateDivider
                    ? getDateDividerLabel(item.createdAt, dateLabels, i18n.language || "vi-VN")
                    : "";

                  if (item.kind === "MEETING") {
                    return (
                      <React.Fragment key={item.key}>
                        {showDateDivider && dateLabel && (
                          <div className="flex items-center gap-3 my-4">
                            <div className="h-px flex-1 bg-border/60" />
                            <span className="text-[11px] font-medium text-muted-foreground">
                              {dateLabel}
                            </span>
                            <div className="h-px flex-1 bg-border/60" />
                          </div>
                        )}
                        <ChatMeetingTimelineItem
                          meeting={item.meeting}
                          onJoin={onJoinMeeting}
                          onOpenRecap={(m) => setSelectedRecordingMeeting(m)}
                        />
                      </React.Fragment>
                    );
                  }

                  const msg = item.message;
                  if (msg.messageType === "SYSTEM") {
                    return (
                      <React.Fragment key={item.key}>
                        {showDateDivider && dateLabel && (
                          <div className="flex items-center gap-3 my-4">
                            <div className="h-px flex-1 bg-border/60" />
                            <span className="text-[11px] font-medium text-muted-foreground">
                              {dateLabel}
                            </span>
                            <div className="h-px flex-1 bg-border/60" />
                          </div>
                        )}
                        <div className="flex justify-center my-2">
                          <span className="text-[11px] text-muted-foreground bg-muted/60 rounded-full px-3 py-0.5 mx-auto">
                            {msg.content}
                          </span>
                        </div>
                      </React.Fragment>
                    );
                  }

                  const prevMsg = prevItem?.kind === "MESSAGE" ? prevItem.message : undefined;
                  const isMe = currentUserId !== null && msg.senderId === currentUserId;
                  const isGrouped =
                    !showDateDivider &&
                    shouldGroupWithPrevious(
                      prevMsg
                        ? {
                            senderId: prevMsg.senderId,
                            senderName: prevMsg.senderName,
                            createdAt: prevMsg.createdAt,
                            type: prevMsg.messageType,
                          }
                        : undefined,
                      {
                        senderId: msg.senderId,
                        senderName: msg.senderName,
                        createdAt: msg.createdAt,
                        type: msg.messageType,
                      }
                    );

                  const parsed = parseQuotedMessageContent(msg.content);
                  const timeText = new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  });

                  return (
                    <React.Fragment key={item.key}>
                      {showDateDivider && dateLabel && (
                        <div className="flex items-center gap-3 my-4">
                          <div className="h-px flex-1 bg-border/60" />
                          <span className="text-[11px] font-medium text-muted-foreground">
                            {dateLabel}
                          </span>
                          <div className="h-px flex-1 bg-border/60" />
                        </div>
                      )}

                      <div
                        className={`group flex ${isMe ? "justify-end" : "items-start gap-2.5"} ${
                          isGrouped ? "mt-1" : "mt-3.5"
                        }`}
                      >
                        {!isMe &&
                          (isGrouped ? (
                            <div className="w-8 shrink-0" />
                          ) : (
                            <div className="h-8 w-8 rounded-full bg-[#E8EBFA] dark:bg-[#3D3E66] text-[#5B5FC7] dark:text-[#C5C8FF] border border-border/60 flex items-center justify-center shrink-0 overflow-hidden text-xs font-semibold mt-0.5">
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
                          ))}

                        <div
                          className={`max-w-[85%] sm:max-w-[75%] min-w-0 flex flex-col ${
                            isMe ? "items-end" : "items-start"
                          }`}
                        >
                          {!isGrouped && (
                            <div
                              className={`flex items-center gap-2 text-[11px] text-muted-foreground mb-1 ${
                                isMe ? "justify-end pr-0.5" : "pl-0.5"
                              }`}
                            >
                              {!isMe && (
                                <span className="text-[12px] font-semibold text-foreground">
                                  {msg.senderName}
                                </span>
                              )}
                              <time>{timeText}</time>
                            </div>
                          )}

                          <div className="relative max-w-full">
                            <div
                              onClick={() => {
                                if (!isArchived && !accessRevoked) {
                                  setActiveMessageId((prevId) => (prevId === msg.id ? null : msg.id));
                                }
                              }}
                              className={`px-3.5 py-2 rounded-lg text-sm leading-relaxed text-left break-words shadow-[0_1px_2px_rgba(0,0,0,0.04)] inline-block max-w-full ${
                                !isArchived && !accessRevoked ? "cursor-pointer sm:cursor-default" : ""
                              } ${
                                isMe
                                  ? "bg-[#E8EBFA] dark:bg-[#3D3E66] text-foreground"
                                  : "bg-[#F5F5F5] dark:bg-[#292929] text-foreground"
                              }`}
                            >
                              {parsed.quote && (
                                <div className="mb-1.5 rounded-r px-2.5 py-1.5 text-xs border-l-[3px] border-[#5B5FC7] dark:border-[#7F85F5] bg-black/5 dark:bg-white/10 text-foreground/90 space-y-0.5">
                                  <div className="font-semibold flex items-center gap-1 text-[11px] text-[#5B5FC7] dark:text-[#C5C8FF]">
                                    <CornerDownRight className="h-3 w-3 shrink-0" />
                                    <span>{parsed.quote.senderName}</span>
                                  </div>
                                  <p className="line-clamp-2 opacity-90">{parsed.quote.snippet}</p>
                                </div>
                              )}

                              <ChatMessageMarkdown content={parsed.body} />

                              {msg.fileId && msg.fileName && isImageAttachment(msg.fileName) && (
                                <ChatInlineImagePreview
                                  projectId={projectId}
                                  fileId={msg.fileId}
                                  fileName={msg.fileName}
                                  onOpenLightbox={(url, name) => setLightboxImage({ url, name })}
                                />
                              )}

                              {msg.fileId && msg.fileName && (
                                <div className="mt-2 pt-2 border-t border-black/10 dark:border-white/10 flex items-center gap-2 text-xs">
                                  <FileText className="h-4 w-4 shrink-0 text-[#5B5FC7] dark:text-[#C5C8FF]" />
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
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

                            {/* Always-mounted floating Reactions + Reply toolbar */}
                            {!isArchived && !accessRevoked && (
                              <div
                                className={`absolute -top-9 z-20 ${
                                  isMe ? "right-0" : "left-0"
                                } flex items-center gap-0.5 rounded-full border border-border/70 bg-card px-1.5 py-0.5 shadow-md transition-opacity ${
                                  activeMessageId === msg.id
                                    ? "opacity-100 pointer-events-auto"
                                    : "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto"
                                }`}
                              >
                                {QUICK_REACTION_EMOJIS.slice(0, 4).map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setActiveMessageId(null);
                                      void handleToggleReaction(msg.id, emoji);
                                    }}
                                    className="h-6 w-6 rounded-full hover:bg-accent flex items-center justify-center text-xs transition-transform hover:scale-110"
                                    title={`Thả ${emoji}`}
                                    data-testid={`project-quick-react-${msg.id}-${emoji}`}
                                  >
                                    {emoji}
                                  </button>
                                ))}
                                <EmojiPickerPopover
                                  onSelect={(emoji) => {
                                    setActiveMessageId(null);
                                    void handleToggleReaction(msg.id, emoji);
                                  }}
                                  align={isMe ? "end" : "start"}
                                  side="top"
                                  testId={`project-msg-react-more-${msg.id}`}
                                />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveMessageId(null);
                                    setReplyingTo(msg);
                                    textInputRef.current?.focus();
                                  }}
                                  className="h-6 w-6 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground"
                                  title="Trả lời trích dẫn"
                                  data-testid={`project-reply-btn-${msg.id}`}
                                >
                                  <Reply className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Channel Reaction Pills */}
                          {msg.reactions && msg.reactions.length > 0 && (
                            <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? "justify-end" : "justify-start"}`}>
                              {msg.reactions.map((r) => {
                                const reactedByMe = currentUserId !== null && r.userIds.includes(currentUserId);
                                return (
                                  <button
                                    key={r.emoji}
                                    type="button"
                                    onClick={() => void handleToggleReaction(msg.id, r.emoji)}
                                    disabled={isArchived || accessRevoked}
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs shadow-sm transition-colors ${
                                      reactedByMe
                                        ? "bg-[#E8EBFA] border-[#5B5FC7]/50 text-[#5B5FC7] dark:bg-[#3D3E66] dark:border-[#7F85F5]/60 dark:text-[#C5C8FF] font-semibold"
                                        : "bg-background border-border/70 text-foreground hover:bg-accent"
                                    }`}
                                    data-testid={`project-reaction-pill-${msg.id}-${r.emoji}`}
                                  >
                                    <span>{r.emoji}</span>
                                    <span className="text-[11px]">{r.count}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}
              </>
            )}

            {isSending && sendingStatus && (
              <div className="flex justify-end mt-3.5" data-testid="project-msg-sending-indicator">
                <div className="max-w-[85%] sm:max-w-[75%] rounded-lg bg-[#E8EBFA]/80 dark:bg-[#3D3E66]/80 text-foreground px-3.5 py-2 text-sm leading-relaxed space-y-2">
                  {inputValue.trim() && (
                    <p className="whitespace-pre-wrap break-words">{inputValue.trim()}</p>
                  )}
                  {pendingFilePreviewUrl && (
                    <img
                      src={pendingFilePreviewUrl}
                      alt={pendingFile?.name || "Uploading image"}
                      className="max-h-48 max-w-full rounded-lg object-contain opacity-90 border border-black/10 dark:border-white/10"
                    />
                  )}
                  <div className="flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground">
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
          </div>
        </CardContent>

        {/* Unified MS Teams Rich Composer */}
        <div className="shrink-0 bg-background">
          <div className="mx-auto w-full max-w-[920px] px-3 sm:px-6 pb-3 pt-1 space-y-2">
            {replyingTo && (
              <div
                className="flex items-center justify-between gap-2 rounded-r-md border-l-[3px] border-[#5B5FC7] dark:border-[#7F85F5] bg-[#F5F5F5] dark:bg-[#292929] px-3 py-1.5 text-xs"
                data-testid="project-reply-banner"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#5B5FC7] dark:text-[#C5C8FF] flex items-center gap-1">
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
                  aria-label="Hủy trả lời"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {pendingFile && (
              <div
                className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-[#F5F5F5] dark:bg-[#292929] px-2.5 py-1.5 text-xs"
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
                    <ImageIcon className="h-4 w-4 text-[#5B5FC7] dark:text-[#7F85F5] shrink-0" />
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

            <TeamsRichComposer
              value={inputValue}
              onChange={setInputValue}
              onSubmit={handleSendMessage}
              placeholder={
                isArchived
                  ? t("chat.input_archived", { defaultValue: "Dự án đã lưu trữ, chỉ đọc" })
                  : t("chat.input_placeholder", {
                      defaultValue: "Nhập tin nhắn hoặc dán ảnh... (Enter để gửi)",
                    })
              }
              disabled={isArchived || isSending || accessRevoked}
              isSending={isSending}
              canSend={Boolean(inputValue.trim() || pendingFile)}
              inputRef={textInputRef}
              emojiTestId="project-chat-emoji-btn"
              attachTestId="project-chat-attach-btn"
              fileInputTestId="project-chat-file-input"
              onSelectFile={setPendingFile}
              onInsertEmoji={handleInsertEmoji}
              sendAriaLabel={t("chat.send", { defaultValue: "Gửi" })}
              mentionCandidates={Array.from(
                new Map(
                  messages
                    .filter((m) => m.senderId && m.senderId !== currentUserId && m.senderName)
                    .map((m) => [m.senderId, { id: m.senderId, name: m.senderName }])
                ).values()
              )}
            />
          </div>
        </div>
      </Card>

      <MeetingRecordingModal
        isOpen={Boolean(selectedRecordingMeeting)}
        onClose={() => setSelectedRecordingMeeting(null)}
        meeting={selectedRecordingMeeting}
        currentUserId={currentUserId}
      />

      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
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
