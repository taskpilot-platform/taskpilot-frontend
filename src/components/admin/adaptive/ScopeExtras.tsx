import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getApiErrorMessage } from "@/lib/http";
import { adminAdaptiveService } from "@/services/admin.service";
import type { AdaptiveDatasetQualityReport, AdaptiveProposalDetail, AdaptiveProposalSummary } from "@/types/admin";
import { formatDateTime, formatShare } from "./adaptiveFormat";

interface ScopeExtrasProps {
  projectId: number;
  managerId: number;
  proposal: AdaptiveProposalDetail | null;
  proposals: AdaptiveProposalSummary[];
}

/** Everything an admin needs only now and then, closed until asked for. */
export function ScopeExtras({ projectId, managerId, proposal, proposals }: ScopeExtrasProps) {
  const { t } = useTranslation();
  return (
    <div className="divide-y border-y">
      <Section title={t("admin.adaptive.history_title")} testId="history">
        <History proposal={proposal} proposals={proposals} />
      </Section>
      <Section title={t("admin.adaptive.data_title")} testId="learning-data">
        <LearningData projectId={projectId} managerId={managerId} />
      </Section>
      {proposal && (
        <Section title={t("admin.adaptive.technical_title")} testId="technical">
          <Technical proposal={proposal} />
        </Section>
      )}
    </div>
  );
}

