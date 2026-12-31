import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Loader2,
  User,
  Users,
  Reply,
  Trash2,
  X,
  WifiOff,
  CornerDownRight,
  FileText,
  Image as ImageIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { EmojiPickerPopover } from "@/components/chat/EmojiPickerPopover";
import { QUICK_REACTION_EMOJIS } from "@/components/chat/reactionEmojis";
import { ChatMessageMarkdown } from "@/components/chat/ChatMessageMarkdown";
import { TeamsRichComposer } from "@/components/chat/TeamsRichComposer";
import {
  getDateDividerLabel,
  isDifferentCalendarDay,
  shouldGroupWithPrevious,
} from "@/components/chat/messageGrouping";
import { scrollToCenterInParent } from "@/lib/scroll";
import { saveBlob } from "@/lib/download";
import { compressImageForUpload } from "@/lib/image-compress";
import { teamChatService } from "@/services/team-chat.service";
import { getApiErrorMessage } from "@/lib/http";
import { authStorage } from "@/lib/storage";
import { useAuthStore } from "@/stores/auth.store";
import type { TeamChatMessageDto, TeamChatRoomDto } from "@/types/collab";

const IMAGE_FILE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;

function isImageAttachment(fileName?: string | null, contentType?: string | null): boolean {
  if (contentType && contentType.toLowerCase().startsWith("image/")) return true;
  return Boolean(fileName && IMAGE_FILE_EXT_RE.test(fileName.trim()));
}

function TeamChatInlineImagePreview({
  roomId,
  attachmentId,
  fileName,
  onOpenLightbox,
}: {
  roomId: number;
  attachmentId: number;
  fileName: string;
  onOpenLightbox: (url: string, name: string) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (typeof teamChatService.downloadAttachmentBlob !== "function") {
      return;
    }
    void teamChatService
      .downloadAttachmentBlob(roomId, attachmentId)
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
  }, [roomId, attachmentId]);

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
      data-testid={`team-chat-inline-image-${attachmentId}`}
    >
      <img
        src={previewUrl}
        alt={fileName}
        className="max-h-48 w-auto object-contain rounded-lg"
      />
    </button>
  );
}

interface TeamRoomChatViewProps {
  room: TeamChatRoomDto;
  currentUserId: number | null;
  searchQuery?: string;
  onRoomActivity?: (roomId: number, lastMessage: string, lastMessageAt: string) => void;
}

