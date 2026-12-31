import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { toast } from "react-toastify";
import i18n from "@/lib/i18n";
import enLocale from "@/locales/en.json";
import viLocale from "@/locales/vi.json";
import AdminAdaptiveReportPage from "@/pages/AdminAdaptiveReportPage";
import { RecommendationCard } from "@/components/ai/RecommendationCard";
import { formatFriendlyToolPayload } from "@/components/ai/aiChatHelpers";
import type { RecommendationView } from "@/components/ai/aiChatTypes";
import { adminAdaptiveService, extractAdaptiveApiError } from "@/services/admin.service";
import type {
  AdaptiveDatasetQualityReport,
  AdaptiveProposalDetail,
  AdaptiveProposalListResponse,
} from "@/types/admin";

function mockReport(): AdaptiveDatasetQualityReport {
  return {
    datasetVersion: "dataset-v2",
    scope: { projectId: 12, managerId: 3, heuristicMode: "BALANCED", page: 0, limit: 50 },
    totalOutcomesEvaluated: 26,
    eligibleSamplesCount: 26,
    excludedSamplesCount: 0,
    manualEvidenceCount: 0,
    selfAttestedEvidenceCount: 0,
    rejectedFeedbackCount: 0,
    invalidatedOutcomesCount: 0,
    legacyOutcomeCount: 0,
    syntheticRowsCount: 0,
    pendingJournalCount: 0,
    failedJournalCount: 0,
    exclusionBreakdown: {},
    canonicalDatasetSha256: "a".repeat(64),
    sufficientEvidenceForProposal: true,
    minimumRequiredSamples: 20,
    readinessStatus: "READY_FOR_PROPOSAL",
    readinessMessage: "Sufficient samples (26/20).",
    generatedAt: "2026-12-15T12:00:00Z",
    sampleRows: [],
  };
}

function mockDetail(overrides: Partial<AdaptiveProposalDetail> = {}): AdaptiveProposalDetail {
  return {
    proposalId: "11111111-1111-1111-1111-111111111111",
    scopeId: "ab-scope-1",
    projectId: 12,
    managerId: 3,
    heuristicMode: "BALANCED",
    status: "REVIEWABLE",
    weightVersion: "adaptive:11111111-1111-1111-1111-111111111111",
    baselineFingerprint: "b".repeat(64),
    manifestVersion: "adaptive-training-v1",
    scorerVersion: "project-candidate-scorer-v1",
    normalizationVersion: "normalize-v2",
    algorithmVersion: "grid-search-alpha21-v1",
    evaluationPolicyVersion: "temporal-holdout-20-5-v1",
    baselineWeights: { fitWeight: 0.3, loadWeight: 0.5, performanceWeight: 0.2 },
    candidateWeights: { fitWeight: 0.64, loadWeight: 0.16, performanceWeight: 0.2 },
    baselineAlpha: 0.375,
    selectedAlpha: 0.8,
    l1Distance: 0.68,
    candidateDiffersFromBaseline: true,
    cutoffAt: "2026-12-10T00:00:00Z",
    evaluationAsOf: "2026-12-14T00:00:00Z",
    trainSampleCount: 20,
    validationSampleCount: 6,
    trainManifestSha256: "c".repeat(64),
    validationManifestSha256: "d".repeat(64),
    manifestSha256: "e".repeat(64),
    trainMetrics: {
      sampleCount: 20,
      baselineTop1Count: 4,
      baselineTop1Accuracy: 0.2,
      baselineMrr: 0.6,
      candidateTop1Count: 19,
      candidateTop1Accuracy: 0.95,
      candidateMrr: 0.975,
      top1DeltaCount: 15,
      top1Delta: 0.75,
      mrrDelta: 0.375,
      rankingChangedCount: 16,
      defaultPerformanceSampleCount: 2,
    },
    validationMetrics: {
      sampleCount: 6,
      baselineTop1Count: 1,
      baselineTop1Accuracy: 1 / 6,
      baselineMrr: 0.5833,
      candidateTop1Count: 5,
      candidateTop1Accuracy: 5 / 6,
      candidateMrr: 0.9167,
      top1DeltaCount: 4,
      top1Delta: 4 / 6,
      mrrDelta: 0.3334,
      rankingChangedCount: 4,
      defaultPerformanceSampleCount: 1,
    },
    exclusions: {},
    limitations: ["EXPLORATORY_SMALL_SAMPLE"],
    gateReason: "HOLDOUT_PREFERENCE_IMPROVED",
    holdoutReused: false,
    everActivated: false,
    activeInScope: false,
    createdByUserId: 1,
    createdAt: "2026-12-15T10:00:00Z",
    evaluatedByUserId: 1,
    evaluatedAt: "2026-12-15T10:05:00Z",
    approvedByUserId: null,
    approvedAt: null,
    approvalReason: null,
    activatedByUserId: null,
    activatedAt: null,
    invalidatedAt: null,
    invalidationReason: null,
    version: 1,
    scopeRevision: 0,
    learningEnabled: true,
    auditEvents: [],
    ...overrides,
  };
}

