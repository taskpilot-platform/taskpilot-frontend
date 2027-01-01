import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-context";
import { Input } from "@/components/ui/input";
import { LearningSteps } from "@/components/admin/adaptive/LearningSteps";
import { RankingPreview } from "@/components/admin/adaptive/RankingPreview";
import { ScopeExtras } from "@/components/admin/adaptive/ScopeExtras";
import { SampleMeter } from "@/components/admin/adaptive/ScopeTable";
import { UndoDialog } from "@/components/admin/adaptive/UndoDialog";
import { WeightComparison } from "@/components/admin/adaptive/WeightComparison";
import { createRequestId } from "@/lib/http";
import { adminAdaptiveService, extractAdaptiveApiError } from "@/services/admin.service";
import type {
  AdaptiveBatchProposalStatus,
  AdaptiveProposalDetail,
  AdaptiveProposalListResponse,
  AdaptiveScopeDetail,
} from "@/types/admin";

const MODE = "BALANCED";
/** The server's view moved on under this page, so the page has to show the new one before anybody retries. */
const OUTDATED = ["STALE_PROPOSAL_VERSION", "STALE_SCOPE_REVISION", "BASELINE_DRIFT", "EVIDENCE_INVALIDATED", "INVALID_STATE_TRANSITION"];
const STEP_OF: Partial<Record<AdaptiveBatchProposalStatus, number>> = { WAITING_VALIDATION: 2, REVIEWABLE: 3, APPROVED: 4, ACTIVE: 5 };

interface Loaded {
  detail: AdaptiveScopeDetail;
  list: AdaptiveProposalListResponse;
  proposal: AdaptiveProposalDetail | null;
}

export default function AdminAdaptiveScopePage() {
  const params = useParams();
  const projectId = Number(params.projectId);
  const managerId = Number(params.managerId);
  if (!(Number.isInteger(projectId) && projectId > 0 && Number.isInteger(managerId) && managerId > 0)) {
    return <Navigate to="/admin/adaptive" replace />;
  }
  // A new key starts a fresh page, so an answer for one manager can never land on another.
  return <ScopeWorkspace key={`${projectId}-${managerId}`} projectId={projectId} managerId={managerId} />;
}

