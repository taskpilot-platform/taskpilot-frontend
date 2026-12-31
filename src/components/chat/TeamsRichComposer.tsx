import React, { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Bold,
  Italic,
  Strikethrough,
  List,
  ListOrdered,
  Quote,
  Link2,
  Code,
  FileCode2,
  Table2,
  Trash2,
  Paperclip,
  SendHorizontal,
  Loader2,
  ALargeSmall,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmojiPickerPopover } from "@/components/chat/EmojiPickerPopover";
import { extractPastedMarkdownTable, isMultilineText } from "@/components/chat/clipboardTable";
import { usePreferencesStore } from "@/stores/preferences.store";

export interface ChatMentionCandidate {
  id: number;
  name: string;
}

interface TeamsRichComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (e?: React.FormEvent) => void;
  placeholder: string;
  disabled?: boolean;
  isSending?: boolean;
  canSend: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  inputTestId?: string;
  sendTestId?: string;
  emojiTestId: string;
  attachTestId?: string;
  fileInputTestId?: string;
  onSelectFile?: (file: File) => void;
  onInsertEmoji: (emoji: string) => void;
  sendAriaLabel: string;
  mentionCandidates?: ChatMentionCandidate[];
}

const SAMPLE_TABLE_MD =
  "| Cột 1 | Cột 2 | Cột 3 |\n| --- | --- | --- |\n| Dữ liệu 1 | Dữ liệu 2 | Dữ liệu 3 |";

