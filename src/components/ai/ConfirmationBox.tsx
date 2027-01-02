import { useTranslation } from "react-i18next";
import { AiActionButtons } from "./AiActionButtons";
import { formatFriendlyToolPayload } from "./aiChatHelpers";
import type { PendingActionConfirmation } from "./aiChatTypes";

interface PlannedTask {
  title: string;
  assigneeName?: string | null;
  dueDate?: string | null;
}

/** Several tasks behind one button: people have to see which ones. */
function plannedTasks(preview: unknown): PlannedTask[] {
  const tasks = (preview as { tasks?: unknown } | null | undefined)?.tasks;
  return Array.isArray(tasks) ? tasks.filter((task): task is PlannedTask => typeof task?.title === "string") : [];
}

/** What a person agrees to. The summary comes first, the raw values only on demand. */
export function ConfirmationBox({
  confirmation,
  onConfirmAction,
  onCancelAction,
}: {
  confirmation: PendingActionConfirmation;
  onConfirmAction?: (confirmation: PendingActionConfirmation) => void;
  onCancelAction?: (actionId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const tasks = plannedTasks(confirmation.preview);
  const details = formatFriendlyToolPayload(JSON.stringify(confirmation.arguments ?? {}));
  const day = (value: string) => {
    const date = new Date(`${value.slice(0, 10)}T00:00:00`);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(i18n.language);
  };

  return (
    <div
      data-testid="confirmation-box"
      className="max-w-xl overflow-hidden rounded-lg border border-amber-500/30 bg-amber-50/50 font-sans dark:bg-amber-950/20"
    >
      <div className="flex items-center gap-2 px-3 pt-2 pb-1.5">
        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-[10px] font-black text-amber-600 dark:text-amber-400">!</span>
        <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">{t("copilot.confirm_title")}</span>
      </div>
      <p className="px-3 pb-2 text-sm font-semibold text-foreground">{confirmation.summary || t("copilot.confirm_fallback")}</p>
      {tasks.length > 0 && (
        <ol className="list-decimal space-y-1 pb-2 pl-8 pr-3 text-sm">
          {tasks.map((task, index) => (
            <li key={index}>
              {task.title}
              <span className="text-muted-foreground">
                {task.assigneeName ? ` · ${task.assigneeName}` : ""}
                {task.dueDate ? ` · ${day(task.dueDate)}` : ""}
              </span>
            </li>
          ))}
        </ol>
      )}
      {details && (
        <details className="px-3 pb-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none">{t("copilot.confirm_details")}</summary>
          <pre className="mt-1 whitespace-pre-wrap break-words font-mono">{details.replace(/\*\*/g, "")}</pre>
        </details>
      )}
      <AiActionButtons key={confirmation.actionId} confirmation={confirmation} onConfirm={onConfirmAction} onCancel={onCancelAction} />
    </div>
  );
}