function ScopeWorkspace({ projectId, managerId }: { projectId: number; managerId: number }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const location = useLocation();
  const listSearch = (location.state as { listSearch?: string } | null)?.listSearch ?? "";
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [relearn, setRelearn] = useState(false);
  const [undoOpen, setUndoOpen] = useState(false);
  const busyRef = useRef(false);
  const aliveRef = useRef(true);

  const describe = useCallback(
    (err: unknown) => {
      const { errorCode, params, fallbackMessage } = extractAdaptiveApiError(err);
      const key = `admin.adaptive.p9_errors.${errorCode}`;
      const text = errorCode ? t(key, params) : key;
      return {
        message: text !== key ? text : fallbackMessage || t("admin.adaptive.load_error"),
        outdated: errorCode != null && OUTDATED.includes(errorCode),
      };
    },
    [t],
  );

  const refresh = useCallback(async () => {
    try {
      const [detail, list] = await Promise.all([
        adminAdaptiveService.getScope(projectId, managerId),
        adminAdaptiveService.listProposals({ projectId, managerId, mode: MODE, page: 0, size: 20 }),
      ]);
      const proposalId = detail.data.scope.proposalId;
      const proposal = proposalId ? (await adminAdaptiveService.getProposalDetail(proposalId)).data : null;
      if (!aliveRef.current) return;
      setData({ detail: detail.data, list: list.data, proposal });
      setLoadError(null);
    } catch (err) {
      if (aliveRef.current) setLoadError(describe(err).message);
    }
  }, [projectId, managerId, describe]);

  useEffect(() => {
    aliveRef.current = true;
    void refresh();
    return () => {
      aliveRef.current = false;
    };
  }, [refresh]);

  /** One write at a time. The page always shows what the server says afterwards, never its own guess. */
  const run = async (action: () => Promise<unknown>, message: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setActionError(null);
    setDone("");
    try {
      await action();
      if (!aliveRef.current) return;
      setDone(message);
      setRelearn(false);
      setUndoOpen(false);
      await refresh();
    } catch (err) {
      if (!aliveRef.current) return;
      const { message: problem, outdated } = describe(err);
      setActionError(problem);
      if (outdated) {
        setUndoOpen(false);
        await refresh();
      }
    } finally {
      busyRef.current = false;
      if (aliveRef.current) setBusy(false);
    }
  };

  const back = (
    <Button asChild variant="ghost" size="sm" className="-ml-2 gap-1.5">
      <Link to={{ pathname: "/admin/adaptive", search: listSearch }}>
        <ArrowLeft className="h-4 w-4" />
        {t("admin.adaptive.back")}
      </Link>
    </Button>
  );

  if (!data) {
    return (
      <div className="mx-auto min-h-screen w-full max-w-5xl space-y-6 p-4 sm:p-6 md:p-8">
        {back}
        {loadError ? (
          <p role="alert" className="text-destructive">
            {loadError}
          </p>
        ) : (
          <div className="space-y-4" aria-hidden>
            <div className="h-9 w-64 animate-pulse rounded bg-muted" />
            <div className="h-48 animate-pulse rounded-lg bg-muted" />
          </div>
        )}
      </div>
    );
  }

  const { detail, list, proposal } = data;
  const { scope, split, minimumSamples, minimumHoldout } = detail;
  const enabled = detail.learningEnabled;
  const active = list.scope?.activeProposalId != null;
  const unchanged = proposal?.status === "NO_IMPROVEMENT" && !relearn;
  const short = !proposal && split.trainCount < minimumSamples;
  const step = relearn || !proposal ? 1 : (STEP_OF[proposal.status] ?? 1);
  const shown = relearn ? null : proposal;
  const check = shown?.validationMetrics;

  const learn = (cutoffAt: string) =>
    run(
      () =>
        adminAdaptiveService.generateProposal({
          projectId,
          managerId,
          mode: MODE,
          cutoffAt,
          idempotencyKey: createRequestId(),
          expectedBaselineFingerprint: list.currentBaselineFingerprint ?? undefined,
        }),
      t("admin.adaptive.learn_done"),
    );
  const evaluate = (p: AdaptiveProposalDetail) =>
    run(
      () =>
        adminAdaptiveService.evaluateProposal(p.proposalId, {
          evaluationAsOf: new Date().toISOString(),
          expectedVersion: p.version,
          idempotencyKey: createRequestId(),
        }),
      t("admin.adaptive.check_done"),
    );
  const approve = (p: AdaptiveProposalDetail, reason: string) =>
    run(
      () =>
        adminAdaptiveService.approveProposal(p.proposalId, {
          expectedVersion: p.version,
          reason,
          idempotencyKey: createRequestId(),
        }),
      t("admin.adaptive.approve_done"),
    );
  const activate = async (p: AdaptiveProposalDetail) => {
    const sure = await confirm({
      title: t("admin.adaptive.activate_named", { manager: scope.managerName }),
      message: t("admin.adaptive.activate_desc", { manager: scope.managerName }),
      confirmText: t("admin.adaptive.activate"),
      cancelText: t("admin.adaptive.cancel"),
    });
    if (!sure) return;
    await run(
      () =>
        adminAdaptiveService.activateProposal(p.proposalId, {
          expectedVersion: p.version,
          expectedScopeRevision: list.scope?.scopeRevision ?? p.scopeRevision,
          idempotencyKey: createRequestId(),
        }),
      t("admin.adaptive.activate_done"),
    );
  };
  const undo = (targetProposalId: string | null, reason: string) =>
    run(
      () =>
        adminAdaptiveService.rollbackScope({
          projectId,
          managerId,
          mode: MODE,
          targetProposalId,
          expectedScopeRevision: list.scope?.scopeRevision ?? 0,
          reason,
          idempotencyKey: createRequestId(),
        }),
      t("admin.adaptive.undo_done"),
    );

  const undoButton = active && (
    <Button type="button" variant="outline" disabled={!enabled || busy} onClick={() => setUndoOpen(true)} data-testid="undo">
      {t("admin.adaptive.undo")}
    </Button>
  );
  const relearnButton = (
    <Button type="button" variant="ghost" disabled={!enabled || busy} onClick={() => setRelearn(true)}>
      {t("admin.adaptive.relearn")}
    </Button>
  );

  return (
    <div className="mx-auto min-h-screen w-full max-w-5xl space-y-6 p-4 sm:p-6 md:p-8">
      {back}
      {/* The page itself shows the new step; this tells people who cannot see it. */}
      <p role="status" className="sr-only">
        {done}
      </p>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{scope.managerName}</h1>
          <p className="text-muted-foreground">{t("admin.adaptive.scope_of", { project: scope.projectName })}</p>
        </div>
        <span
          data-testid="weights-in-use"
          className={`rounded-full px-3 py-1 text-sm font-semibold ${
            active
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
              : "bg-muted text-foreground"
          }`}
        >
          {active ? t("admin.adaptive.using_learned") : t("admin.adaptive.using_baseline")}
        </span>
      </div>

      {!enabled && (
        <p
          data-testid="adaptive-flag-off"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <span className="font-semibold">{t("admin.adaptive.flag_off_title")}</span> {t("admin.adaptive.flag_off_desc")}
        </p>
      )}
      {(actionError || loadError) && (
        <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {actionError ?? loadError}
        </p>
      )}

      {short ? (
        <StepCard
          testId="not-enough"
          title={t("admin.adaptive.short_title", { count: minimumSamples - split.trainCount })}
          text={t("admin.adaptive.short_desc", { manager: scope.managerName })}
        >
          <SampleMeter count={split.trainCount} minimum={minimumSamples} />
        </StepCard>
      ) : unchanged && proposal ? (
        <StepCard
          testId="no-change"
          title={t("admin.adaptive.same_title")}
          text={t("admin.adaptive.same_desc", {
            manager: scope.managerName,
            before: proposal.validationMetrics?.baselineTop1Count ?? 0,
            total: proposal.validationMetrics?.sampleCount ?? 0,
          })}
        >
          <div className="flex flex-wrap gap-2">
            {undoButton}
            {relearnButton}
          </div>
        </StepCard>
      ) : (
        <>
          <LearningSteps
            current={step}
            trainCount={shown?.trainSampleCount ?? split.trainCount}
            holdoutCount={shown?.validationSampleCount || split.holdoutCount}
          />
          {step === 1 && (
            <LearnCard
              split={split}
              minimumHoldout={minimumHoldout}
              invalidated={!proposal && list.proposals[0]?.status === "INVALIDATED"}
              disabled={!enabled || busy}
              onLearn={learn}
              onCancel={relearn ? () => setRelearn(false) : undefined}
            />
          )}
          {step === 2 && shown && (
            <StepCard
              title={t("admin.adaptive.check_title")}
              text={
                shown.evaluatedAt && shown.validationSampleCount < minimumHoldout
                  ? t("admin.adaptive.check_waiting", { count: shown.validationSampleCount, minimum: minimumHoldout })
                  : t("admin.adaptive.check_desc", { manager: scope.managerName })
              }
            >
              <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={!enabled || busy} onClick={() => void evaluate(shown)} data-testid="check">
                  {t("admin.adaptive.check")}
                </Button>
                {relearnButton}
              </div>
            </StepCard>
          )}
          {step === 3 && shown && check && (
            <ApproveCard
              key={shown.proposalId}
              manager={scope.managerName}
              before={check.baselineTop1Count}
              after={check.candidateTop1Count}
              total={check.sampleCount}
              holdoutReused={shown.holdoutReused}
              disabled={!enabled || busy}
              onApprove={(reason) => void approve(shown, reason)}
              relearnButton={relearnButton}
            />
          )}
          {step === 4 && shown && (
            <StepCard
              title={t("admin.adaptive.activate_title")}
              text={t("admin.adaptive.activate_desc", { manager: scope.managerName })}
            >
              <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={!enabled || busy} onClick={() => void activate(shown)} data-testid="activate">
                  {t("admin.adaptive.activate_named", { manager: scope.managerName })}
                </Button>
                {relearnButton}
              </div>
            </StepCard>
          )}
          {step === 5 && (
            <StepCard
              testId="in-use"
              title={t("admin.adaptive.active_title", { manager: scope.managerName })}
              text={t("admin.adaptive.active_desc")}
            >
              <div className="flex flex-wrap gap-2">
                {undoButton}
                {relearnButton}
              </div>
            </StepCard>
          )}
        </>
      )}

      {shown && shown.status !== "NO_IMPROVEMENT" && (
        <div className="grid gap-8 lg:grid-cols-2">
          <WeightComparison baseline={shown.baselineWeights} learned={shown.candidateWeights} />
          <RankingPreview key={shown.proposalId} proposalId={shown.proposalId} />
        </div>
      )}

      <ScopeExtras projectId={projectId} managerId={managerId} proposal={proposal} proposals={list.proposals} />

      {undoOpen && (
        <UndoDialog
          manager={scope.managerName}
          targets={list.scope?.rollbackTargets ?? []}
          busy={busy}
          onCancel={() => setUndoOpen(false)}
          onConfirm={(target, reason) => void undo(target, reason)}
        />
      )}
    </div>
  );
}

