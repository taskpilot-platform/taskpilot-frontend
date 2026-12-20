import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { AdaptivePartitionMetrics, AdaptiveProposalDetail } from "@/types/admin";
import { proposalStatusVariant } from "./adaptiveProposalFormat";

interface AdaptiveProposalDetailProps {
  detail: AdaptiveProposalDetail | null;
  loading: boolean;
}

export function AdaptiveProposalDetail({ detail, loading }: AdaptiveProposalDetailProps) {
  const { t } = useTranslation();

  if (loading) {
    return (
      <Card>
        <CardContent className="pt-6 text-xs text-muted-foreground">Loading proposal detail...</CardContent>
      </Card>
    );
  }

  if (!detail) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t("admin.adaptive.p9_detail_title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p data-testid="adaptive-detail-empty" className="text-xs text-muted-foreground">
            {t("admin.adaptive.p9_detail_empty")}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="adaptive-proposal-detail">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">{t("admin.adaptive.p9_detail_title")}</CardTitle>
            <CardDescription className="font-mono text-xs mt-0.5">
              {detail.weightVersion} · v{detail.version} · rev {detail.scopeRevision}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge data-testid="detail-status-badge" variant={proposalStatusVariant(detail.status)}>
              {t(`admin.adaptive.p9_status.${detail.status}`)}
            </Badge>
            {detail.activeInScope && (
              <Badge variant="default" data-testid="detail-active-badge">
                ACTIVE IN SCOPE
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        {detail.holdoutReused && (
          <div
            data-testid="detail-holdout-reused-warning"
            className="rounded-md border border-amber-300 bg-amber-50/70 px-3 py-2 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
          >
            {t("admin.adaptive.p9_holdout_reused_warning")}
          </div>
        )}

        {detail.invalidationReason && (
          <div
            data-testid="detail-invalidation-banner"
            className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-destructive font-mono"
          >
            INVALIDATED: {detail.invalidationReason}
          </div>
        )}

        {/* Baseline vs Candidate Weights Table */}
        <div>
          <h4 className="font-semibold mb-2">{t("admin.adaptive.p9_weights_compare")}</h4>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-xs border-collapse" data-testid="detail-weights-table">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-muted-foreground">
                  <th className="py-2 px-3">Criterion</th>
                  <th className="py-2 px-3">{t("admin.adaptive.p9_baseline_weights")}</th>
                  <th className="py-2 px-3">{t("admin.adaptive.p9_candidate_weights")}</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                <tr className="border-b">
                  <td className="py-2 px-3 font-sans">{t("admin.adaptive.p9_fit_weight")}</td>
                  <td className="py-2 px-3">{(detail.baselineWeights.fitWeight * 100).toFixed(2)}%</td>
                  <td className="py-2 px-3 font-semibold" data-testid="detail-candidate-fit">
                    {(detail.candidateWeights.fitWeight * 100).toFixed(2)}%
                  </td>
                </tr>
                <tr className="border-b">
                  <td className="py-2 px-3 font-sans">{t("admin.adaptive.p9_load_weight")}</td>
                  <td className="py-2 px-3">{(detail.baselineWeights.loadWeight * 100).toFixed(2)}%</td>
                  <td className="py-2 px-3 font-semibold" data-testid="detail-candidate-load">
                    {(detail.candidateWeights.loadWeight * 100).toFixed(2)}%
                  </td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans">{t("admin.adaptive.p9_perf_weight")}</td>
                  <td className="py-2 px-3">{(detail.baselineWeights.performanceWeight * 100).toFixed(2)}%</td>
                  <td className="py-2 px-3">{(detail.candidateWeights.performanceWeight * 100).toFixed(2)}%</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-1.5 text-[11px] text-muted-foreground font-mono">
            alpha: {detail.baselineAlpha.toFixed(3)} → {detail.selectedAlpha.toFixed(3)} · L1={detail.l1Distance.toFixed(4)}
          </div>
        </div>

        {/* Train & Validation Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <MetricsPanel
            title={`${t("admin.adaptive.p9_train_metrics")} (N=${detail.trainSampleCount})`}
            metrics={detail.trainMetrics}
            testId="detail-train-metrics"
          />
          <MetricsPanel
            title={`${t("admin.adaptive.p9_val_metrics")} (N=${detail.validationSampleCount})`}
            metrics={detail.validationMetrics}
            testId="detail-val-metrics"
          />
        </div>

        {/* Limitations & Provenance */}
        <div className="space-y-2 rounded-md border p-3 bg-muted/20">
          <div className="font-semibold">{t("admin.adaptive.p9_provenance_title")}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[11px] text-muted-foreground">
            <div>manifest: {detail.manifestVersion}</div>
            <div>scorer: {detail.scorerVersion}</div>
            <div>normalization: {detail.normalizationVersion}</div>
            <div>algorithm: {detail.algorithmVersion}</div>
            <div>policy: {detail.evaluationPolicyVersion}</div>
            <div>cutoffAt: {detail.cutoffAt}</div>
          </div>
          <div className="font-mono text-[10px] break-all text-muted-foreground space-y-0.5">
            <div>baselineFp: {detail.baselineFingerprint}</div>
            <div>trainSha256: {detail.trainManifestSha256}</div>
            {detail.validationManifestSha256 && <div>valSha256: {detail.validationManifestSha256}</div>}
          </div>
          {detail.limitations.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1" data-testid="detail-limitations">
              {detail.limitations.map((lim) => (
                <Badge key={lim} variant="outline" className="font-mono text-[10px]">
                  {lim}
                </Badge>
              ))}
            </div>
          )}
        </div>

        {/* Audit Events */}
        {detail.auditEvents && detail.auditEvents.length > 0 && (
          <div>
            <h4 className="font-semibold mb-1.5">{t("admin.adaptive.p9_audit_title")}</h4>
            <div className="space-y-1 max-h-40 overflow-y-auto rounded-md border p-2 font-mono text-[11px]">
              {detail.auditEvents.map((ev) => (
                <div key={ev.eventId} className="flex flex-wrap justify-between gap-2 border-b last:border-b-0 py-1">
                  <span>
                    <strong>{ev.eventType}</strong>
                    {ev.reason ? ` — ${ev.reason}` : ""}
                  </span>
                  <span className="text-muted-foreground">
                    {ev.occurredAt} (rev {ev.oldScopeRevision ?? "—"}→{ev.newScopeRevision ?? "—"})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function MetricsPanel({
  title,
  metrics,
  testId,
}: {
  title: string;
  metrics: AdaptivePartitionMetrics | null;
  testId: string;
}) {
  const { t } = useTranslation();
  return (
    <div data-testid={testId} className="rounded-md border p-3 space-y-1.5">
      <div className="font-semibold">{title}</div>
      {!metrics ? (
        <div className="text-muted-foreground">—</div>
      ) : (
        <div className="space-y-1 font-mono text-[11px]">
          <div>
            {t("admin.adaptive.p9_top1_label")}:{" "}
            <strong>
              {metrics.baselineTop1Count}/{metrics.sampleCount} ({(metrics.baselineTop1Accuracy * 100).toFixed(1)}%)
            </strong>{" "}
            →{" "}
            <strong>
              {metrics.candidateTop1Count}/{metrics.sampleCount} ({(metrics.candidateTop1Accuracy * 100).toFixed(1)}%)
            </strong>{" "}
            ({metrics.top1DeltaCount >= 0 ? "+" : ""}
            {metrics.top1DeltaCount})
          </div>
          <div>
            {t("admin.adaptive.p9_mrr_label")}: {metrics.baselineMrr.toFixed(4)} → {metrics.candidateMrr.toFixed(4)} (
            {metrics.mrrDelta >= 0 ? "+" : ""}
            {metrics.mrrDelta.toFixed(4)})
          </div>
          <div className="text-muted-foreground">
            {t("admin.adaptive.p9_rank_changed")}: {metrics.rankingChangedCount} ·{" "}
            {t("admin.adaptive.p9_default_perf_count")}: {metrics.defaultPerformanceSampleCount}
          </div>
        </div>
      )}
    </div>
  );
}