export const TeamRoomChatView: React.FC<TeamRoomChatViewProps> = ({
  room,
  currentUserId,
  searchQuery = "",
  onRoomActivity,
}) => {
  const { t, i18n } = useTranslation();
  const token = useAuthStore((s) => s.accessToken);
  const [messages, setMessages] = useState<TeamChatMessageDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isConnected, setIsConnected] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sendingStatus, setSendingStatus] = useState<string | null>(null);
  const [pendingSendText, setPendingSendText] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingFilePreviewUrl, setPendingFilePreviewUrl] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [activeMessageId, setActiveMessageId] = useState<number | null>(null);
  const [replyingTo, setReplyingTo] = useState<TeamChatMessageDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRoomIdRef = useRef(room.id);
  const roomEpochRef = useRef(0);
  const messageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const onRoomActivityRef = useRef(onRoomActivity);
  const isConnectedRef = useRef(isConnected);
  const lastMessageIdRef = useRef<number | null>(null);
  const stompConfirmedIdsRef = useRef<Set<number>>(new Set());
  const stompWaitersRef = useRef<Map<number, (confirmed: boolean) => void>>(new Map());
  activeRoomIdRef.current = room.id;
  onRoomActivityRef.current = onRoomActivity;
  isConnectedRef.current = isConnected;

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

  const normalizedFilter = searchQuery.trim().toLowerCase();
  const visibleMessages = useMemo(() => {
    if (!normalizedFilter) return messages;
    return messages.filter(
      (m) =>
        m.content?.toLowerCase().includes(normalizedFilter) ||
        m.senderName?.toLowerCase().includes(normalizedFilter) ||
        m.attachmentFileName?.toLowerCase().includes(normalizedFilter)
    );
  }, [messages, normalizedFilter]);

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

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    messagesEndRef.current?.scrollIntoView?.({ behavior });
  };

  const fetchHistory = useCallback(
    async (silent = false) => {
      const targetRoomId = room.id;
      const targetEpoch = roomEpochRef.current;
      if (!silent) {
        setIsLoading(true);
      }
      try {
        const res = await teamChatService.getMessages(targetRoomId, 0, 50);
        if (activeRoomIdRef.current !== targetRoomId || roomEpochRef.current !== targetEpoch) return;
        const items = (res.data?.content || []).slice().reverse();
        const nextLastId = items.length > 0 ? items[items.length - 1].id : null;
        const hasNewLastMessage = nextLastId !== null && nextLastId !== lastMessageIdRef.current;
        lastMessageIdRef.current = nextLastId;

        const reactionSignature = (list?: TeamChatMessageDto["reactions"]) =>
          (list || []).map((r) => `${r.emoji}:${r.count}:${r.userIds.join(",")}`).join("|");

        setMessages((prev) => {
          if (
            silent &&
            prev.length === items.length &&
            prev.every(
              (m, idx) =>
                m.id === items[idx].id &&
                m.content === items[idx].content &&
                m.isDeleted === items[idx].isDeleted &&
                m.attachmentId === items[idx].attachmentId &&
                reactionSignature(m.reactions) === reactionSignature(items[idx].reactions)
            )
          ) {
            return prev;
          }
          return items;
        });

        if (!silent) {
          setError(null);
        }

        if (items.length > 0 && (!silent || hasNewLastMessage)) {
          const last = items[items.length - 1];
          const previewText = last.attachmentId ? `📎 ${last.content}` : last.content;
          const preview = last.senderName ? `${last.senderName}: ${previewText}` : previewText;
          onRoomActivityRef.current?.(targetRoomId, preview, last.createdAt);
          void teamChatService.markRead(targetRoomId, last.id).catch(() => undefined);
          setTimeout(() => scrollToBottom(silent ? "smooth" : "auto"), 50);
        }
      } catch (err) {
        if (!silent && activeRoomIdRef.current === targetRoomId && roomEpochRef.current === targetEpoch) {
          setError(getApiErrorMessage(err) || "Không thể tải tin nhắn nhóm");
        }
      } finally {
        if (!silent && activeRoomIdRef.current === targetRoomId && roomEpochRef.current === targetEpoch) {
          setIsLoading(false);
        }
      }
    },
    [room.id]
  );

  useEffect(() => {
    roomEpochRef.current += 1;
    lastMessageIdRef.current = null;
    stompConfirmedIdsRef.current.clear();
    for (const waiter of stompWaitersRef.current.values()) {
      waiter(false);
    }
    stompWaitersRef.current.clear();
    setMessages([]);
    setInputValue("");
    setPendingFile(null);
    setLightboxImage(null);
    setReplyingTo(null);
    setError(null);
    setIsConnected(false);
    setIsSending(false);
    setSendingStatus(null);
    setPendingSendText(null);
    setActiveMessageId(null);
    void fetchHistory(false);
    const waiters = stompWaitersRef.current;
    return () => {
      roomEpochRef.current += 1;
      for (const waiter of waiters.values()) {
        waiter(false);
      }
      waiters.clear();
    };
  }, [fetchHistory]);

  useEffect(() => {
    if (!token) {
      setIsConnected(false);
      return;
    }
    let disposed = false;
    const targetRoomId = room.id;
    const targetEpoch = roomEpochRef.current;

    const client = teamChatService.createRoomStompClient(
      targetRoomId,
      token,
      (event) => {
        if (disposed || activeRoomIdRef.current !== targetRoomId || roomEpochRef.current !== targetEpoch) {
          return;
        }
        const incoming = event.message;
        if (!incoming) return;

        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === incoming.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = incoming;
            return copy;
          }
          return [...prev, incoming];
        });

        if (event.eventType === "MESSAGE") {
          stompConfirmedIdsRef.current.add(incoming.id);
          if (lastMessageIdRef.current === null || incoming.id > lastMessageIdRef.current) {
            lastMessageIdRef.current = incoming.id;
          }
          const waiter = stompWaitersRef.current.get(incoming.id);
          if (waiter) {
            waiter(true);
          }
          const previewText = incoming.attachmentId ? `📎 ${incoming.content}` : incoming.content;
          const preview = incoming.senderName
            ? `${incoming.senderName}: ${previewText}`
            : previewText;
          onRoomActivityRef.current?.(targetRoomId, preview, incoming.createdAt);
          void teamChatService.markRead(targetRoomId, incoming.id).catch(() => undefined);
          setTimeout(() => scrollToBottom("smooth"), 50);
        }
      },
      (connected) => {
        if (!disposed && activeRoomIdRef.current === targetRoomId && roomEpochRef.current === targetEpoch) {
          setIsConnected(connected);
        }
      },
      {
        getToken: () => authStorage.getAccessToken() ?? useAuthStore.getState().accessToken,
        onReconnect: () => {
          if (!disposed && activeRoomIdRef.current === targetRoomId && roomEpochRef.current === targetEpoch) {
            void fetchHistory(true);
          }
        },
      }
    );

    return () => {
      disposed = true;
      void client.deactivate();
    };
  }, [room.id, token, fetchHistory]);

  useEffect(() => {
    if (!token) {
      return;
    }
    const pollMs = isConnected ? 15000 : 2000;
    const syncNow = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      void fetchHistory(true);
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
      window.clearInterval(timer);
      window.removeEventListener("focus", handleWakeSync);
      document.removeEventListener("visibilitychange", handleWakeSync);
    };
  }, [token, isConnected, fetchHistory]);

  const handleInsertEmoji = (emoji: string) => {
    const el = inputRef.current;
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
    inputRef.current?.focus();
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const content = inputValue.trim();
    if ((!content && !pendingFile) || isSending) return;

    const targetRoomId = room.id;
    const targetEpoch = roomEpochRef.current;
    const replyToId = replyingTo?.id ?? null;

    setIsSending(true);
    setPendingSendText(content || pendingFile?.name || null);
    setSendingStatus(
      pendingFile
        ? t("chat.uploading_attachment", { defaultValue: "Đang tải tệp lên máy chủ..." })
        : t("chat.sending_sync", { defaultValue: "Đang gửi..." })
    );
    setError(null);
    setTimeout(() => scrollToBottom("smooth"), 30);

    try {
      let uploadedAttachmentId: number | undefined;
      if (pendingFile) {
        const fileToUpload = await compressImageForUpload(pendingFile);
        const uploadRes = await teamChatService.uploadAttachment(targetRoomId, fileToUpload);
        if (activeRoomIdRef.current !== targetRoomId || roomEpochRef.current !== targetEpoch) return;
        uploadedAttachmentId = uploadRes.data?.id;
        if (!uploadedAttachmentId) {
          setError("Không thể tải tệp đính kèm lên nhóm");
          return;
        }
      }

      setSendingStatus(t("chat.sending_sync", { defaultValue: "Đang gửi..." }));
      const res = await teamChatService.sendMessage(targetRoomId, {
        content,
        messageType: uploadedAttachmentId
          ? pendingFile?.type.startsWith("image/")
            ? "IMAGE"
            : "FILE"
          : "TEXT",
        replyToId,
        ...(uploadedAttachmentId ? { attachmentId: uploadedAttachmentId } : {}),
      });
      if (activeRoomIdRef.current !== targetRoomId || roomEpochRef.current !== targetEpoch) return;
      if (!res.data) {
        setError("Không thể gửi tin nhắn");
        return;
      }

      const sent = res.data;
      if (isConnectedRef.current) {
        setSendingStatus(
          t("chat.waiting_delivery", { defaultValue: "Đang chờ xác nhận đồng bộ thời gian thực..." })
        );
        const stompConfirmed = await waitForStompBroadcast(sent.id, 1800);
        if (activeRoomIdRef.current !== targetRoomId || roomEpochRef.current !== targetEpoch) return;

        if (!stompConfirmed) {
          const verifyRes = await teamChatService.getMessages(targetRoomId, 0, 50);
          if (activeRoomIdRef.current !== targetRoomId || roomEpochRef.current !== targetEpoch) return;
          const verifiedItems = (verifyRes.data?.content || []).slice().reverse();
          if (!verifiedItems.some((m) => m.id === sent.id)) {
            setError("Tin nhắn chưa được xác nhận đồng bộ trên phòng chat. Vui lòng thử lại.");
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

      const previewText = sent.attachmentId ? `📎 ${sent.content}` : sent.content;
      const preview = sent.senderName ? `${sent.senderName}: ${previewText}` : previewText;
      onRoomActivityRef.current?.(targetRoomId, preview, sent.createdAt);
      setInputValue("");
      setPendingFile(null);
      setReplyingTo(null);
      setTimeout(() => scrollToBottom("smooth"), 50);
    } catch (err) {
      if (activeRoomIdRef.current === targetRoomId && roomEpochRef.current === targetEpoch) {
        setError(getApiErrorMessage(err) || "Không thể gửi tin nhắn");
      }
    } finally {
      if (activeRoomIdRef.current === targetRoomId && roomEpochRef.current === targetEpoch) {
        setIsSending(false);
        setSendingStatus(null);
        setPendingSendText(null);
      }
    }
  };

  const handleToggleReaction = async (messageId: number, emoji: string) => {
    const targetRoomId = room.id;
    const targetEpoch = roomEpochRef.current;
    try {
      const res = await teamChatService.toggleReaction(targetRoomId, messageId, emoji);
      if (activeRoomIdRef.current !== targetRoomId || roomEpochRef.current !== targetEpoch) return;
      if (res.data) {
        setMessages((prev) => prev.map((m) => (m.id === res.data!.id ? res.data! : m)));
      }
    } catch (err) {
      setError(getApiErrorMessage(err) || "Không thể thả biểu cảm");
    }
  };

  const handleRecallMessage = async (messageId: number) => {
    const targetRoomId = room.id;
    const targetEpoch = roomEpochRef.current;
    try {
      const res = await teamChatService.deleteMessage(targetRoomId, messageId);
      if (activeRoomIdRef.current !== targetRoomId || roomEpochRef.current !== targetEpoch) return;
      if (res.data) {
        setMessages((prev) => prev.map((m) => (m.id === res.data!.id ? res.data! : m)));
      }
    } catch (err) {
      setError(getApiErrorMessage(err) || "Không thể thu hồi tin nhắn");
    }
  };

  const dateLabels = {
    today: t("chat.today", { defaultValue: "Hôm nay" }),
    yesterday: t("chat.yesterday", { defaultValue: "Hôm qua" }),
  };

  return (
    <div
      className="flex-1 flex flex-col h-full overflow-hidden bg-background"
      data-testid="team-room-chat-view"
    >
      {!isConnected && !isLoading && (
        <div className="px-4 py-1 border-b border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] flex items-center justify-center gap-1.5 shrink-0">
          <WifiOff className="h-3 w-3 shrink-0" />
          <span>{t("chat.reconnecting", { defaultValue: "Đang kết nối lại..." })}</span>
        </div>
      )}

      {error && (
        <div className="mx-auto w-full max-w-[920px] px-3 sm:px-6 pt-2 shrink-0">
          <div className="rounded-md border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="ml-2 hover:opacity-70">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Centered MS Teams Messages Stream */}
      <div className="flex-1 overflow-y-auto min-h-0">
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

          {isLoading && messages.length === 0 ? (
            <div className="flex flex-1 items-center justify-center text-muted-foreground text-sm">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              {t("chat.loading", { defaultValue: "Đang tải tin nhắn..." })}
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center text-center text-muted-foreground py-12">
              <Users className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm font-medium">
                {normalizedFilter
                  ? t("chat.search_no_matches", { defaultValue: "Không tìm thấy tin nhắn phù hợp" })
                  : t("chat.empty_group_messages", {
                      defaultValue: "Nhóm chưa có tin nhắn nào. Hãy gửi lời chào đầu tiên!",
                    })}
              </p>
            </div>
          ) : (
            visibleMessages.map((msg, idx) => {
              const prev = idx > 0 ? visibleMessages[idx - 1] : undefined;
              const showDateDivider = isDifferentCalendarDay(prev?.createdAt, msg.createdAt);
              const dateLabel = showDateDivider
                ? getDateDividerLabel(msg.createdAt, dateLabels, i18n.language || "vi-VN")
                : "";

              if (msg.messageType === "SYSTEM") {
                return (
                  <React.Fragment key={msg.id}>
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
                      <Badge
                        variant="secondary"
                        className="text-[11px] font-normal py-0.5 px-3 rounded-full bg-muted/60 text-muted-foreground border border-border/40"
                      >
                        {msg.content}
                      </Badge>
                    </div>
                  </React.Fragment>
                );
              }

              const isMe = currentUserId !== null && msg.senderId === currentUserId;
              const isGrouped =
                !showDateDivider &&
                shouldGroupWithPrevious(
                  prev
                    ? {
                        senderId: prev.senderId,
                        senderName: prev.senderName,
                        createdAt: prev.createdAt,
                        type: prev.messageType,
                      }
                    : undefined,
                  {
                    senderId: msg.senderId,
                    senderName: msg.senderName,
                    createdAt: msg.createdAt,
                    type: msg.messageType,
                  }
                );

              const timeText = new Date(msg.createdAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <React.Fragment key={msg.id}>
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
                    ref={(el) => {
                      if (el) messageRefs.current.set(msg.id, el);
                      else messageRefs.current.delete(msg.id);
                    }}
                    className={`group flex ${isMe ? "justify-end" : "items-start gap-2.5"} ${
                      isGrouped ? "mt-1" : "mt-3.5"
                    }`}
                    data-testid={`team-msg-${msg.id}`}
                  >
                    {!isMe &&
                      (isGrouped ? (
                        <div className="w-8 shrink-0" />
                      ) : (
                        <Avatar className="h-8 w-8 border border-border/60 shrink-0 mt-0.5">
                          <AvatarImage src={msg.senderAvatarUrl || undefined} />
                          <AvatarFallback className="text-xs font-semibold bg-[#E8EBFA] text-[#5B5FC7] dark:bg-[#3D3E66] dark:text-[#C5C8FF]">
                            {msg.senderName?.charAt(0).toUpperCase() || <User className="h-4 w-4" />}
                          </AvatarFallback>
                        </Avatar>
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
                            if (!msg.isDeleted) {
                              setActiveMessageId((prevId) => (prevId === msg.id ? null : msg.id));
                            }
                          }}
                          className={`px-3.5 py-2 rounded-lg text-sm leading-relaxed text-left break-words shadow-[0_1px_2px_rgba(0,0,0,0.04)] ${
                            !msg.isDeleted ? "cursor-pointer sm:cursor-default" : ""
                          } ${
                            msg.isDeleted
                              ? "bg-muted/40 text-muted-foreground italic border border-dashed border-border"
                              : isMe
                                ? "bg-[#E8EBFA] dark:bg-[#3D3E66] text-foreground"
                                : "bg-[#F5F5F5] dark:bg-[#292929] text-foreground"
                          }`}
                        >
                          {msg.replyTo && !msg.isDeleted && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const targetEl = messageRefs.current.get(msg.replyTo!.id);
                                if (targetEl) {
                                  scrollToCenterInParent(targetEl, "smooth");
                                }
                              }}
                              className="w-full text-left bg-black/5 dark:bg-white/10 border-l-[3px] border-[#5B5FC7] dark:border-[#7F85F5] rounded-r px-2.5 py-1.5 mb-1.5 text-xs text-foreground/90 cursor-pointer hover:bg-black/10 dark:hover:bg-white/15 transition-colors block"
                              data-testid={`team-msg-reply-quote-${msg.id}`}
                            >
                              <div className="font-semibold flex items-center gap-1 text-[11px] text-[#5B5FC7] dark:text-[#C5C8FF]">
                                <CornerDownRight className="h-3 w-3 shrink-0" />
                                <span>{msg.replyTo.senderName}</span>
                              </div>
                              <p className="line-clamp-2 opacity-90">{msg.replyTo.content}</p>
                            </button>
                          )}

                          {msg.isDeleted ? (
                            <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                          ) : (
                            <ChatMessageMarkdown content={msg.content} />
                          )}

                          {!msg.isDeleted &&
                            msg.attachmentId &&
                            msg.attachmentFileName &&
                            isImageAttachment(msg.attachmentFileName, msg.attachmentContentType) && (
                              <TeamChatInlineImagePreview
                                roomId={room.id}
                                attachmentId={msg.attachmentId}
                                fileName={msg.attachmentFileName}
                                onOpenLightbox={(url, name) => setLightboxImage({ url, name })}
                              />
                            )}

                          {!msg.isDeleted && msg.attachmentId && msg.attachmentFileName && (
                            <div className="mt-2 pt-2 border-t border-black/10 dark:border-white/10 flex items-center gap-2 text-xs">
                              <FileText className="h-4 w-4 shrink-0 text-[#5B5FC7] dark:text-[#C5C8FF]" />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const targetRoomId = room.id;
                                  const targetEpoch = roomEpochRef.current;
                                  void teamChatService
                                    .downloadAttachmentBlob(targetRoomId, msg.attachmentId!)
                                    .then((blob) => saveBlob(blob, msg.attachmentFileName!))
                                    .catch((err: unknown) => {
                                      if (
                                        activeRoomIdRef.current === targetRoomId &&
                                        roomEpochRef.current === targetEpoch
                                      ) {
                                        setError(getApiErrorMessage(err) || "Tải tệp thất bại");
                                      }
                                    });
                                }}
                                className="underline truncate hover:opacity-80 cursor-pointer bg-transparent border-0 p-0 text-inherit"
                              >
                                {msg.attachmentFileName}
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Always-mounted floating toolbar */}
                        {!msg.isDeleted && (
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
                                data-testid={`quick-react-${msg.id}-${emoji}`}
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
                              testId={`msg-react-more-${msg.id}`}
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMessageId(null);
                                setReplyingTo(msg);
                                inputRef.current?.focus();
                              }}
                              className="h-6 w-6 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground hover:text-foreground"
                              title="Trả lời trích dẫn"
                              data-testid={`reply-msg-btn-${msg.id}`}
                            >
                              <Reply className="h-3.5 w-3.5" />
                            </button>
                            {isMe && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveMessageId(null);
                                  void handleRecallMessage(msg.id);
                                }}
                                className="h-6 w-6 rounded-full hover:bg-destructive/15 flex items-center justify-center text-muted-foreground hover:text-destructive"
                                title="Thu hồi tin nhắn"
                                data-testid={`delete-msg-btn-${msg.id}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {msg.reactions && msg.reactions.length > 0 && !msg.isDeleted && (
                        <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? "justify-end" : "justify-start"}`}>
                          {msg.reactions.map((r) => {
                            const reactedByMe = currentUserId !== null && r.userIds.includes(currentUserId);
                            return (
                              <button
                                key={r.emoji}
                                type="button"
                                onClick={() => void handleToggleReaction(msg.id, r.emoji)}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs shadow-sm transition-colors ${
                                  reactedByMe
                                    ? "bg-[#E8EBFA] border-[#5B5FC7]/50 text-[#5B5FC7] dark:bg-[#3D3E66] dark:border-[#7F85F5]/60 dark:text-[#C5C8FF] font-semibold"
                                    : "bg-background border-border/70 text-foreground hover:bg-accent"
                                }`}
                                data-testid={`reaction-pill-${msg.id}-${r.emoji}`}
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
            })
          )}

          {isSending && sendingStatus && (
            <div className="flex justify-end mt-3.5" data-testid="team-msg-sending-indicator">
              <div className="max-w-[85%] sm:max-w-[75%] rounded-lg bg-[#E8EBFA]/80 dark:bg-[#3D3E66]/80 text-foreground px-3.5 py-2 text-sm leading-relaxed space-y-2">
                {pendingSendText && <p className="whitespace-pre-wrap break-words">{pendingSendText}</p>}
                {pendingFilePreviewUrl && (
                  <img
                    src={pendingFilePreviewUrl}
                    alt={pendingFile?.name || "Uploading image"}
                    className="max-h-48 max-w-full rounded-lg object-contain opacity-90 border border-black/10 dark:border-white/10"
                  />
                )}
                <div className="flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                  <span>{sendingStatus}</span>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Unified MS Teams Rich Composer */}
      <div className="shrink-0 bg-background">
        <div className="mx-auto w-full max-w-[920px] px-3 sm:px-6 pb-3 pt-1 space-y-2">
          {replyingTo && (
            <div
              className="flex items-center justify-between gap-2 rounded-r-md border-l-[3px] border-[#5B5FC7] dark:border-[#7F85F5] bg-[#F5F5F5] dark:bg-[#292929] px-3 py-1.5 text-xs"
              data-testid="team-reply-composer-banner"
            >
              <div className="min-w-0">
                <div className="font-semibold text-[#5B5FC7] dark:text-[#C5C8FF] flex items-center gap-1">
                  <Reply className="h-3 w-3" />
                  Đang trả lời {replyingTo.senderName}
                </div>
                <p className="truncate text-muted-foreground">{replyingTo.content}</p>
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
              data-testid="team-room-pending-attachment"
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
            placeholder={t("chat.type_a_message", { defaultValue: "Nhập tin nhắn..." })}
            disabled={isSending}
            isSending={isSending}
            canSend={Boolean(inputValue.trim() || pendingFile)}
            inputRef={inputRef}
            inputTestId="team-room-chat-input"
            sendTestId="team-room-chat-send-btn"
            emojiTestId="team-room-emoji-btn"
            attachTestId="team-room-attach-btn"
            fileInputTestId="team-room-file-input"
            onSelectFile={setPendingFile}
            onInsertEmoji={handleInsertEmoji}
            sendAriaLabel={t("chat.send", { defaultValue: "Gửi" })}
            mentionCandidates={(room.members ?? [])
              .filter((m) => m.userId !== currentUserId)
              .map((m) => ({ id: m.userId, name: m.fullName || `User #${m.userId}` }))}
          />
        </div>
      </div>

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
