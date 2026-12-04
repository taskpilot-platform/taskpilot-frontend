import React, { useState } from "react";
import { Smile } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const EMOJI_GROUPS: Array<{
  id: string;
  label: string;
  items: Array<{ emoji: string; keywords: string }>;
}> = [
  {
    id: "popular",
    label: "Phổ biến",
    items: [
      { emoji: "😀", keywords: "smile happy grin cuoi vui" },
      { emoji: "😄", keywords: "smile laugh cuoi" },
      { emoji: "😂", keywords: "lol joy haha cuoi" },
      { emoji: "🤣", keywords: "rofl haha" },
      { emoji: "😊", keywords: "blush warm mim cuoi" },
      { emoji: "😍", keywords: "love heart eyes thich yeu" },
      { emoji: "🤔", keywords: "think hmm suy nghi" },
      { emoji: "😎", keywords: "cool ngau" },
      { emoji: "🥳", keywords: "party celebrate chuc mung" },
      { emoji: "😮", keywords: "wow surprised" },
      { emoji: "😢", keywords: "sad cry buon" },
      { emoji: "🙏", keywords: "thanks please cam on" },
    ],
  },
  {
    id: "reactions",
    label: "Tương tác",
    items: [
      { emoji: "👍", keywords: "like ok dong y thumbsup" },
      { emoji: "👎", keywords: "dislike ko dong y" },
      { emoji: "👏", keywords: "clap bravo vo tay" },
      { emoji: "❤️", keywords: "heart love tim" },
      { emoji: "🔥", keywords: "fire hot chay" },
      { emoji: "💯", keywords: "100 perfect chuan" },
      { emoji: "🎉", keywords: "tada celebrate" },
      { emoji: "🚀", keywords: "rocket ship launch deploy" },
      { emoji: "👀", keywords: "eyes look xem" },
      { emoji: "🤝", keywords: "handshake deal hop tac" },
    ],
  },
  {
    id: "work",
    label: "Công việc",
    items: [
      { emoji: "✅", keywords: "done check xong" },
      { emoji: "❌", keywords: "cross fail loi" },
      { emoji: "⚠️", keywords: "warning canh bao" },
      { emoji: "📌", keywords: "pin ghim note" },
      { emoji: "📅", keywords: "calendar lich meeting" },
      { emoji: "📋", keywords: "clipboard task checklist" },
      { emoji: "💡", keywords: "idea y tuong" },
      { emoji: "🛠️", keywords: "fix tool bug sua" },
      { emoji: "🐛", keywords: "bug issue" },
      { emoji: "⚡", keywords: "fast quick nhanh" },
      { emoji: "📊", keywords: "chart report bao cao" },
      { emoji: "🔗", keywords: "link url" },
    ],
  },
];

export const QUICK_REACTION_EMOJIS = ["👍", "❤️", "😂", "🎉", "🔥", "🚀", "👀", "✅"];

interface EmojiPickerPopoverProps {
  onSelect: (emoji: string) => void;
  disabled?: boolean;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  testId?: string;
}

export const EmojiPickerPopover: React.FC<EmojiPickerPopoverProps> = ({
  onSelect,
  disabled = false,
  align = "start",
  side = "top",
  testId = "emoji-picker-trigger",
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          disabled={disabled}
          className="h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
          title="Chèn Emoji"
          aria-label="Chèn Emoji"
          data-testid={testId}
        >
          <Smile className="h-4 w-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        side={side}
        className="w-72 p-2.5 space-y-2 z-50"
        data-testid="emoji-picker-popover"
      >
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tìm emoji (like, bug, xong, rocket...)"
          className="h-7 text-xs"
          data-testid="emoji-search-input"
        />
        <div className="max-h-56 overflow-y-auto space-y-2 pr-0.5">
          {EMOJI_GROUPS.map((group) => {
            const visible = q
              ? group.items.filter(
                  (item) =>
                    item.emoji.includes(q) || item.keywords.toLowerCase().includes(q)
                )
              : group.items;
            if (visible.length === 0) return null;
            return (
              <div key={group.id} className="space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-1">
                  {group.label}
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {visible.map((item) => (
                    <button
                      key={item.emoji}
                      type="button"
                      onClick={() => {
                        onSelect(item.emoji);
                        setOpen(false);
                      }}
                      className="h-8 w-full rounded-md hover:bg-accent flex items-center justify-center text-base transition-transform hover:scale-110"
                      data-testid={`emoji-option-${item.emoji}`}
                    >
                      {item.emoji}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
};