function StepCard({ title, text, testId, children }: { title: string; text: string; testId?: string; children?: ReactNode }) {
  return (
    <section data-testid={testId ?? "step-card"} className="space-y-4 rounded-xl border p-5 sm:p-6">
      <div className="space-y-1.5">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">{text}</p>
      </div>
      {children}
    </section>
  );
}

interface LearnCardProps {
  split: AdaptiveScopeDetail["split"];
  minimumHoldout: number;
  invalidated: boolean;
  disabled: boolean;
  onLearn: (cutoffAt: string) => void;
  onCancel?: () => void;
}

function LearnCard({ split, minimumHoldout, invalidated, disabled, onLearn, onCancel }: LearnCardProps) {
  const { t } = useTranslation();
  const [custom, setCustom] = useState("");
  const text =
    split.holdoutCount > 0
      ? t("admin.adaptive.learn_desc", { holdout: split.holdoutCount })
      : t("admin.adaptive.learn_desc_wait", { minimum: minimumHoldout });
  return (
    <StepCard
      title={t("admin.adaptive.learn_title", { count: split.trainCount })}
      text={invalidated ? `${t("admin.adaptive.learn_invalidated")} ${text}` : text}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={disabled}
          onClick={() => onLearn(custom ? new Date(custom).toISOString() : split.cutoffAt)}
          data-testid="learn"
        >
          {t("admin.adaptive.learn")}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={disabled}>
            {t("admin.adaptive.cancel")}
          </Button>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">{t("admin.adaptive.cutoff_custom")}</summary>
        <label className="mt-2 block max-w-xs space-y-1.5">
          <span>{t("admin.adaptive.cutoff_label")}</span>
          <Input type="datetime-local" step={1} value={custom} onChange={(e) => setCustom(e.target.value)} />
        </label>
      </details>
    </StepCard>
  );
}

