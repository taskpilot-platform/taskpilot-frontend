import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdaptiveProposalDetail, AdaptiveScopeSummary } from "@/types/admin";

interface AdaptiveProposalActionsProps {
  learningEnabled: boolean;
  loading?: boolean;
  detail: AdaptiveProposalDetail | null;
  scope: AdaptiveScopeSummary | null;
  projectId?: number;
  managerId?: number;
  mode?: string;
  onEvaluate: (proposalId: string, evaluationAsOf: string, expectedVersion: number) => Promise<void>;
  onApprove: (proposalId: string, expectedVersion: number, reason: string) => Promise<void>;
  onActivate: (proposalId: string, expectedVersion: number, expectedScopeRevision: number) => Promise<void>;
  onRollback: (
    projectId: number,
    managerId: number,
    targetProposalId: string | null,
    expectedScopeRevision: number,
    reason: string,
  ) => Promise<void>;
}

type PendingConfirm = "APPROVE" | "ACTIVATE" | "ROLLBACK" | null;

export function AdaptiveProposalActions({
  learningEnabled,
  loading = false,
  detail,
  scope,
  projectId,
  managerId,
  mode,
  onEvaluate,
  onApprove,
  onActivate,
  onRollback,
}: AdaptiveProposalActionsProps) {
  const { t } = useTranslation();
  const [evalAsOfInput, setEvalAsOfInput] = useState(() => new Date().toISOString().replace(/\.\d{3}Z$/, "Z"));
  const [approveReason, setApproveReason] = useState("");
  const [rollbackTarget, setRollbackTarget] = useState<string>("__BASELINE__");
  const [rollbackReason, setRollbackReason] = useState("");
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  // Reset confirmation, reason, and rollback target states whenever selected proposal or scope changes
  useEffect(() => {
    setPendingConfirm(null);
    setApproveReason("");
    setRollbackTarget("__BASELINE__");
    setRollbackReason("");
  }, [detail?.proposalId, detail?.version, scope?.scopeId, scope?.scopeRevision, projectId, managerId, mode]);

  const runGuarded = async (fn: () => Promise<void>) => {
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await fn();
      setPendingConfirm(null);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const effectiveMode = (mode || "BALANCED").toUpperCase();
  const detailMatchesFilter =
    !loading &&
    detail != null &&
    (projectId == null || detail.projectId === projectId) &&
    (managerId == null || detail.managerId === managerId) &&
    (!mode || detail.heuristicMode.toUpperCase() === mode.toUpperCase());
  const scopeMatchesFilter =
    !loading &&
    scope != null &&
    scope.scopeId != null &&
    projectId != null &&
    managerId != null &&
    effectiveMode === "BALANCED" &&
    scope.projectId === projectId &&
    scope.managerId === managerId &&
    (scope.heuristicMode || "").toUpperCase() === effectiveMode;

  const canEvaluate =
    learningEnabled &&
    detailMatchesFilter &&
    (detail.status === "WAITING_VALIDATION" ||
      detail.status === "REVIEWABLE" ||
      detail.status === "NO_IMPROVEMENT") &&
    Boolean(evalAsOfInput.trim());
  const canApprove = learningEnabled && detailMatchesFilter && detail.status === "REVIEWABLE";
  const canActivate = learningEnabled && detailMatchesFilter && detail.status === "APPROVED";
  const canRollback = learningEnabled && scopeMatchesFilter;

  return (
    <Card data-testid="adaptive-proposal-actions">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{t("admin.adaptive.p9_actions_title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        {detail && (
          <div className="space-y-3 border-b pb-4">
            {/* Evaluate Holdout */}
            {(detail.status === "WAITING_VALIDATION" ||
              detail.status === "REVIEWABLE" ||
              detail.status === "NO_IMPROVEMENT") && (
              <div className="flex flex-col sm:flex-row gap-2 items-end">
                <div className="flex-1 w-full">
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    {t("admin.adaptive.p9_eval_as_of_label")}
                  </label>
                  <Input
                    value={evalAsOfInput}
                    onChange={(e) => setEvalAsOfInput(e.target.value)}
                    data-testid="adaptive-eval-as-of-input"
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!canEvaluate || submitting}
                  onClick={() =>
                    runGuarded(() => onEvaluate(detail.proposalId, evalAsOfInput.trim(), detail.version))
                  }
                  data-testid="adaptive-evaluate-btn"
                >
                  {submitting ? t("admin.adaptive.p9_evaluating") : t("admin.adaptive.p9_evaluate_btn")}
                </Button>
              </div>
            )}

            {/* Approve (REVIEWABLE only, explicit confirmation, NEVER auto-activates) */}
            {detail.status === "REVIEWABLE" && (
              <div className="space-y-2 rounded-md border p-3">
                <label className="block text-xs font-medium text-muted-foreground">
                  {t("admin.adaptive.p9_approve_reason_label")}
                </label>
                <Input
                  value={approveReason}
                  onChange={(e) => setApproveReason(e.target.value)}
                  placeholder={t("admin.adaptive.p9_approve_reason_placeholder")}
                  data-testid="adaptive-approve-reason-input"
                />
                {pendingConfirm === "APPROVE" ? (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={!canApprove || submitting || !approveReason.trim()}
                      onClick={() =>
                        runGuarded(() => onApprove(detail.proposalId, detail.version, approveReason.trim()))
                      }
                      data-testid="adaptive-approve-confirm-btn"
                    >
                      {t("admin.adaptive.p9_approve_confirm")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => setPendingConfirm(null)}
                    >
                      {t("admin.adaptive.p9_cancel_confirm")}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!canApprove || submitting || !approveReason.trim()}
                    onClick={() => setPendingConfirm("APPROVE")}
                    data-testid="adaptive-approve-btn"
                  >
                    {t("admin.adaptive.p9_approve_btn")}
                  </Button>
                )}
              </div>
            )}

            {/* Activate (APPROVED only, explicit confirmation, carries expectedVersion + expectedScopeRevision) */}
            {detail.status === "APPROVED" && (
              <div className="space-y-2 rounded-md border p-3">
                {pendingConfirm === "ACTIVATE" ? (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={!canActivate || submitting}
                      onClick={() =>
                        runGuarded(() =>
                          onActivate(
                            detail.proposalId,
                            detail.version,
                            scope?.scopeRevision ?? detail.scopeRevision,
                          ),
                        )
                      }
                      data-testid="adaptive-activate-confirm-btn"
                    >
                      {t("admin.adaptive.p9_activate_confirm")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => setPendingConfirm(null)}
                    >
                      {t("admin.adaptive.p9_cancel_confirm")}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!canActivate || submitting}
                    onClick={() => setPendingConfirm("ACTIVATE")}
                    data-testid="adaptive-activate-btn"
                  >
                    {t("admin.adaptive.p9_activate_btn")}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Scope Rollback */}
        <div className="space-y-2">
          <div className="font-semibold">{t("admin.adaptive.p9_rollback_title")}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                {t("admin.adaptive.p9_rollback_target_label")}
              </label>
              <select
                value={rollbackTarget}
                onChange={(e) => setRollbackTarget(e.target.value)}
                data-testid="adaptive-rollback-target-select"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-xs shadow-xs"
              >
                <option value="__BASELINE__">{t("admin.adaptive.p9_rollback_baseline_option")}</option>
                {(scope?.rollbackTargets ?? []).map((target) => (
                  <option key={target.proposalId} value={target.proposalId}>
                    {target.weightVersion} ({target.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                {t("admin.adaptive.p9_rollback_reason_label")}
              </label>
              <Input
                value={rollbackReason}
                onChange={(e) => setRollbackReason(e.target.value)}
                placeholder={t("admin.adaptive.p9_rollback_reason_placeholder")}
                data-testid="adaptive-rollback-reason-input"
              />
            </div>
          </div>
          {pendingConfirm === "ROLLBACK" ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={!canRollback || submitting || !rollbackReason.trim()}
                onClick={() =>
                  runGuarded(async () => {
                    if (projectId == null || managerId == null || scope == null) return;
                    await onRollback(
                      projectId,
                      managerId,
                      rollbackTarget === "__BASELINE__" ? null : rollbackTarget,
                      scope.scopeRevision,
                      rollbackReason.trim(),
                    );
                    setRollbackReason("");
                  })
                }
                data-testid="adaptive-rollback-confirm-btn"
              >
                {t("admin.adaptive.p9_rollback_confirm")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={submitting}
                onClick={() => setPendingConfirm(null)}
              >
                {t("admin.adaptive.p9_cancel_confirm")}
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!canRollback || submitting || !rollbackReason.trim()}
              onClick={() => setPendingConfirm("ROLLBACK")}
              data-testid="adaptive-rollback-btn"
            >
              {t("admin.adaptive.p9_rollback_btn")}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

