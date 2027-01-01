import { useState, useEffect, useMemo } from "react";
import type { ToolEvent, PendingActionConfirmation } from "./aiChatTypes";
import { formatFriendlyToolPayload, parseConfirmationResult, recommendationOf } from "./aiChatHelpers";
import { ConfirmationBox } from "./ConfirmationBox";
import { TypewriterMarkdown } from "./TypewriterMarkdown";
import { RecommendationCard } from "./RecommendationCard";

export function ToolEventCard({
  tool,
  compact = false,
  hideConfirm = false,
  onConfirmAction,
  onCancelAction,
}: {
  tool: ToolEvent;
  compact?: boolean;
  hideConfirm?: boolean;
  onConfirmAction?: (confirmation: PendingActionConfirmation) => void;
  onCancelAction?: (actionId: string) => void;
}) {
  // Arguments: hiển thị friendly, ẩn ID
  const formattedArgs = formatFriendlyToolPayload(tool.arguments);
  const confirmation = tool.confirmation ?? parseConfirmationResult(tool.result);
  // Result: hiển thị friendly, ẩn ID. A proposal is shown by its own box, not as raw values.
  const formattedResult = confirmation ? "" : formatFriendlyToolPayload(tool.result);
  const recommendationView = recommendationOf(tool);

  return (
    <div className="font-mono text-[13px] my-1 group">
      <div className="flex items-start gap-2 text-neutral-800 dark:text-neutral-200">
        <span className="text-emerald-600 dark:text-emerald-500 select-none font-bold mt-[2px] opacity-80">{">"}</span>
        <div className="flex-1 break-words">
          <span className="font-bold text-blue-700 dark:text-blue-400">{tool.name}</span>
          {formattedArgs && (
            <span className="ml-2 text-neutral-500 dark:text-neutral-400 opacity-80">
              <TypewriterMarkdown text={formattedArgs.split('\n').map(l => l.replace(/^- /, '').replace(/\*\*/g, '')).join('  ')} speed={1} />
            </span>
          )}
        </div>
      </div>
      
      {/* Result: Dedicated recommendation card or Terminal style */}
      {recommendationView && !compact ? (
        <div className="mt-1.5 pl-[18px]">
          <RecommendationCard view={recommendationView} />
        </div>
      ) : (
        formattedResult && !compact && (
          <div className="mt-1.5 pl-[18px] text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-full opacity-90 prose prose-sm dark:prose-invert prose-p:my-0 prose-ul:my-0 prose-li:my-0 border-l-[2px] border-neutral-100 dark:border-neutral-800 ml-[5px]">
            <TypewriterMarkdown text={formattedResult} speed={1} />
          </div>
        )
      )}

      {/* Box Xác nhận vẫn giữ UI rõ ràng để user dễ click */}
      {confirmation && !hideConfirm && (
        <div className="mt-3 ml-[18px]">
          <ConfirmationBox confirmation={confirmation} onConfirmAction={onConfirmAction} onCancelAction={onCancelAction} />
        </div>
      )}
    </div>
  );
}

// Processing step indicator shown after each tool result while AI is still working
const PROCESSING_STEPS = [
  "Đang phân tích kết quả truy vấn...",
  "Lọc dữ liệu phù hợp yêu cầu...",
  "Đang xử lý thông tin...",
  "Tổng hợp dữ liệu...",
  "Chuẩn bị câu trả lời...",
  "Đối chiếu điều kiện...",
  "Xác thực kết quả...",
];

export function PostToolProcessingRow({ toolName, isComplete }: { toolName: string; isComplete: boolean }) {
  const [visible, setVisible] = useState(false);

  // Pick a deterministic step based on tool name so different tools show different labels
  const baseStep = useMemo(() => {
    const hash = toolName.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
    return hash % PROCESSING_STEPS.length;
  }, [toolName]);

  const [progress, setProgress] = useState({ toolName, isComplete, stepIdx: baseStep });
  if (progress.toolName !== toolName || progress.isComplete !== isComplete) {
    setProgress({ toolName, isComplete, stepIdx: baseStep });
  }
  const stepIdx = progress.stepIdx;

  useEffect(() => {
    const showTimer = setTimeout(() => setVisible(true), 3000);
    return () => clearTimeout(showTimer);
  }, []);

  useEffect(() => {
    if (isComplete) return;
    const interval = setInterval(() => {
      setProgress((prev) => ({ ...prev, stepIdx: (prev.stepIdx + 1) % PROCESSING_STEPS.length }));
    }, 2000);
    return () => clearInterval(interval);
  }, [isComplete, baseStep]);

  if (isComplete || !visible) return null;

  return (
    <div
      className="flex items-center gap-2 ml-[5px] pl-4 py-1.5 border-l-[2px] border-emerald-400/30"
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : 'translateY(4px)',
        transition: 'opacity 0.3s ease-out, transform 0.3s ease-out',
      }}
    >
      <span className="flex gap-[3px] items-center">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '0ms' }} />
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '150ms' }} />
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 animate-bounce" style={{ animationDelay: '300ms' }} />
      </span>
      <span className="text-[12px] font-medium text-emerald-600 dark:text-emerald-400 transition-all duration-500">
        {PROCESSING_STEPS[stepIdx]}
      </span>
    </div>
  );
}

// Wrapper hiển thị tuần tự từng tool card với delay
export function StaggeredToolCard({
  tool,
  delayMs = 0,
  hideConfirm = false,
  onConfirmAction,
  onCancelAction,
}: {
  tool: ToolEvent;
  delayMs?: number;
  hideConfirm?: boolean;
  onConfirmAction?: (confirmation: PendingActionConfirmation) => void;
  onCancelAction?: (actionId: string) => void;
}) {
  const [visible, setVisible] = useState(delayMs === 0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(true);
      requestAnimationFrame(() => setMounted(true));
    }, delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);

  if (!visible) return null;

  return (
    <div
      className="relative mb-2"
      style={{
        opacity: mounted ? 1 : 0,
        transform: mounted ? 'translateY(0)' : 'translateY(6px)',
        transition: 'opacity 0.25s ease-out, transform 0.25s ease-out',
      }}
    >
      <ToolEventCard
        tool={tool}
        hideConfirm={hideConfirm}
        onConfirmAction={onConfirmAction}
        onCancelAction={onCancelAction}
      />
    </div>
  );
}