interface ApproveCardProps {
  manager: string;
  before: number;
  after: number;
  total: number;
  holdoutReused: boolean;
  disabled: boolean;
  onApprove: (reason: string) => void;
  relearnButton: ReactNode;
}

function ApproveCard({ manager, before, after, total, holdoutReused, disabled, onApprove, relearnButton }: ApproveCardProps) {
  const { t } = useTranslation();
  const [reason, setReason] = useState(t("admin.adaptive.approve_reason_default", { before, after, total }));
  return (
    <section data-testid="step-card" className="space-y-4 rounded-xl border p-5 sm:p-6">
      <div className="space-y-1.5">
        <h2 className="text-lg font-semibold">{t("admin.adaptive.approve_title")}</h2>
        <p className="text-sm">
          {t("admin.adaptive.approve_result", { manager })}{" "}
          <span className="font-semibold tabular-nums" data-testid="check-result">
            {t("admin.adaptive.matches", { before, after, total })}
          </span>
        </p>
        <p className="text-sm text-muted-foreground">{t("admin.adaptive.approve_caveat")}</p>
        {holdoutReused && (
          <p className="text-sm text-amber-800 dark:text-amber-300">{t("admin.adaptive.p9_holdout_reused_warning")}</p>
        )}
      </div>
      <label className="block max-w-2xl space-y-1.5 text-sm font-medium">
        {t("admin.adaptive.approve_reason")}
        <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className="font-normal" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={disabled || !reason.trim()} onClick={() => onApprove(reason.trim())} data-testid="approve">
          {t("admin.adaptive.approve")}
        </Button>
        {relearnButton}
      </div>
    </section>
  );
}
