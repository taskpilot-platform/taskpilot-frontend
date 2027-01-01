import { useTranslation } from "react-i18next";
import type { AdaptiveScopeRow } from "@/types/admin";

const PENDING = "bg-violet-100 text-violet-800 dark:bg-violet-950/50 dark:text-violet-200";

const LOOK: Record<AdaptiveScopeRow["status"], string> = {
  READY: "bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-200",
  IN_REVIEW: PENDING,
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
  NO_CHANGE: "bg-muted text-foreground",
  INSUFFICIENT: "bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200",
};

/** A pending scope says which step it waits for; the other statuses speak for themselves. */
export function ScopeStatusBadge({ scope }: { scope: Pick<AdaptiveScopeRow, "status" | "proposalStatus"> }) {
  const { t } = useTranslation();
  const label =
    scope.status === "IN_REVIEW" && scope.proposalStatus
      ? t(`admin.adaptive.pending.${scope.proposalStatus}`)
      : t(`admin.adaptive.scope_status.${scope.status}`);
  return (
    <span
      data-testid="scope-status"
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${LOOK[scope.status]}`}
    >
      {label}
    </span>
  );
}
