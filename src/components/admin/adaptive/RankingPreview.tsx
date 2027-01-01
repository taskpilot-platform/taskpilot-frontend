import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getApiErrorMessage } from "@/lib/http";
import { adminAdaptiveService } from "@/services/admin.service";
import type { AdaptivePreviewCandidate, AdaptiveRankingPreview } from "@/types/admin";
import { formatShare } from "./adaptiveFormat";

const SHOWN = 5;

/** Ranks one real open task under both weight sets. The server stores nothing and assigns nobody. */
export function RankingPreview({ proposalId }: { proposalId: string }) {
  const { t } = useTranslation();
  const [taskId, setTaskId] = useState<number | undefined>();
  const [preview, setPreview] = useState<AdaptiveRankingPreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    adminAdaptiveService
      .previewProposal(proposalId, taskId)
      .then((res) => {
        if (!current) return;
        setPreview(res.data);
        setError(null);
      })
      .catch((err) => {
        if (current) setError(getApiErrorMessage(err));
      });
    return () => {
      current = false;
    };
  }, [proposalId, taskId]);

  const unskilled = preview ? preview.baseline.length - visible(preview.baseline).length : 0;

  return (
    <section className="space-y-3" data-testid="ranking-preview">
      <h2 className="font-semibold">{t("admin.adaptive.preview_title")}</h2>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : !preview ? (
        <div className="h-32 animate-pulse rounded bg-muted" aria-hidden />
      ) : !preview.task ? (
        <p className="text-sm text-muted-foreground">{t("admin.adaptive.preview_empty")}</p>
      ) : (
        <>
          <label className="block space-y-1 text-sm">
            <span className="text-muted-foreground">{t("admin.adaptive.preview_task")}</span>
            <select
              value={preview.task.taskId}
              onChange={(e) => setTaskId(Number(e.target.value))}
              className="h-9 w-full rounded-md border bg-background px-2"
            >
              {preview.tasks.map((task) => (
                <option key={task.taskId} value={task.taskId}>
                  {task.title} ({task.requiredSkills.join(", ")})
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Order title={t("admin.adaptive.preview_baseline")} candidates={preview.baseline} testId="preview-baseline" />
            <Order
              title={t("admin.adaptive.preview_learned")}
              candidates={preview.learned}
              previous={preview.baseline}
              testId="preview-learned"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {unskilled > 0 && `${t("admin.adaptive.preview_hidden", { count: unskilled })} `}
            {t("admin.adaptive.preview_note")}
          </p>
        </>
      )}
    </section>
  );
}

/** People with none of the required skills are ranked too, but they only make the change harder to see. */
function visible(candidates: AdaptivePreviewCandidate[]) {
  const suitable = candidates.filter((c) => c.fit > 0);
  return suitable.length > 0 ? suitable : candidates;
}

interface OrderProps {
  title: string;
  candidates: AdaptivePreviewCandidate[];
  /** When given, people who moved up against this order stand out. */
  previous?: AdaptivePreviewCandidate[];
  testId: string;
}

function Order({ title, candidates, previous, testId }: OrderProps) {
  const { t, i18n } = useTranslation();
  const rankBefore = new Map(previous?.map((c) => [c.userId, c.rank]));
  return (
    <div>
      <h3 className="mb-1.5 text-sm font-medium text-muted-foreground">{title}</h3>
      <ol className="space-y-1" data-testid={testId}>
        {visible(candidates).slice(0, SHOWN).map((candidate) => {
          const gained = (rankBefore.get(candidate.userId) ?? candidate.rank) - candidate.rank;
          return (
            <li
              key={candidate.userId}
              className={`flex items-baseline gap-2 rounded-md px-2 py-1.5 text-sm ${gained > 0 ? "bg-blue-50 dark:bg-blue-950/40" : ""}`}
            >
              <span className="w-4 shrink-0 text-right tabular-nums text-muted-foreground">{candidate.rank}</span>
              <span className="min-w-0">
                <span className="font-medium">{candidate.name}</span>
                {gained > 0 && (
                  <span className="ml-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
                    {t("admin.adaptive.preview_up", { count: gained })}
                  </span>
                )}
                <span className="block text-xs text-muted-foreground">
                  {t("admin.adaptive.preview_fit", { fit: formatShare(candidate.fit, i18n.language) })},{" "}
                  {candidate.activeTasks === 0
                    ? t("admin.adaptive.preview_free")
                    : t("admin.adaptive.preview_tasks", { count: candidate.activeTasks })}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
