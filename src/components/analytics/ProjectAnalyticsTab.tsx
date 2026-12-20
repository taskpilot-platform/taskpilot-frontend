import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, BarChart3, Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { analyticsService } from "@/services/analytics.service";
import { sprintService } from "@/services/sprint.service";
import { getApiErrorMessage } from "@/lib/http";
import type {
  AnalyticsCoverageStatus,
  BurndownResponse,
  VelocityResponse,
  WorkloadResponse,
} from "@/types/analytics";
import type { SprintDto } from "@/types/sprint";
import { BurndownChart, VelocityChart, WorkloadChart } from "./AnalyticsCharts";

export interface ProjectAnalyticsTabProps {
  projectId: number;
  sprints?: SprintDto[];
  projectTimezoneId?: string;
}

interface AsyncPanelState<T> {
  key: string | null;
  projectId: number;
  data: T | null;
  error: string | null;
}

function coverageBadgeVariant(
  status: AnalyticsCoverageStatus | "MISSING_SNAPSHOT" | "INVALID_SNAPSHOT",
): "default" | "secondary" | "outline" | "destructive" {
  if (status === "COMPLETE") return "default";
  if (status === "PARTIAL") return "secondary";
  if (status === "INVALID_SNAPSHOT") return "destructive";
  return "outline";
}

function pickDefaultSprintId(sprints: SprintDto[]): number | null {
  if (sprints.length === 0) return null;
  const active = sprints.find((s) => s.status === "ACTIVE");
  if (active) return active.id;
  const completed = [...sprints].reverse().find((s) => s.status === "COMPLETED");
  if (completed) return completed.id;
  return sprints[0].id;
}