function mockList(overrides: Partial<AdaptiveProposalListResponse> = {}): AdaptiveProposalListResponse {
  const d = mockDetail();
  return {
    learningEnabled: true,
    currentBaselineFingerprint: d.baselineFingerprint,
    scope: {
      scopeId: "ab-scope-1",
      projectId: 12,
      managerId: 3,
      heuristicMode: "BALANCED",
      activeProposalId: null,
      activeWeightVersion: "baseline-v1",
      scopeRevision: 0,
      updatedAt: "2026-12-15T10:00:00Z",
      rollbackTargets: [],
    },
    proposals: [
      {
        proposalId: d.proposalId,
        scopeId: d.scopeId,
        projectId: d.projectId,
        managerId: d.managerId,
        heuristicMode: d.heuristicMode,
        status: d.status,
        weightVersion: d.weightVersion,
        baselineFingerprint: d.baselineFingerprint,
        baselineWeights: d.baselineWeights,
        candidateWeights: d.candidateWeights,
        candidateDiffersFromBaseline: d.candidateDiffersFromBaseline,
        cutoffAt: d.cutoffAt,
        evaluationAsOf: d.evaluationAsOf,
        trainSampleCount: d.trainSampleCount,
        validationSampleCount: d.validationSampleCount,
        trainMetrics: d.trainMetrics,
        validationMetrics: d.validationMetrics,
        gateReason: d.gateReason,
        holdoutReused: d.holdoutReused,
        everActivated: d.everActivated,
        activeInScope: d.activeInScope,
        version: d.version,
        scopeRevision: d.scopeRevision,
        createdAt: d.createdAt,
        evaluatedAt: d.evaluatedAt,
        approvedAt: d.approvedAt,
        activatedAt: d.activatedAt,
        invalidatedAt: d.invalidatedAt,
        invalidationReason: d.invalidationReason,
      },
    ],
    page: 0,
    size: 20,
    totalElements: 1,
    totalPages: 1,
    ...overrides,
  };
}

