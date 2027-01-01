import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { differenceInCalendarDays } from "date-fns";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AdaptiveScopeRow } from "@/types/admin";
import { ScopeStatusBadge } from "./ScopeStatusBadge";

interface ScopeTableProps {
  rows: AdaptiveScopeRow[];
  minimumSamples: number;
}

export function ScopeTable({ rows, minimumSamples }: ScopeTableProps) {
  const { t } = useTranslation();
  const { search } = useLocation();

  if (rows.length === 0) {
    return (
      <p data-testid="scopes-empty" className="py-12 text-center text-sm text-muted-foreground">
        {t("admin.adaptive.list_empty")}
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <Table className="min-w-[820px] [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4">
        <TableHeader>
          <TableRow>
            <TableHead>{t("admin.adaptive.col_project")}</TableHead>
            <TableHead>{t("admin.adaptive.col_manager")}</TableHead>
            <TableHead>{t("admin.adaptive.col_samples")}</TableHead>
            <TableHead>{t("admin.adaptive.col_status")}</TableHead>
            <TableHead>{t("admin.adaptive.col_last")}</TableHead>
            <TableHead>
              <span className="sr-only">{t("admin.adaptive.open")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={`${row.projectId}-${row.managerId}`} data-testid={`scope-${row.projectId}-${row.managerId}`}>
              <TableCell className="font-medium">{row.projectName}</TableCell>
              <TableCell>
                <div>{row.managerName}</div>
                <div className="text-xs text-muted-foreground">{row.managerEmail}</div>
              </TableCell>
              <TableCell>
                <SampleMeter count={row.sampleCount} minimum={minimumSamples} />
              </TableCell>
              <TableCell>
                <ScopeStatusBadge scope={row} />
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">
                <LastDecision at={row.lastDecisionAt} />
              </TableCell>
              <TableCell className="text-right">
                <Button asChild variant="outline" size="sm">
                  <Link
                    to={`/admin/adaptive/${row.projectId}/${row.managerId}`}
                    state={{ listSearch: search }}
                    aria-label={t("admin.adaptive.open_named", { manager: row.managerName, project: row.projectName })}
                  >
                    {t("admin.adaptive.open")}
                  </Link>
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Progress towards the number of decisions learning needs; a full bar needs no "out of". */
export function SampleMeter({ count, minimum }: { count: number; minimum: number }) {
  const { t } = useTranslation();
  const enough = count >= minimum;
  const label = t("admin.adaptive.samples_tip", { count, minimum });
  return (
    <div className="flex items-center gap-2.5">
      <div
        role="img"
        aria-label={label}
        title={label}
        className={`h-1.5 w-14 shrink-0 overflow-hidden rounded-full ${enough ? "bg-blue-100 dark:bg-blue-950" : "bg-amber-200 dark:bg-amber-950"}`}
      >
        <div
          className={`h-full rounded-full ${enough ? "bg-blue-600 dark:bg-blue-400" : "bg-amber-700 dark:bg-amber-500"}`}
          style={{ width: `${Math.min(100, (count / minimum) * 100)}%` }}
        />
      </div>
      <span className="whitespace-nowrap tabular-nums">
        {enough ? count : t("admin.adaptive.samples_short", { count, minimum })}
      </span>
    </div>
  );
}

function LastDecision({ at }: { at: string | null }) {
  const { t } = useTranslation();
  if (!at) return <>{t("admin.adaptive.last_never")}</>;
  const days = Math.max(0, differenceInCalendarDays(new Date(), new Date(at)));
  if (days === 0) return <>{t("admin.adaptive.last_today")}</>;
  if (days === 1) return <>{t("admin.adaptive.last_yesterday")}</>;
  return <>{t("admin.adaptive.last_days", { count: days })}</>;
}