function formatIso(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export function ProjectAnalyticsTab({
  projectId,
  sprints: propSprints,
  projectTimezoneId,
}: ProjectAnalyticsTabProps) {
  const { t } = useTranslation();

  const [fetchedSprintsState, setFetchedSprintsState] = useState<{
    projectId: number;
    items: SprintDto[];
  }>({ projectId, items: [] });

  const sprints = useMemo(() => {
    const raw =
      propSprints !== undefined
        ? propSprints
        : fetchedSprintsState.projectId === projectId
          ? fetchedSprintsState.items
          : [];
    // Never send a sprintId belonging to another project during transitions.
    return raw.filter((s) => s.projectId === projectId);
  }, [propSprints, fetchedSprintsState, projectId]);

  const [selectedSprintState, setSelectedSprintState] = useState<{
    projectId: number;
    sprintId: number | null;
  }>({ projectId, sprintId: null });

  const activeSprintId = useMemo(() => {
    const chosen =
      selectedSprintState.projectId === projectId ? selectedSprintState.sprintId : null;
    if (chosen !== null && sprints.some((s) => s.id === chosen)) {
      return chosen;
    }
    return pickDefaultSprintId(sprints);
  }, [projectId, selectedSprintState, sprints]);

  const [draftState, setDraftState] = useState<{
    projectId: number;
    from: string;
    to: string;
    zone: string;
    zoneTouched: boolean;
  }>({ projectId, from: "", to: "", zone: projectTimezoneId ?? "", zoneTouched: false });

  const draft = useMemo(() => {
    if (draftState.projectId !== projectId) {
      return { projectId, from: "", to: "", zone: projectTimezoneId ?? "", zoneTouched: false };
    }
    if (!draftState.zoneTouched) {
      return { ...draftState, zone: projectTimezoneId ?? "" };
    }
    return draftState;
  }, [draftState, projectId, projectTimezoneId]);

  const [appliedFilters, setAppliedFilters] = useState<{
    projectId: number;
    from: string;
    to: string;
    zone: string;
  }>({ projectId, from: "", to: "", zone: "" });
  const [velocityLimit, setVelocityLimit] = useState(12);
  const [refreshTick, setRefreshTick] = useState(0);

  const [burndownState, setBurndownState] = useState<AsyncPanelState<BurndownResponse>>({
    key: null,
    projectId,
    data: null,
    error: null,
  });
  const [velocityState, setVelocityState] = useState<AsyncPanelState<VelocityResponse>>({
    key: null,
    projectId,
    data: null,
    error: null,
  });
  const [workloadState, setWorkloadState] = useState<AsyncPanelState<WorkloadResponse>>({
    key: null,
    projectId,
    data: null,
    error: null,
  });

  const activeProjectIdRef = useRef(projectId);
  const sprintSeqRef = useRef(0);
  const burndownSeqRef = useRef(0);
  const velocitySeqRef = useRef(0);
  const workloadSeqRef = useRef(0);

  useEffect(() => {
    activeProjectIdRef.current = projectId;
  }, [projectId]);

  useEffect(() => {
    if (propSprints !== undefined) return;
    const seq = ++sprintSeqRef.current;
    const targetPid = projectId;
    sprintService
      .listSprints(targetPid)
      .then((res) => {
        if (activeProjectIdRef.current !== targetPid || sprintSeqRef.current !== seq) {
          return;
        }
        setFetchedSprintsState({ projectId: targetPid, items: res.data ?? [] });
      })
      .catch(() => {
        if (activeProjectIdRef.current !== targetPid || sprintSeqRef.current !== seq) {
          return;
        }
        setFetchedSprintsState({ projectId: targetPid, items: [] });
      });
  }, [projectId, propSprints]);

  const effectiveFilters = useMemo(() => {
    if (appliedFilters.projectId === projectId) return appliedFilters;
    return { projectId, from: "", to: "", zone: "" };
  }, [appliedFilters, projectId]);

  const burndownKey =
    activeSprintId === null
      ? null
      : `${projectId}:${activeSprintId}:${effectiveFilters.from}:${effectiveFilters.to}:${effectiveFilters.zone}:${refreshTick}`;
  const velocityKey = `${projectId}:${velocityLimit}:${effectiveFilters.zone}:${refreshTick}`;
  const workloadKey = `${projectId}:${refreshTick}`;

  useEffect(() => {
    if (activeSprintId === null || burndownKey === null) return;
    const seq = ++burndownSeqRef.current;
    const targetPid = projectId;
    const requestKey = burndownKey;
    let cancelled = false;

    analyticsService
      .getBurndown(targetPid, {
        sprintId: activeSprintId,
        from: effectiveFilters.from || undefined,
        to: effectiveFilters.to || undefined,
        zone: effectiveFilters.zone || undefined,
      })
      .then((res) => {
        if (cancelled || activeProjectIdRef.current !== targetPid || burndownSeqRef.current !== seq) {
          return;
        }
        setBurndownState({ key: requestKey, projectId: targetPid, data: res.data, error: null });
      })
      .catch((err) => {
        if (cancelled || activeProjectIdRef.current !== targetPid || burndownSeqRef.current !== seq) {
          return;
        }
        setBurndownState({
          key: requestKey,
          projectId: targetPid,
          data: null,
          error: getApiErrorMessage(err),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, activeSprintId, effectiveFilters.from, effectiveFilters.to, effectiveFilters.zone, burndownKey]);

  useEffect(() => {
    const seq = ++velocitySeqRef.current;
    const targetPid = projectId;
    const requestKey = velocityKey;
    let cancelled = false;

    analyticsService
      .getVelocity(targetPid, {
        limit: velocityLimit,
        zone: effectiveFilters.zone || undefined,
      })
      .then((res) => {
        if (cancelled || activeProjectIdRef.current !== targetPid || velocitySeqRef.current !== seq) {
          return;
        }
        setVelocityState({ key: requestKey, projectId: targetPid, data: res.data, error: null });
      })
      .catch((err) => {
        if (cancelled || activeProjectIdRef.current !== targetPid || velocitySeqRef.current !== seq) {
          return;
        }
        setVelocityState({
          key: requestKey,
          projectId: targetPid,
          data: null,
          error: getApiErrorMessage(err),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, velocityLimit, effectiveFilters.zone, velocityKey]);

  useEffect(() => {
    const seq = ++workloadSeqRef.current;
    const targetPid = projectId;
    const requestKey = workloadKey;
    let cancelled = false;

    analyticsService
      .getWorkload(targetPid)
      .then((res) => {
        if (cancelled || activeProjectIdRef.current !== targetPid || workloadSeqRef.current !== seq) {
          return;
        }
        setWorkloadState({ key: requestKey, projectId: targetPid, data: res.data, error: null });
      })
      .catch((err) => {
        if (cancelled || activeProjectIdRef.current !== targetPid || workloadSeqRef.current !== seq) {
          return;
        }
        setWorkloadState({
          key: requestKey,
          projectId: targetPid,
          data: null,
          error: getApiErrorMessage(err),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, workloadKey]);

  const handleRefresh = useCallback(() => {
    setRefreshTick((tick) => tick + 1);
  }, []);

  const handleApplyFilters = (event: React.FormEvent) => {
    event.preventDefault();
    setAppliedFilters({
      projectId,
      from: draft.from.trim(),
      to: draft.to.trim(),
      zone: draft.zone.trim(),
    });
  };

  const burndownLoading = burndownKey !== null && burndownState.key !== burndownKey;
  const burndown = burndownState.projectId === projectId && burndownState.key === burndownKey
    ? burndownState
    : null;

  const velocityLoading = velocityState.key !== velocityKey;
  const velocity = velocityState.projectId === projectId && velocityState.key === velocityKey
    ? velocityState
    : null;

  const workloadLoading = workloadState.key !== workloadKey;
  const workload = workloadState.projectId === projectId && workloadState.key === workloadKey
    ? workloadState
    : null;

  const displayZone =
    burndown?.data?.zone || velocity?.data?.zone || projectTimezoneId || "Asia/Ho_Chi_Minh";
  const missingVal = t("analytics.missing_value");

  return (
    <div className="space-y-6" data-testid="project-analytics-tab">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <BarChart3 className="h-5 w-5 text-primary" />
            {t("analytics.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("analytics.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">
            {t("analytics.unit_badge", { unit: "TASK_COUNT" })}
          </Badge>
          <Badge variant="outline">
            {t("analytics.zone_badge", { zone: displayZone })}
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            data-testid="analytics-refresh-btn"
            onClick={handleRefresh}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("analytics.refresh")}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-4">
          <form
            onSubmit={handleApplyFilters}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end"
          >
            <div className="space-y-1">
              <Label htmlFor="analytics-sprint">{t("analytics.select_sprint")}</Label>
              <select
                id="analytics-sprint"
                data-testid="analytics-sprint-select"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={activeSprintId ?? ""}
                onChange={(e) => {
                  const raw = e.target.value;
                  setSelectedSprintState({
                    projectId,
                    sprintId: raw ? Number(raw) : null,
                  });
                }}
              >
                {sprints.length === 0 && (
                  <option value="">{t("analytics.no_sprints")}</option>
                )}
                {sprints.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.status})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="analytics-from">{t("analytics.from_date")}</Label>
              <Input
                id="analytics-from"
                type="date"
                value={draft.from}
                onChange={(e) => setDraftState({ ...draft, projectId, from: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="analytics-to">{t("analytics.to_date")}</Label>
              <Input
                id="analytics-to"
                type="date"
                value={draft.to}
                onChange={(e) => setDraftState({ ...draft, projectId, to: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="analytics-zone">{t("analytics.zone_label")}</Label>
              <Input
                id="analytics-zone"
                placeholder={projectTimezoneId || "Asia/Ho_Chi_Minh"}
                value={draft.zone}
                onChange={(e) => setDraftState({ ...draft, projectId, zone: e.target.value, zoneTouched: true })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="analytics-limit">{t("analytics.velocity_limit")}</Label>
              <select
                id="analytics-limit"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={velocityLimit}
                onChange={(e) => setVelocityLimit(Number(e.target.value))}
              >
                {[3, 6, 9, 12].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" size="sm" className="h-9" data-testid="analytics-apply-btn">
              {t("analytics.apply_filters")}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Burndown Card */}
      <Card data-testid="analytics-burndown-card">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>{t("analytics.burndown.title")}</CardTitle>
            <CardDescription>{t("analytics.burndown.description")}</CardDescription>
          </div>
          {burndown?.data && (
            <Badge variant={coverageBadgeVariant(burndown.data.coverage.status)}>
              {t(`analytics.coverage.${burndown.data.coverage.status}`)}
            </Badge>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {burndownLoading && (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("analytics.loading")}
            </div>
          )}
          {!burndownLoading && burndown?.error && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">{t("analytics.error_title")}</p>
                <p>{burndown.error}</p>
              </div>
            </div>
          )}
          {!burndownLoading && !burndown?.error && activeSprintId === null && (
            <p className="py-6 text-sm text-muted-foreground">{t("analytics.no_sprints")}</p>
          )}
          {!burndownLoading && !burndown?.error && burndown?.data && (
            <>
              <div className="space-y-1 text-xs text-muted-foreground">
                <p>
                  {t(`analytics.source.${burndown.data.coverage.source}`, {
                    defaultValue: burndown.data.coverage.source,
                  })}{" "}
                  ·{" "}
                  {burndown.data.coverage.availableSince
                    ? t("analytics.available_since", {
                        time: formatIso(burndown.data.coverage.availableSince),
                      })
                    : t("analytics.available_since_none")}
                </p>
                {burndown.data.coverage.gaps.length > 0 && (
                  <ul className="list-disc pl-5 text-amber-700 dark:text-amber-400">
                    {burndown.data.coverage.gaps.map((gap) => (
                      <li key={gap}>{gap}</li>
                    ))}
                  </ul>
                )}
              </div>

              {burndown.data.coverage.status === "NO_HISTORY" ? (
                <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                  {t("analytics.burndown.no_history")}
                </div>
              ) : (
                <BurndownChart days={burndown.data.days} />
              )}

              {burndown.data.days.length > 0 && (
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">{t("analytics.burndown.col_date")}</th>
                        <th className="px-3 py-2 font-medium">{t("analytics.burndown.col_scope")}</th>
                        <th className="px-3 py-2 font-medium">{t("analytics.burndown.col_remaining")}</th>
                        <th className="px-3 py-2 font-medium">{t("analytics.burndown.col_accepted")}</th>
                        <th className="px-3 py-2 font-medium">{t("analytics.burndown.col_legacy")}</th>
                        <th className="px-3 py-2 font-medium">{t("analytics.burndown.col_self_attested")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {burndown.data.days.map((day) => (
                        <tr key={day.date} data-testid={`burndown-row-${day.date}`}>
                          <td className="px-3 py-1.5 font-mono">{day.date}</td>
                          <td className="px-3 py-1.5">{day.scopeTasks ?? missingVal}</td>
                          <td className="px-3 py-1.5">{day.remainingTasks ?? missingVal}</td>
                          <td className="px-3 py-1.5">{day.acceptedDoneTasks ?? missingVal}</td>
                          <td className="px-3 py-1.5">{day.legacyDoneTasks ?? missingVal}</td>
                          <td className="px-3 py-1.5">{day.selfAttestedDoneTasks ?? missingVal}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Velocity Card */}
      <Card data-testid="analytics-velocity-card">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>{t("analytics.velocity.title")}</CardTitle>
            <CardDescription>{t("analytics.velocity.description")}</CardDescription>
          </div>
          {velocity?.data && (
            <Badge variant={coverageBadgeVariant(velocity.data.coverage.status)}>
              {t(`analytics.coverage.${velocity.data.coverage.status}`)}
            </Badge>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {velocityLoading && (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("analytics.loading")}
            </div>
          )}
          {!velocityLoading && velocity?.error && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">{t("analytics.error_title")}</p>
                <p>{velocity.error}</p>
              </div>
            </div>
          )}
          {!velocityLoading && !velocity?.error && velocity?.data && (
            <>
              <div className="space-y-1 text-xs text-muted-foreground">
                <p>
                  {t(`analytics.source.${velocity.data.coverage.source}`, {
                    defaultValue: velocity.data.coverage.source,
                  })}{" "}
                  · {t("analytics.unit_badge", { unit: velocity.data.unit })}
                </p>
                {velocity.data.coverage.gaps.length > 0 && (
                  <ul className="list-disc pl-5 text-amber-700 dark:text-amber-400">
                    {velocity.data.coverage.gaps.map((gap) => (
                      <li key={gap}>{gap}</li>
                    ))}
                  </ul>
                )}
              </div>

              {velocity.data.sprints.length === 0 ? (
                <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                  {t("analytics.velocity.empty")}
                </div>
              ) : (
                <>
                  <VelocityChart sprints={velocity.data.sprints} />
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 font-medium">{t("analytics.velocity.col_sprint")}</th>
                          <th className="px-3 py-2 font-medium">{t("analytics.velocity.col_closed_at")}</th>
                          <th className="px-3 py-2 font-medium">{t("analytics.velocity.col_accepted")}</th>
                          <th className="px-3 py-2 font-medium">{t("analytics.velocity.col_legacy")}</th>
                          <th className="px-3 py-2 font-medium">{t("analytics.velocity.col_self_attested")}</th>
                          <th className="px-3 py-2 font-medium">{t("analytics.velocity.col_carried")}</th>
                          <th className="px-3 py-2 font-medium">{t("analytics.velocity.col_status")}</th>
                          <th className="px-3 py-2 font-medium">{t("analytics.velocity.col_corrections")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {velocity.data.sprints.map((s) => (
                          <tr key={s.sprintId} data-testid={`velocity-row-${s.sprintId}`}>
                            <td className="px-3 py-1.5 font-medium">{s.sprintName}</td>
                            <td className="px-3 py-1.5 font-mono">{formatIso(s.closedAt)}</td>
                            <td className="px-3 py-1.5">{s.acceptedDoneTasks ?? missingVal}</td>
                            <td className="px-3 py-1.5">{s.legacyDoneTasks ?? missingVal}</td>
                            <td className="px-3 py-1.5">{s.selfAttestedDoneTasks ?? missingVal}</td>
                            <td className="px-3 py-1.5">{s.carriedOverTotal ?? missingVal}</td>
                            <td className="px-3 py-1.5">
                              <Badge variant={coverageBadgeVariant(s.coverageStatus)}>
                                {t(`analytics.coverage.${s.coverageStatus}`)}
                              </Badge>
                            </td>
                            <td className="px-3 py-1.5">
                              {s.corrections.length === 0 ? (
                                <span className="text-muted-foreground">
                                  {t("analytics.velocity.corrections_none")}
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  <Badge variant="outline">
                                    {t("analytics.velocity.corrections_label", {
                                      count: s.corrections.length,
                                    })}
                                  </Badge>
                                  {s.corrections.map((c) => (
                                    <p key={c.id} className="text-[11px] text-muted-foreground">
                                      <span className="font-mono">{c.correctionType}</span>
                                      {c.taskId !== null ? ` (#${c.taskId})` : ""}: {c.reason}
                                    </p>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Workload Card */}
      <Card data-testid="analytics-workload-card">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>{t("analytics.workload.title")}</CardTitle>
            <CardDescription>{t("analytics.workload.description")}</CardDescription>
          </div>
          {workload?.data && (
            <Badge variant="outline">
              {t(`analytics.source.${workload.data.source}`, {
                defaultValue: workload.data.source,
              })}
            </Badge>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {workloadLoading && (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("analytics.loading")}
            </div>
          )}
          {!workloadLoading && workload?.error && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">{t("analytics.error_title")}</p>
                <p>{workload.error}</p>
              </div>
            </div>
          )}
          {!workloadLoading && !workload?.error && workload?.data && (
            <>
              <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                <p>{t("analytics.workload.as_of", { time: formatIso(workload.data.asOf) })}</p>
                <p className="italic">{t("analytics.workload.disclaimer")}</p>
                {(workload.data.unassignedOpenTasks > 0 ||
                  workload.data.unassignedOverdueTasks > 0) && (
                  <p className="font-medium text-amber-700 dark:text-amber-400">
                    {t("analytics.workload.unassigned_summary", {
                      open: workload.data.unassignedOpenTasks,
                      overdue: workload.data.unassignedOverdueTasks,
                    })}
                  </p>
                )}
              </div>

              {workload.data.members.length === 0 ? (
                <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                  {t("analytics.workload.empty")}
                </div>
              ) : (
                <>
                  <WorkloadChart members={workload.data.members} />
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 font-medium">{t("analytics.workload.col_member")}</th>
                          <th className="px-3 py-2 font-medium">{t("analytics.workload.col_open")}</th>
                          <th className="px-3 py-2 font-medium">{t("analytics.workload.col_overdue")}</th>
                          <th className="px-3 py-2 font-medium">{t("analytics.workload.col_score")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {workload.data.members.map((m) => (
                          <tr key={m.memberId} data-testid={`workload-row-${m.memberId}`}>
                            <td className="px-3 py-1.5 font-medium">{m.fullName}</td>
                            <td className="px-3 py-1.5">{m.openTasks}</td>
                            <td className="px-3 py-1.5">{m.overdueTasks}</td>
                            <td className="px-3 py-1.5">{m.activeWorkloadScore}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
