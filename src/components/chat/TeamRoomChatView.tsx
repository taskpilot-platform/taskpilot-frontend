import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Send,
  Loader2,
  User,
  Users,
  Reply,
  Trash2,
  X,
  Wifi,
  WifiOff,
  CornerDownRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { EmojiPickerPopover } from "@/components/chat/EmojiPickerPopover";
import { QUICK_REACTION_EMOJIS } from "@/components/chat/reactionEmojis";
import { teamChatService } from "@/services/team-chat.service";
import { getApiErrorMessage } from "@/lib/http";
import { authStorage } from "@/lib/storage";
import { useAuthStore } from "@/stores/auth.store";
import type { TeamChatMessageDto, TeamChatRoomDto } from "@/types/collab";

interface TeamRoomChatViewProps {
  room: TeamChatRoomDto;
  currentUserId: number | null;
  onRoomActivity?: (roomId: number, lastMessage: string, lastMessageAt: string) => void;
}

export const TeamRoomChatView: React.FC<TeamRoomChatViewProps> = ({
  room,
  currentUserId,
  onRoomActivity,
}) => {
  const { t } = useTranslation();
  const token = useAuthStore((s) => s.accessToken);
  const [messages, setMessages] = useState<TeamChatMessageDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isConnected, setIsConnected] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sendingStatus, setSendingStatus] = useState<string | null>(null);
  const [pendingSendText, setPendingSendText] = useState<string | null>(null);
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
          const preview = last.senderName ? `${last.senderName}: ${last.content}` : last.content;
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
          const preview = incoming.senderName
            ? `${incoming.senderName}: ${incoming.content}`
            : incoming.content;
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

  // Always-on lightweight live sync + immediate refresh when switching back to tab/window
  useEffect(() => {
    if (!token) {
      return;
    }
    // Realtime events cover new messages, edits and reactions; polling is only a safety net while connected.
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
    if (!content || isSending) return;

    const targetRoomId = room.id;
    const targetEpoch = roomEpochRef.current;
    const replyToId = replyingTo?.id ?? null;

    setIsSending(true);
    setPendingSendText(content);
    setSendingStatus(t("chat.sending_sync", { defaultValue: "Đang gửi..." }));
    setError(null);
    setTimeout(() => scrollToBottom("smooth"), 30);

    try {
      const res = await teamChatService.sendMessage(targetRoomId, {
        content,
        messageType: "TEXT",
        replyToId,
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

      const preview = sent.senderName ? `${sent.senderName}: ${sent.content}` : sent.content;
      onRoomActivityRef.current?.(targetRoomId, preview, sent.createdAt);
      setInputValue("");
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

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-background/50" data-testid="team-room-chat-view">
      {/* Sub-status strip */}
      <div className="px-4 py-1.5 border-b border-border/50 bg-muted/20 text-[11px] flex items-center justify-between gap-2 shrink-0">
        <span className="text-muted-foreground">
          {t("chat.team_room_live_notice", {
            defaultValue: "Nhóm trò chuyện thời gian thực (lưu DB PostgreSQL • Reactions • Reply trích dẫn)",
          })}
        </span>
        {isConnected ? (
          <Badge variant="outline" className="gap-1 border-emerald-500/30 text-emerald-600 bg-emerald-500/10 text-[10px]">
            <Wifi className="h-3 w-3" />
            {t("chat.connected", { defaultValue: "Đã kết nối" })}
          </Badge>
        ) : (
          <Badge variant="outline" className="gap-1 border-amber-500/30 text-amber-600 bg-amber-500/10 text-[10px]">
            <WifiOff className="h-3 w-3" />
            {t("chat.connecting", { defaultValue: "Đang kết nối..." })}
          </Badge>
        )}
      </div>

      {error && (
        <div className="mx-4 mt-2 rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="ml-2 hover:opacity-70">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Messages Stream */}
      <div className="flex-1 p-4 overflow-y-auto space-y-4">
        {isLoading && messages.length === 0 ? (
          <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
            <Loader2 className="h-5 w-5 animate-spin mr-2" />
            {t("chat.loading", { defaultValue: "Đang tải tin nhắn..." })}
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
            <Users className="h-10 w-10 text-muted-foreground/30 mb-3" />
            <p className="text-base font-medium">
              {t("chat.empty_group_messages", {
                defaultValue: "Nhóm chưa có tin nhắn nào. Hãy gửi lời chào đầu tiên!",
              })}
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.messageType === "SYSTEM") {
              return (
                <div key={msg.id} className="flex justify-center my-2">
                  <Badge
                    variant="secondary"
                    className="text-xs font-normal py-1 px-3 bg-muted/60 text-muted-foreground border border-border/40"
                  >
                    {msg.content}
                  </Badge>
                </div>
              );
            }

            const isMe = currentUserId !== null && msg.senderId === currentUserId;
            return (
              <div
                key={msg.id}
                ref={(el) => {
                  if (el) messageRefs.current.set(msg.id, el);
                  else messageRefs.current.delete(msg.id);
                }}
                className={`group flex items-start gap-2.5 ${isMe ? "flex-row-reverse" : "flex-row"}`}
                data-testid={`team-msg-${msg.id}`}
              >
                <Avatar className="h-8 w-8 border border-border/60 shrink-0">
                  <AvatarImage src={msg.senderAvatarUrl || undefined} />
                  <AvatarFallback className="text-xs font-semibold bg-primary/10 text-primary">
                    {msg.senderName?.charAt(0).toUpperCase() || <User className="h-4 w-4" />}
                  </AvatarFallback>
                </Avatar>

                <div className={`max-w-[85%] sm:max-w-[72%] min-w-0 space-y-1 flex flex-col ${isMe ? "items-end" : "items-start"}`}>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground px-1">
                    <span className="font-medium text-foreground">{msg.senderName}</span>
                    <span>•</span>
                    <time>{new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
                  </div>

                  {/* Bubble + Floating Hover/Tap Action Toolbar (never squishes mobile bubble width) */}
                  <div className="relative max-w-full">
                    <div
                      onClick={() => {
                        if (!msg.isDeleted) {
                          setActiveMessageId((prev) => (prev === msg.id ? null : msg.id));
                        }
                      }}
                      className={`p-3 rounded-xl text-sm leading-relaxed shadow-sm text-left space-y-1.5 ${
                        !msg.isDeleted ? "cursor-pointer sm:cursor-default" : ""
                      } ${
                        msg.isDeleted
                          ? "bg-muted/40 text-muted-foreground italic border border-dashed border-border"
                          : isMe
                          ? "bg-primary text-primary-foreground rounded-tr-xs"
                          : "bg-muted/70 text-foreground border border-border/40 rounded-tl-xs"
                      }`}
                    >
                      {/* Quoted parent message preview */}
                      {msg.replyTo && !msg.isDeleted && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            messageRefs.current
                              .get(msg.replyTo!.id)
                              ?.scrollIntoView?.({ behavior: "smooth", block: "center" });
                          }}
                          className={`w-full text-left rounded-lg px-2.5 py-1.5 text-xs border-l-2 space-y-0.5 block transition-opacity hover:opacity-90 ${
                            isMe
                              ? "bg-black/15 border-primary-foreground/70 text-primary-foreground/90"
                              : "bg-background/70 border-primary text-muted-foreground"
                          }`}
                          data-testid={`team-msg-reply-quote-${msg.id}`}
                        >
                          <div className="font-semibold flex items-center gap-1 text-[11px]">
                            <CornerDownRight className="h-3 w-3 shrink-0" />
                            <span>{msg.replyTo.senderName}</span>
                          </div>
                          <p className="line-clamp-2 opacity-90">{msg.replyTo.content}</p>
                        </button>
                      )}

                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    </div>

                    {/* Floating Actions: Quick Reactions + Reply + Recall (hover on desktop, tap bubble on mobile) */}
                    {!msg.isDeleted && (
                      <div
                        className={`absolute -top-9 z-20 ${
                          isMe ? "right-0" : "left-0"
                        } flex items-center gap-0.5 rounded-full border border-border/70 bg-card px-1.5 py-0.5 shadow-md transition-opacity ${
                          activeMessageId === msg.id
                            ? "opacity-100 pointer-events-auto"
                            : "opacity-0 pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto"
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
                            className="h-6 w-6 rounded-full hover:bg-accent flex items-center justify-center text-xs transition-transform hover:scale-115"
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

                  {/* Persisted Reaction Pills */}
                  {msg.reactions && msg.reactions.length > 0 && !msg.isDeleted && (
                    <div className={`flex flex-wrap gap-1 px-1 ${isMe ? "justify-end" : "justify-start"}`}>
                      {msg.reactions.map((r) => {
                        const reactedByMe = currentUserId !== null && r.userIds.includes(currentUserId);
                        return (
                          <button
                            key={r.emoji}
                            type="button"
                            onClick={() => void handleToggleReaction(msg.id, r.emoji)}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs border transition-colors ${
                              reactedByMe
                                ? "bg-primary/15 border-primary/40 text-primary font-semibold"
                                : "bg-card border-border/70 text-foreground hover:bg-accent"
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
            );
          })
        )}
        {isSending && sendingStatus && (
          <div className="flex justify-end" data-testid="team-msg-sending-indicator">
            <div className="max-w-[85%] sm:max-w-[72%] rounded-xl rounded-tr-xs bg-primary/75 text-primary-foreground px-3 py-2.5 text-sm leading-relaxed shadow-xs space-y-1">
              {pendingSendText && <p className="whitespace-pre-wrap break-words">{pendingSendText}</p>}
              <div className="flex items-center justify-end gap-1.5 text-[11px] text-primary-foreground/80">
                <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                <span>{sendingStatus}</span>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Composer */}
      <div className="p-3 border-t border-border/60 bg-card/80 shrink-0 space-y-2">
        {replyingTo && (
          <div
            className="flex items-center justify-between gap-2 rounded-lg border-l-2 border-primary bg-muted/60 px-3 py-1.5 text-xs"
            data-testid="team-reply-composer-banner"
          >
            <div className="min-w-0">
              <div className="font-semibold text-primary flex items-center gap-1">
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

        <form onSubmit={handleSendMessage} className="flex items-center gap-2">
          <EmojiPickerPopover
            onSelect={handleInsertEmoji}
            disabled={isSending}
            testId="team-room-emoji-btn"
          />
          <Input
            ref={inputRef}
            placeholder={t("chat.input_placeholder", {
              defaultValue: `Nhắn tin trong nhóm ${room.name}...`,
            })}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            disabled={isSending}
            className="flex-1 text-xs sm:text-sm bg-background border-border/70"
            data-testid="team-room-chat-input"
          />
          <Button
            type="submit"
            size="sm"
            disabled={isSending || !inputValue.trim()}
            className="gap-1.5 px-3 shrink-0"
            data-testid="team-room-chat-send-btn"
          >
            {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="hidden sm:inline">{t("chat.send", { defaultValue: "Gửi" })}</span>
          </Button>
        </form>
      </div>
    </div>
  );
};