describe("P9 Adaptive Batch Learning FE components and contracts", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    vi.restoreAllMocks();
  });

  it("maintains strict vi/en locale key parity for all admin.adaptive and copilot.recommendation keys", () => {
    const flattenKeys = (obj: Record<string, unknown>, prefix = ""): string[] =>
      Object.entries(obj).flatMap(([k, v]) => {
        const path = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === "object" && !Array.isArray(v)) {
          return flattenKeys(v as Record<string, unknown>, path);
        }
        return [path];
      });

    const enAdaptive = flattenKeys(enLocale.admin.adaptive as Record<string, unknown>).sort();
    const viAdaptive = flattenKeys(viLocale.admin.adaptive as Record<string, unknown>).sort();
    expect(viAdaptive).toEqual(enAdaptive);

    const enRec = flattenKeys(enLocale.copilot.recommendation as Record<string, unknown>).sort();
    const viRec = flattenKeys(viLocale.copilot.recommendation as Record<string, unknown>).sort();
    expect(viRec).toEqual(enRec);
  });

  it("extracts structured data.errorCode and data.params from P9 error responses with fallback for legacy errors", () => {
    const p9Err = {
      response: {
        status: 409,
        data: {
          status: 409,
          message: "Stale version",
          data: {
            errorCode: "STALE_PROPOSAL_VERSION",
            params: { expectedVersion: 1, actualVersion: 2 },
          },
        },
      },
    };
    const parsed = extractAdaptiveApiError(p9Err);
    expect(parsed.errorCode).toBe("STALE_PROPOSAL_VERSION");
    expect(parsed.params).toEqual({ expectedVersion: 1, actualVersion: 2 });

    const legacyErr = { response: { status: 400, data: { status: 400, message: "Legacy failure", data: null } } };
    const parsedLegacy = extractAdaptiveApiError(legacyErr);
    expect(parsedLegacy.errorCode).toBeNull();
    expect(parsedLegacy.fallbackMessage).toBe("Legacy failure");
  });

  it("renders feature-flag OFF banner clearly without generic 500 error", async () => {
    vi.spyOn(adminAdaptiveService, "getDatasetReport").mockResolvedValue({ data: mockReport() } as never);
    vi.spyOn(adminAdaptiveService, "listProposals").mockResolvedValue({
      data: mockList({ learningEnabled: false }),
    } as never);

    render(
      <I18nextProvider i18n={i18n}>
        <AdminAdaptiveReportPage />
      </I18nextProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("adaptive-flag-off-banner")).toBeInTheDocument();
      expect(screen.getByTestId("adaptive-generate-proposal-btn")).toBeDisabled();
    });
  });

  it("requires explicit confirmation for approve (never auto-activates), prevents double-submit, and refreshes on 409 stale version without success toast", async () => {
    vi.spyOn(adminAdaptiveService, "getDatasetReport").mockResolvedValue({ data: mockReport() } as never);
    const listSpy = vi
      .spyOn(adminAdaptiveService, "listProposals")
      .mockResolvedValue({ data: mockList() } as never);
    const detailSpy = vi
      .spyOn(adminAdaptiveService, "getProposalDetail")
      .mockResolvedValue({ data: mockDetail() } as never);

    let rejectApprove!: (reason: unknown) => void;
    const approveSpy = vi.spyOn(adminAdaptiveService, "approveProposal").mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectApprove = reject;
        }) as never,
    );
    const activateSpy = vi.spyOn(adminAdaptiveService, "activateProposal");
    const successToastSpy = vi.spyOn(toast, "success");
    const errorToastSpy = vi.spyOn(toast, "error");

    render(
      <I18nextProvider i18n={i18n}>
        <AdminAdaptiveReportPage />
      </I18nextProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("select-proposal-btn-11111111-1111-1111-1111-111111111111")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("select-proposal-btn-11111111-1111-1111-1111-111111111111"));
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-proposal-detail")).toBeInTheDocument();
      expect(screen.getByTestId("adaptive-evaluate-btn")).toBeEnabled();
    });

    fireEvent.change(screen.getByTestId("adaptive-approve-reason-input"), {
      target: { value: "Verified holdout improvement" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-approve-btn")).toBeEnabled();
    });
    fireEvent.click(screen.getByTestId("adaptive-approve-btn"));
    expect(approveSpy).not.toHaveBeenCalled();

    // Double-click confirm while request is in flight -> only 1 API call!
    const confirmBtn = await screen.findByTestId("adaptive-approve-confirm-btn");
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);
    expect(approveSpy).toHaveBeenCalledTimes(1);
    expect(activateSpy).not.toHaveBeenCalled();

    // Simulate 409 STALE_PROPOSAL_VERSION -> error banner + auto-refresh, ZERO success toast!
    rejectApprove({
      response: {
        status: 409,
        data: {
          status: 409,
          message: "Stale version",
          data: { errorCode: "STALE_PROPOSAL_VERSION", params: { expectedVersion: 1, actualVersion: 2 } },
        },
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId("adaptive-p9-error-banner")).toHaveTextContent(/v1.*v2/);
      expect(errorToastSpy).toHaveBeenCalled();
      expect(successToastSpy).not.toHaveBeenCalled();
      expect(detailSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(listSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it("drops selected proposal and ignores late detail responses when scope changes", async () => {
    vi.spyOn(adminAdaptiveService, "getDatasetReport").mockResolvedValue({ data: mockReport() } as never);
    vi.spyOn(adminAdaptiveService, "listProposals").mockResolvedValue({ data: mockList() } as never);

    let resolveLateDetail!: (value: unknown) => void;
    vi.spyOn(adminAdaptiveService, "getProposalDetail").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLateDetail = resolve;
        }) as never,
    );

    render(
      <I18nextProvider i18n={i18n}>
        <AdminAdaptiveReportPage />
      </I18nextProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("select-proposal-btn-11111111-1111-1111-1111-111111111111")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("select-proposal-btn-11111111-1111-1111-1111-111111111111"));

    // Change project filter while detail request is still in-flight
    fireEvent.change(screen.getByTestId("adaptive-project-filter"), { target: { value: "99" } });

    // Resolve stale detail response from old scope -> must NOT overwrite cleared detail!
    resolveLateDetail({ data: mockDetail() });

    await waitFor(() => {
      expect(screen.getByTestId("adaptive-detail-empty")).toBeInTheDocument();
      expect(screen.queryByTestId("adaptive-proposal-detail")).not.toBeInTheDocument();
    });
  });

  it("ignores stale approve response and stale 409 error refresh after switching scopes", async () => {
    vi.spyOn(adminAdaptiveService, "getDatasetReport").mockResolvedValue({ data: mockReport() } as never);
    const listSpy = vi
      .spyOn(adminAdaptiveService, "listProposals")
      .mockResolvedValue({ data: mockList() } as never);
    const detailSpy = vi
      .spyOn(adminAdaptiveService, "getProposalDetail")
      .mockResolvedValue({ data: mockDetail() } as never);

    let resolveApprove!: (value: unknown) => void;
    vi.spyOn(adminAdaptiveService, "approveProposal").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveApprove = resolve;
        }) as never,
    );

    render(
      <I18nextProvider i18n={i18n}>
        <AdminAdaptiveReportPage />
      </I18nextProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("select-proposal-btn-11111111-1111-1111-1111-111111111111")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("select-proposal-btn-11111111-1111-1111-1111-111111111111"));
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-proposal-detail")).toBeInTheDocument();
      expect(screen.getByTestId("adaptive-evaluate-btn")).toBeEnabled();
    });

    fireEvent.change(screen.getByTestId("adaptive-approve-reason-input"), {
      target: { value: "Approve scope A" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-approve-btn")).toBeEnabled();
    });
    fireEvent.click(screen.getByTestId("adaptive-approve-btn"));
    fireEvent.click(await screen.findByTestId("adaptive-approve-confirm-btn"));

    // Switch to scope B BEFORE approve response arrives
    fireEvent.change(screen.getByTestId("adaptive-project-filter"), { target: { value: "99" } });
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-detail-empty")).toBeInTheDocument();
    });

    const listCallsOnScopeB = listSpy.mock.calls.length;
    const detailCallsOnScopeB = detailSpy.mock.calls.length;

    // Late approve success from scope A resolves -> must NOT resurrect scope A detail or Activate button on scope B!
    resolveApprove({ data: mockDetail({ status: "APPROVED", version: 2 }) });

    await waitFor(() => {
      expect(screen.getByTestId("adaptive-detail-empty")).toBeInTheDocument();
      expect(screen.queryByTestId("adaptive-proposal-detail")).not.toBeInTheDocument();
      expect(screen.queryByTestId("adaptive-activate-btn")).not.toBeInTheDocument();
    });
    expect(listSpy.mock.calls.length).toBe(listCallsOnScopeB);
    expect(detailSpy.mock.calls.length).toBe(detailCallsOnScopeB);
  });

  it("ignores stale 409 error refresh and stale generate response when scope changes mid-flight", async () => {
    vi.spyOn(adminAdaptiveService, "getDatasetReport").mockResolvedValue({ data: mockReport() } as never);
    vi.spyOn(adminAdaptiveService, "listProposals").mockResolvedValue({ data: mockList() } as never);
    const detailSpy = vi
      .spyOn(adminAdaptiveService, "getProposalDetail")
      .mockResolvedValue({ data: mockDetail() } as never);

    let rejectEvaluate!: (reason: unknown) => void;
    vi.spyOn(adminAdaptiveService, "evaluateProposal").mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectEvaluate = reject;
        }) as never,
    );

    let resolveGenerate!: (value: unknown) => void;
    vi.spyOn(adminAdaptiveService, "generateProposal").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveGenerate = resolve;
        }) as never,
    );

    render(
      <I18nextProvider i18n={i18n}>
        <AdminAdaptiveReportPage />
      </I18nextProvider>,
    );

    fireEvent.change(screen.getByTestId("adaptive-project-filter"), { target: { value: "12" } });
    fireEvent.change(screen.getByTestId("adaptive-manager-filter"), { target: { value: "3" } });

    await waitFor(() => {
      expect(screen.getByTestId("select-proposal-btn-11111111-1111-1111-1111-111111111111")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("select-proposal-btn-11111111-1111-1111-1111-111111111111"));
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-proposal-detail")).toBeInTheDocument();
      expect(screen.getByTestId("adaptive-evaluate-btn")).toBeEnabled();
      expect(screen.getByTestId("adaptive-generate-proposal-btn")).toBeEnabled();
    });

    // Trigger both evaluate (will fail 409) and generate (will resolve) on scope 12/3
    fireEvent.click(screen.getByTestId("adaptive-evaluate-btn"));
    fireEvent.click(screen.getByTestId("adaptive-generate-proposal-btn"));

    // Immediately switch scope to project 77
    fireEvent.change(screen.getByTestId("adaptive-project-filter"), { target: { value: "77" } });
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-detail-empty")).toBeInTheDocument();
    });
    const detailCallsBeforeLateSettle = detailSpy.mock.calls.length;

    rejectEvaluate({
      response: {
        status: 409,
        data: {
          status: 409,
          message: "Stale version",
          data: { errorCode: "STALE_PROPOSAL_VERSION", params: { expectedVersion: 1, actualVersion: 2 } },
        },
      },
    });
    resolveGenerate({ data: mockDetail({ proposalId: "99999999-9999-9999-9999-999999999999", projectId: 12 }) });

    await waitFor(() => {
      expect(screen.getByTestId("adaptive-detail-empty")).toBeInTheDocument();
      expect(screen.queryByTestId("adaptive-proposal-detail")).not.toBeInTheDocument();
      expect(screen.queryByTestId("adaptive-p9-error-banner")).not.toBeInTheDocument();
    });
    expect(detailSpy.mock.calls.length).toBe(detailCallsBeforeLateSettle);
  });

  it("clears scope summary and locks rollback/generate while a newly selected scope is loading or fails to load", async () => {
    vi.spyOn(adminAdaptiveService, "getDatasetReport").mockResolvedValue({ data: mockReport() } as never);
    const rollbackSpy = vi.spyOn(adminAdaptiveService, "rollbackScope").mockResolvedValue({ data: {} } as never);

    let rejectScopeB!: (reason: unknown) => void;
    const listSpy = vi.spyOn(adminAdaptiveService, "listProposals").mockImplementation((params) => {
      if (params?.projectId === 99) {
        return new Promise((_, reject) => {
          rejectScopeB = reject;
        }) as never;
      }
      if (params?.projectId === 100) {
        return Promise.resolve({
          data: mockList({
            scope: {
              scopeId: "scope-100",
              projectId: 100,
              managerId: 3,
              heuristicMode: "BALANCED",
              activeProposalId: null,
              activeWeightVersion: "baseline-v1",
              scopeRevision: 2,
              updatedAt: "2026-12-15T00:00:00Z",
              rollbackTargets: [],
            },
          }),
        }) as never;
      }
      return Promise.resolve({
        data: mockList({
          scope: {
            scopeId: "scope-12",
            projectId: 12,
            managerId: 3,
            heuristicMode: "BALANCED",
            activeProposalId: "11111111-1111-1111-1111-111111111111",
            activeWeightVersion: "adaptive:11111111-1111-1111-1111-111111111111",
            scopeRevision: 7,
            updatedAt: "2026-12-15T00:00:00Z",
            rollbackTargets: [],
          },
        }),
      }) as never;
    });

    render(
      <I18nextProvider i18n={i18n}>
        <AdminAdaptiveReportPage />
      </I18nextProvider>,
    );

    // Load Scope A (project 12, manager 3, scopeRevision 7)
    fireEvent.change(screen.getByTestId("adaptive-project-filter"), { target: { value: "12" } });
    fireEvent.change(screen.getByTestId("adaptive-manager-filter"), { target: { value: "3" } });

    await waitFor(() => {
      expect(screen.getByTestId("adaptive-scope-revision")).toHaveTextContent("7");
      expect(screen.getByTestId("adaptive-generate-proposal-btn")).toBeEnabled();
    });

    // Switch project 12 -> 99 while listProposals(99) stays PENDING
    fireEvent.change(screen.getByTestId("adaptive-project-filter"), { target: { value: "99" } });

    await waitFor(() => {
      expect(screen.queryByTestId("adaptive-scope-summary")).not.toBeInTheDocument();
      expect(screen.getByTestId("adaptive-generate-proposal-btn")).toBeDisabled();
      expect(screen.getByTestId("adaptive-rollback-btn")).toBeDisabled();
    });

    // Attempting rollback during pending load must NOT fire API with stale revision 7
    fireEvent.change(screen.getByTestId("adaptive-rollback-reason-input"), {
      target: { value: "Should be blocked during pending load" },
    });
    fireEvent.click(screen.getByTestId("adaptive-rollback-btn"));
    expect(rollbackSpy).not.toHaveBeenCalled();

    // Now fail Scope B load -> rollback & generate must REMAIN disabled and Scope A summary stays cleared
    rejectScopeB({ response: { status: 500, data: { message: "Scope 99 load failed" } } });
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-p9-error-banner")).toBeInTheDocument();
      expect(screen.queryByTestId("adaptive-scope-summary")).not.toBeInTheDocument();
      expect(screen.getByTestId("adaptive-rollback-btn")).toBeDisabled();
      expect(screen.getByTestId("adaptive-generate-proposal-btn")).toBeDisabled();
    });
    expect(rollbackSpy).not.toHaveBeenCalled();

    // Switch to Scope C (project 100, scopeRevision 2) -> once loaded & matching, rollback uses scope 100 revision 2
    fireEvent.change(screen.getByTestId("adaptive-project-filter"), { target: { value: "100" } });
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-scope-revision")).toHaveTextContent("2");
    });

    fireEvent.change(screen.getByTestId("adaptive-rollback-reason-input"), {
      target: { value: "Valid rollback on scope 100" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-rollback-btn")).toBeEnabled();
    });
    fireEvent.click(screen.getByTestId("adaptive-rollback-btn"));
    fireEvent.click(await screen.findByTestId("adaptive-rollback-confirm-btn"));

    await waitFor(() => {
      expect(rollbackSpy).toHaveBeenCalledTimes(1);
      expect(rollbackSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: 100,
          managerId: 3,
          expectedScopeRevision: 2,
        }),
      );
    });
    expect(listSpy).toHaveBeenCalled();
  });

  it("does not reload the old scope after rollback detail refresh settles following a scope switch", async () => {
    vi.spyOn(adminAdaptiveService, "getDatasetReport").mockResolvedValue({ data: mockReport() } as never);
    const initial = mockList();
    const listSpy = vi.spyOn(adminAdaptiveService, "listProposals").mockImplementation((params) => Promise.resolve({
      data: mockList({ scope: initial.scope ? { ...initial.scope, scopeId: `scope-${params?.projectId ?? 12}`,
        projectId: params?.projectId ?? 12, scopeRevision: params?.projectId === 77 ? 77 : 0 } : null,
        proposals: params?.projectId === 77 ? [] : initial.proposals }),
    }) as never);
    let resolveDetail!: (value: { data: AdaptiveProposalDetail }) => void;
    const detailSpy = vi.spyOn(adminAdaptiveService, "getProposalDetail")
      .mockResolvedValueOnce({ data: mockDetail() } as never)
      .mockImplementationOnce(() => new Promise(resolve => { resolveDetail = resolve; }) as never);
    vi.spyOn(adminAdaptiveService, "rollbackScope").mockResolvedValue({ data: { targetProposal: null } } as never);
    const successSpy = vi.spyOn(toast, "success");
    render(<I18nextProvider i18n={i18n}><AdminAdaptiveReportPage /></I18nextProvider>);
    fireEvent.change(screen.getByTestId("adaptive-project-filter"), { target: { value: "12" } });
    fireEvent.change(screen.getByTestId("adaptive-manager-filter"), { target: { value: "3" } });
    fireEvent.click(await screen.findByTestId("select-proposal-btn-11111111-1111-1111-1111-111111111111"));
    await screen.findByTestId("adaptive-proposal-detail");
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-evaluate-btn")).toBeEnabled();
    });
    fireEvent.change(screen.getByTestId("adaptive-rollback-reason-input"), { target: { value: "Restore baseline" } });
    await waitFor(() => {
      expect(screen.getByTestId("adaptive-rollback-btn")).toBeEnabled();
    });
    fireEvent.click(screen.getByTestId("adaptive-rollback-btn"));
    fireEvent.click(await screen.findByTestId("adaptive-rollback-confirm-btn"));
    await waitFor(() => expect(detailSpy).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByTestId("adaptive-project-filter"), { target: { value: "77" } });
    await waitFor(() => expect(screen.getByTestId("adaptive-scope-revision")).toHaveTextContent("77"));
    const oldScopeCalls = listSpy.mock.calls.filter(([params]) => params?.projectId === 12).length;
    await act(async () => { resolveDetail({ data: mockDetail() }); });
    expect(listSpy.mock.calls.filter(([params]) => params?.projectId === 12)).toHaveLength(oldScopeCalls);
    expect(screen.getByTestId("adaptive-scope-revision")).toHaveTextContent("77");
    expect(successSpy).not.toHaveBeenCalled();
  });

  it("renders additive weightSource and short weightVersion on RecommendationCard and SSE formatter without leaking weights or formula", () => {
    const view: RecommendationView = {
      projectId: 12,
      heuristicMode: "BALANCED",
      presentationContractVersion: "allowlisted-view-v3",
      scoringModelVersion: "normalize-v2",
      weightSource: "ADAPTIVE",
      weightVersion: "adaptive:11111111-2222-3333-4444-555555555555",
      candidates: [
        {
          rank: 1,
          candidateId: 101,
          displayName: "Nguyen Van A",
          fitStatus: "MEASURED",
          presentationFitValue: 0.9,
          workloadStatus: "MEASURED",
          storedWorkloadValue: 2,
          workloadUnit: "ACTIVE_TASK_COUNT",
          performanceStatus: "MEASURED",
          performanceSampleCount: 5,
          observedQualityMean: 0.85,
          evidenceWeight: 0.5,
        },
      ],
    };

    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <RecommendationCard view={view} />
      </I18nextProvider>,
    );

    expect(screen.getByTestId("weight-source-badge")).toHaveTextContent("Adaptive · adaptive:11111111");
    expect(container.textContent).not.toContain("0.64");
    expect(container.textContent).not.toContain("wFit");

    fireEvent.click(screen.getByTestId("technical-details-toggle"));
    expect(screen.getByTestId("technical-weight-version")).toHaveTextContent(
      "adaptive:11111111-2222-3333-4444-555555555555",
    );

    const sseFormatted = formatFriendlyToolPayload(JSON.stringify(view));
    expect(sseFormatted).toContain("Adaptive (adaptive:11111111)");
  });
});