export const TeamsRichComposer: React.FC<TeamsRichComposerProps> = ({
  value,
  onChange,
  onSubmit,
  placeholder,
  disabled = false,
  isSending = false,
  canSend,
  inputRef,
  inputTestId,
  sendTestId,
  emojiTestId,
  attachTestId,
  fileInputTestId,
  onSelectFile,
  onInsertEmoji,
  sendAriaLabel,
  mentionCandidates = [],
}) => {
  const { t } = useTranslation();
  const chatEnterToSend = usePreferencesStore((s) => s.preferences.chatEnterToSend);
  const [isExpanded, setIsExpanded] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<{ start: number; query: string } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredMentions = useMemo(() => {
    if (!mentionQuery || mentionCandidates.length === 0) return [];
    const q = mentionQuery.query.trim().toLowerCase();
    return mentionCandidates
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .slice(0, 6);
  }, [mentionQuery, mentionCandidates]);

  const updateMentionContext = (nextValue: string, caret: number) => {
    if (mentionCandidates.length === 0) {
      if (mentionQuery) setMentionQuery(null);
      return;
    }
    const before = nextValue.slice(0, caret);
    const match = /(?:^|[\s(])@([^\s@]*)$/.exec(before);
    if (match) {
      const start = before.lastIndexOf("@");
      setMentionQuery({ start, query: match[1] ?? "" });
    } else if (mentionQuery) {
      setMentionQuery(null);
    }
  };

  const applyMention = (candidate: ChatMentionCandidate) => {
    if (!mentionQuery) return;
    const el = isExpanded ? textareaRef.current : inputRef?.current;
    const caret = el?.selectionStart ?? value.length;
    const insertion = `@${candidate.name} `;
    const next = value.slice(0, mentionQuery.start) + insertion + value.slice(caret);
    const nextCaret = mentionQuery.start + insertion.length;
    onChange(next);
    setMentionQuery(null);
    setTimeout(() => {
      const active = isExpanded ? textareaRef.current : inputRef?.current;
      active?.focus();
      if (active && typeof active.setSelectionRange === "function") {
        active.setSelectionRange(nextCaret, nextCaret);
      }
    }, 0);
  };

  const mentionDropdown = filteredMentions.length > 0 && (
    <div
      className="absolute bottom-full left-0 mb-1.5 w-64 max-h-48 overflow-y-auto rounded-lg border border-border bg-popover text-popover-foreground shadow-lg z-40 py-1"
      data-testid="chat-mention-picker"
    >
      {filteredMentions.map((c) => (
        <button
          key={c.id}
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            applyMention(c);
          }}
          className="w-full px-3 py-1.5 text-left text-xs hover:bg-accent flex items-center gap-2"
          data-testid={`chat-mention-option-${c.id}`}
        >
          <span className="w-5 h-5 rounded-full bg-[#5B5FC7]/15 text-[#5B5FC7] dark:text-[#A8ADFF] flex items-center justify-center text-[10px] font-bold shrink-0">
            {c.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate font-medium">{c.name}</span>
        </button>
      ))}
    </div>
  );

  const focusActiveEditor = () => {
    setTimeout(() => {
      if (isExpanded) textareaRef.current?.focus();
      else inputRef?.current?.focus();
    }, 0);
  };

  const insertAtCursor = (
    text: string,
    target: HTMLInputElement | HTMLTextAreaElement | null,
    expand = false
  ) => {
    const start = target?.selectionStart ?? value.length;
    const end = target?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + text + value.slice(end);
    onChange(next);
    if (expand && !isExpanded) {
      setIsExpanded(true);
    }
    const nextCaret = start + text.length;
    setTimeout(() => {
      const el = expand || isExpanded ? textareaRef.current : inputRef?.current;
      if (el) {
        el.focus();
        if (typeof el.setSelectionRange === "function") {
          el.setSelectionRange(nextCaret, nextCaret);
        }
      }
    }, 0);
  };

  const wrapSelection = (prefix: string, suffix: string, fallback: string) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallback;
    const inserted = `${prefix}${selected}${suffix}`;
    const next = value.slice(0, start) + inserted + value.slice(end);
    onChange(next);
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
      }
    }, 0);
  };

  const prefixLines = (linePrefix: string) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end);
    const body = selected
      ? selected
          .split(/\r?\n/)
          .map((line, idx) => (linePrefix === "1. " ? `${idx + 1}. ${line}` : `${linePrefix}${line}`))
          .join("\n")
      : linePrefix;
    const needsLeadingNewline = start > 0 && value[start - 1] !== "\n";
    const inserted = `${needsLeadingNewline ? "\n" : ""}${body}`;
    onChange(value.slice(0, start) + inserted + value.slice(end));
    const caret = start + inserted.length;
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(caret, caret);
      }
    }, 0);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (disabled || isSending) return;
    const items = e.clipboardData?.items;
    if (items && onSelectFile) {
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
            onSelectFile(namedFile);
            return;
          }
        }
      }
    }

    const mdTable = extractPastedMarkdownTable(e.clipboardData);
    if (mdTable) {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart ?? value.length;
      const needsGap = start > 0 && value[start - 1] !== "\n";
      insertAtCursor(`${needsGap ? "\n\n" : ""}${mdTable}\n`, target, true);
      return;
    }

    const plain = e.clipboardData?.getData("text/plain") || "";
    if (!isExpanded && isMultilineText(plain)) {
      e.preventDefault();
      insertAtCursor(plain, e.currentTarget, true);
    }
  };

  const handleEmoji = (emoji: string) => {
    if (isExpanded) {
      insertAtCursor(emoji, textareaRef.current, true);
    } else {
      onInsertEmoji(emoji);
      focusActiveEditor();
    }
  };

  const handleToggleFormat = () => {
    setIsExpanded((prev) => {
      const next = !prev;
      setTimeout(() => {
        if (next) textareaRef.current?.focus();
        else inputRef?.current?.focus();
      }, 0);
      return next;
    });
  };

  const handleDiscard = () => {
    onChange("");
    setIsExpanded(false);
    setTimeout(() => inputRef?.current?.focus(), 0);
  };

  const actionIcons = (
    <div className="flex items-center gap-0.5 shrink-0">
      <button
        type="button"
        disabled={disabled}
        onClick={handleToggleFormat}
        className={`h-8 w-8 inline-flex items-center justify-center rounded-md transition-colors shrink-0 ${
          isExpanded
            ? "bg-[#E8EBFA] text-[#5B5FC7] dark:bg-[#3D3E66] dark:text-[#C5C8FF]"
            : "text-muted-foreground hover:text-foreground hover:bg-accent"
        }`}
        title={t("chat.format_toolbar_toggle", { defaultValue: "Định dạng tin nhắn" })}
        aria-label={t("chat.format_toolbar_toggle", { defaultValue: "Định dạng tin nhắn" })}
        data-testid="chat-format-toggle-btn"
      >
        <ALargeSmall className="h-4 w-4" />
      </button>

      <EmojiPickerPopover
        onSelect={handleEmoji}
        disabled={disabled}
        testId={emojiTestId}
      />

      {onSelectFile && (
        <>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={disabled}
            onClick={() => fileInputRef.current?.click()}
            className="h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
            title={t("chat.attach_file_tooltip", { defaultValue: "Đính kèm ảnh hoặc tài liệu (hoặc dán Ctrl+V)" })}
            aria-label={t("chat.attach_file_label", { defaultValue: "Đính kèm tệp" })}
            data-testid={attachTestId}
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
              if (f) onSelectFile(f);
            }}
            data-testid={fileInputTestId}
          />
        </>
      )}

      <div className="h-5 w-px bg-border/70 mx-0.5 shrink-0" aria-hidden="true" />

      <button
        type="submit"
        disabled={!canSend || isSending || disabled}
        className={`h-8 w-8 inline-flex items-center justify-center rounded-md transition-colors shrink-0 ${
          !canSend || isSending || disabled
            ? "text-muted-foreground/50 cursor-not-allowed"
            : "text-[#5B5FC7] dark:text-[#7F85F5] hover:bg-[#E8EBFA]/60 dark:hover:bg-[#3D3E66]/60"
        }`}
        aria-label={sendAriaLabel}
        data-testid={sendTestId}
      >
        {isSending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <SendHorizontal className="h-4 w-4" />
        )}
      </button>
    </div>
  );

  if (isExpanded) {
    return (
      <div className="relative">
      {mentionDropdown}
      <form
        onSubmit={onSubmit}
        className="rounded-md border border-border/80 bg-background transition-colors focus-within:border-b-2 focus-within:border-b-[#5B5FC7] dark:focus-within:border-b-[#7F85F5] overflow-hidden"
        data-testid="teams-rich-composer-expanded"
      >
        {/* Top Formatting Toolbar */}
        <div className="px-2 py-1 border-b border-border/50 flex items-center justify-between gap-1 flex-wrap bg-[#FAFAFA] dark:bg-[#242424]">
          <div className="flex items-center gap-0.5 flex-wrap">
            <ToolbarBtn label="Bold" onClick={() => wrapSelection("**", "**", "bold")} disabled={disabled}>
              <Bold className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label="Italic" onClick={() => wrapSelection("*", "*", "italic")} disabled={disabled}>
              <Italic className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label="Strikethrough" onClick={() => wrapSelection("~~", "~~", "text")} disabled={disabled}>
              <Strikethrough className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <div className="h-4 w-px bg-border/70 mx-1" aria-hidden="true" />
            <ToolbarBtn label="Bullet list" onClick={() => prefixLines("- ")} disabled={disabled}>
              <List className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label="Numbered list" onClick={() => prefixLines("1. ")} disabled={disabled}>
              <ListOrdered className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label="Quote" onClick={() => prefixLines("> ")} disabled={disabled}>
              <Quote className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <div className="h-4 w-px bg-border/70 mx-1" aria-hidden="true" />
            <ToolbarBtn label="Link" onClick={() => wrapSelection("[", "](https://)", "text")} disabled={disabled}>
              <Link2 className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn label="Inline code" onClick={() => wrapSelection("`", "`", "code")} disabled={disabled}>
              <Code className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label="Code block"
              onClick={() => wrapSelection("```\n", "\n```", "code")}
              disabled={disabled}
            >
              <FileCode2 className="h-3.5 w-3.5" />
            </ToolbarBtn>
            <ToolbarBtn
              label={t("chat.insert_table", { defaultValue: "Chèn bảng" })}
              onClick={() => {
                const start = textareaRef.current?.selectionStart ?? value.length;
                const needsGap = start > 0 && value[start - 1] !== "\n";
                insertAtCursor(`${needsGap ? "\n\n" : ""}${SAMPLE_TABLE_MD}\n`, textareaRef.current, true);
              }}
              disabled={disabled}
            >
              <Table2 className="h-3.5 w-3.5" />
            </ToolbarBtn>
          </div>

          <ToolbarBtn
            label={t("chat.discard_draft", { defaultValue: "Xóa nháp" })}
            onClick={handleDiscard}
            disabled={disabled}
            className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </ToolbarBtn>
        </div>

        {/* Multi-line Textarea */}
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            updateMentionContext(e.target.value, e.target.selectionStart ?? e.target.value.length);
          }}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape" && mentionQuery) {
              e.preventDefault();
              setMentionQuery(null);
              return;
            }
            if (filteredMentions.length > 0 && e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
              e.preventDefault();
              applyMention(filteredMentions[0]);
              return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              onSubmit();
            }
          }}
          placeholder={placeholder}
          disabled={disabled}
          className="min-h-[96px] max-h-[240px] w-full resize-y bg-transparent border-0 focus:outline-none text-base md:text-sm px-3 py-2 text-foreground placeholder:text-muted-foreground"
          data-testid={inputTestId}
        />

        {/* Bottom Action Row */}
        <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 border-t border-border/30">
          <span className="text-[10.5px] text-muted-foreground hidden sm:inline">
            {t("chat.rich_composer_hint", { defaultValue: "Ctrl+Enter để gửi • Dán ảnh hoặc bảng từ Excel/Web" })}
          </span>
          <div className="ml-auto">{actionIcons}</div>
        </div>
      </form>
      </div>
    );
  }

  return (
    <div className="relative">
    {mentionDropdown}
    <form
      onSubmit={onSubmit}
      className="flex items-center gap-1 rounded-md border border-border/80 bg-background px-2.5 py-1.5 transition-colors focus-within:border-b-2 focus-within:border-b-[#5B5FC7] dark:focus-within:border-b-[#7F85F5]"
    >
      <Input
        ref={inputRef}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          updateMentionContext(e.target.value, e.target.selectionStart ?? e.target.value.length);
        }}
        onPaste={handlePaste}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" && mentionQuery) {
            e.preventDefault();
            setMentionQuery(null);
            return;
          }
          if (filteredMentions.length > 0 && e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            applyMention(filteredMentions[0]);
            return;
          }
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            onSubmit();
            return;
          }
          if (e.key === "Enter" && !chatEnterToSend) {
            e.preventDefault();
            setIsExpanded(true);
            setTimeout(() => textareaRef.current?.focus(), 0);
          }
        }}
        placeholder={placeholder}
        disabled={disabled}
        className="flex-1 bg-transparent border-0 shadow-none focus-visible:ring-0 text-base md:text-sm px-1.5 py-1 min-w-0 h-8"
        data-testid={inputTestId}
      />
      {actionIcons}
    </form>
    </div>
  );
};

function ToolbarBtn({
  label,
  onClick,
  disabled,
  className = "text-muted-foreground hover:text-foreground hover:bg-accent",
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`h-7 w-7 inline-flex items-center justify-center rounded transition-colors disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}
