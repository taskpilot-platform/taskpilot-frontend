import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type {
  AdaptiveProposalListResponse,
  AdaptiveProposalSummary,
} from "@/types/admin";
import { formatWeightTriplet, proposalStatusVariant } from "./adaptiveProposalFormat";

interface AdaptiveProposalListProps {
  data: AdaptiveProposalListResponse | null;
  loading: boolean;
  selectedProposalId: string | null;
  projectId?: number;
  managerId?: number;
  mode?: string;
  cutoffAtInput: string;
  onCutoffAtChange: (value: string) => void;
  onGenerate: () => Promise<void>;
  onSelectProposal: (proposalId: string) => void;
}

export function AdaptiveProposalList({
  data,
  loading,
  selectedProposalId,
  projectId,
  managerId,
  mode,
  cutoffAtInput,
  onCutoffAtChange,
  onGenerate,
  onSelectProposal,
}: AdaptiveProposalListProps) {
  const { t } = useTranslation();
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const learningEnabled = !loading && (data?.learningEnabled ?? false);
  const effectiveMode = (mode || "BALANCED").toUpperCase();
  const hasExactPilotScope =
    projectId != null && managerId != null && effectiveMode === "BALANCED";
  const canGenerate =
    !loading && data != null && learningEnabled && hasExactPilotScope && Boolean(cutoffAtInput.trim()) && !submitting;

  const handleGenerateClick = async () => {
    if (!canGenerate || submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onGenerate();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {data && !data.learningEnabled && (
        <div
          data-testid="adaptive-flag-off-banner"
          className="rounded-lg border border-amber-300 bg-amber-50/70 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <div className="font-semibold">{t("admin.adaptive.p9_flag_off_title")}</div>
          <p className="text-xs mt-1 opacity-90">{t("admin.adaptive.p9_flag_off_desc")}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Active Scope Summary (1 compact column) */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t("admin.adaptive.p9_scope_active_title")}</CardTitle>
            <CardDescription className="text-xs">
              {hasExactPilotScope
                ? `project=${projectId}, manager=${managerId}, mode=BALANCED`
                : t("admin.adaptive.p9_scope_select_hint")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {data?.scope ? (
              <div data-testid="adaptive-scope-summary" className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{t("admin.adaptive.p9_col_status")}</span>
                  <Badge
                    data-testid="adaptive-scope-active-badge"
                    variant={data.scope.activeProposalId ? "default" : "secondary"}
                  >
                    {data.scope.activeProposalId
                      ? t("admin.adaptive.p9_scope_adaptive")
                      : t("admin.adaptive.p9_scope_baseline")}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Version</span>
                  <code data-testid="adaptive-scope-weight-version" className="text-[11px]">
                    {data.scope.activeWeightVersion}
                  </code>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{t("admin.adaptive.p9_scope_revision")}</span>
                  <code data-testid="adaptive-scope-revision">{data.scope.scopeRevision}</code>
                </div>
              </div>
            ) : (
              <p className="text-muted-foreground">{t("admin.adaptive.p9_scope_select_hint")}</p>
            )}
          </CardContent>
        </Card>

        {/* Generate Frozen Proposal Form (2 columns — asymmetric Bento grid) */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t("admin.adaptive.p9_generate_title")}</CardTitle>
            <CardDescription className="text-xs">
              {t("admin.adaptive.p9_small_sample_notice")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col sm:flex-row gap-3 items-end">
              <div className="flex-1 w-full">
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  {t("admin.adaptive.p9_cutoff_label")}
                </label>
                <Input
                  value={cutoffAtInput}
                  onChange={(e) => onCutoffAtChange(e.target.value)}
                  placeholder="2026-12-10T00:00:00Z"
                  data-testid="adaptive-cutoff-input"
                />
              </div>
              <Button
                type="button"
                disabled={!canGenerate}
                onClick={handleGenerateClick}
                data-testid="adaptive-generate-proposal-btn"
              >
                {submitting ? t("admin.adaptive.p9_generating") : t("admin.adaptive.p9_generate_btn")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Proposals Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            {t("admin.adaptive.p9_proposals_title")} ({data?.proposals.length ?? 0})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading && !data ? (
            <p className="text-xs text-muted-foreground">Loading...</p>
          ) : !data || data.proposals.length === 0 ? (
            <p data-testid="adaptive-proposals-empty" className="text-xs text-muted-foreground">
              {t("admin.adaptive.p9_no_proposals")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse" data-testid="adaptive-proposals-table">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3">{t("admin.adaptive.p9_col_proposal")}</th>
                    <th className="py-2 pr-3">{t("admin.adaptive.p9_col_status")}</th>
                    <th className="py-2 pr-3">{t("admin.adaptive.p9_col_weights")}</th>
                    <th className="py-2 pr-3">{t("admin.adaptive.p9_col_samples")}</th>
                    <th className="py-2 pr-3">{t("admin.adaptive.p9_col_metrics")}</th>
                    <th className="py-2 text-right">{t("admin.adaptive.p9_select_proposal")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.proposals.map((p: AdaptiveProposalSummary) => {
                    const isSelected = selectedProposalId === p.proposalId;
                    return (
                      <tr
                        key={p.proposalId}
                        data-testid={`proposal-row-${p.proposalId}`}
                        className={`border-b last:border-b-0 ${
                          isSelected ? "bg-muted/60" : ""
                        }`}
                      >
                        <td className="py-2 pr-3 font-mono">
                          <div className="font-semibold text-[11px]">{p.weightVersion}</div>
                          <div className="text-[10px] text-muted-foreground">
                            P{p.projectId} · M{p.managerId} · v{p.version}
                          </div>
                        </td>
                        <td className="py-2 pr-3">
                          <Badge
                            data-testid={`proposal-status-${p.proposalId}`}
                            variant={proposalStatusVariant(p.status)}
                          >
                            {t(`admin.adaptive.p9_status.${p.status}`)}
                          </Badge>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px]">
                          {formatWeightTriplet(p.baselineWeights)} → {formatWeightTriplet(p.candidateWeights)}
                        </td>
                        <td className="py-2 pr-3 font-mono">
                          {p.trainSampleCount} / {p.validationSampleCount}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px]">
                          {p.validationMetrics ? (
                            <span>
                              {p.validationMetrics.baselineTop1Count}/{p.validationMetrics.sampleCount} →{" "}
                              {p.validationMetrics.candidateTop1Count}/{p.validationMetrics.sampleCount} (
                              {p.validationMetrics.top1DeltaCount >= 0 ? "+" : ""}
                              {p.validationMetrics.top1DeltaCount}) · MRR{" "}
                              {p.validationMetrics.baselineMrr.toFixed(3)} →{" "}
                              {p.validationMetrics.candidateMrr.toFixed(3)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant={isSelected ? "default" : "outline"}
                            onClick={() => onSelectProposal(p.proposalId)}
                            data-testid={`select-proposal-btn-${p.proposalId}`}
                          >
                            {t("admin.adaptive.p9_select_proposal")}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