/** Mounts its content on first open, so closed sections cost no request. */
function Section({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  return (
    <details className="group" data-testid={testId} onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 py-3 text-sm font-semibold">
        <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-90" />
        {title}
      </summary>
      <div className="pb-5 pl-6 text-sm">{opened && children}</div>
    </details>
  );
}

function History({ proposal, proposals }: Pick<ScopeExtrasProps, "proposal" | "proposals">) {
  const { t, i18n } = useTranslation();
  if (proposals.length === 0) return <p className="text-muted-foreground">{t("admin.adaptive.history_empty")}</p>;
  return (
    <div className="space-y-5">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="py-2 pr-4 font-medium">{t("admin.adaptive.history_when")}</th>
              <th className="py-2 pr-4 font-medium">{t("admin.adaptive.col_status")}</th>
              <th className="py-2 pr-4 font-medium">{t("admin.adaptive.history_weights")}</th>
              <th className="py-2 font-medium">{t("admin.adaptive.history_result")}</th>
            </tr>
          </thead>
          <tbody>
            {proposals.map((p) => (
              <tr key={p.proposalId} className="border-b last:border-b-0">
                <td className="whitespace-nowrap py-2 pr-4">{formatDateTime(p.createdAt, i18n.language)}</td>
                <td className="py-2 pr-4">{t(`admin.adaptive.p9_status.${p.status}`)}</td>
                <td className="whitespace-nowrap py-2 pr-4 tabular-nums">
                  {[p.candidateWeights.fitWeight, p.candidateWeights.loadWeight, p.candidateWeights.performanceWeight]
                    .map((w) => formatShare(w, i18n.language))
                    .join(" / ")}
                </td>
                <td className="whitespace-nowrap py-2 tabular-nums">
                  {p.validationMetrics && p.validationMetrics.sampleCount > 0
                    ? t("admin.adaptive.matches", {
                        before: p.validationMetrics.baselineTop1Count,
                        after: p.validationMetrics.candidateTop1Count,
                        total: p.validationMetrics.sampleCount,
                      })
                    : t("admin.adaptive.history_no_result")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {proposal && proposal.auditEvents.length > 0 && (
        <ul className="space-y-1.5" data-testid="audit">
          {proposal.auditEvents.map((event) => (
            <li key={event.eventId}>
              <span className="tabular-nums text-muted-foreground">{formatDateTime(event.occurredAt, i18n.language)}</span>{" "}
              {t(`admin.adaptive.audit.${event.eventType}`)}
              {event.reason && ["APPROVE", "ROLLBACK", "INVALIDATE"].includes(event.eventType) ? `: ${event.reason}` : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const KNOWN_REASONS = [
  "MANUAL_ASSIGNMENT_NO_DECISION",
  "NO_COMPARABLE_CHOICE",
  "SYNTHETIC_EXCLUDED",
  "SELF_ATTESTED_SEPARATED",
  "REOPENED_TASK_EXCLUDED",
  "LEGACY_OUTCOME_V1",
];

function LearningData({ projectId, managerId }: { projectId: number; managerId: number }) {
  const { t } = useTranslation();
  const [report, setReport] = useState<AdaptiveDatasetQualityReport | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let current = true;
    adminAdaptiveService
      .getDatasetReport({ projectId, managerId, mode: "BALANCED", page: 0, limit: 1 })
      .then((res) => current && setReport(res.data))
      .catch((err) => current && setMessage(getApiErrorMessage(err)));
    return () => {
      current = false;
    };
  }, [projectId, managerId, reloads]);

  const replay = async () => {
    setBusy(true);
    try {
      const res = await adminAdaptiveService.replayDueJournalEntries(50);
      toast.success(
        t("admin.adaptive.replay_done", {
          replayed: res.data.replayedCount,
          pending: res.data.pendingCount,
          failed: res.data.failedCount,
        }),
      );
      setReloads((n) => n + 1);
    } catch (err) {
      setMessage(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (message) return <p className="text-destructive">{message}</p>;
  if (!report) return <div className="h-16 animate-pulse rounded bg-muted" aria-hidden />;

  const reasons = Object.entries(report.exclusionBreakdown ?? {}).filter(([, count]) => count > 0);
  const waiting = report.pendingJournalCount + report.failedJournalCount;
  return (
    <div className="space-y-3">
      <p>{t("admin.adaptive.data_usable", { count: report.eligibleSamplesCount })}</p>
      {reasons.length > 0 && (
        <>
          <p>{t("admin.adaptive.data_excluded")}</p>
          <ul className="list-disc space-y-1 pl-5">
            {reasons.map(([reason, count]) => (
              <li key={reason}>
                {KNOWN_REASONS.includes(reason)
                  ? t(`admin.adaptive.exclusion.${reason}`)
                  : t("admin.adaptive.exclusion.OTHER", { code: reason })}
                : <span className="tabular-nums">{count}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {waiting > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <span>
            {t("admin.adaptive.journal_waiting", { pending: report.pendingJournalCount, failed: report.failedJournalCount })}
          </span>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void replay()}>
            {t("admin.adaptive.replay_journal")}
          </Button>
        </div>
      )}
    </div>
  );
}

function Technical({ proposal }: { proposal: AdaptiveProposalDetail }) {
  const { t, i18n } = useTranslation();
  const check = proposal.validationMetrics;
  const facts: [string, string | null][] = [
    ["Alpha", `${proposal.baselineAlpha.toFixed(3)} → ${proposal.selectedAlpha.toFixed(3)}`],
    ["MRR", check ? `${check.baselineMrr.toFixed(4)} → ${check.candidateMrr.toFixed(4)}` : null],
    ["L1", proposal.l1Distance.toFixed(4)],
    [t("admin.adaptive.technical_cutoff"), formatDateTime(proposal.cutoffAt, i18n.language)],
    [t("admin.adaptive.technical_algorithm"), `${proposal.algorithmVersion}, ${proposal.evaluationPolicyVersion}`],
    [t("admin.adaptive.technical_version"), proposal.weightVersion],
    ["SHA-256 TRAIN", proposal.trainManifestSha256],
    ["SHA-256 VALIDATION", proposal.validationManifestSha256],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-[11rem_minmax(0,1fr)]">
      {facts
        .filter((fact): fact is [string, string] => fact[1] != null)
        .map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-all font-mono text-xs leading-5">{value}</dd>
          </div>
        ))}
    </dl>
  );
}
