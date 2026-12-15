import { test, expect } from "./helpers/isolated-test";
import type { Page } from "@playwright/test";
import type {
  AdaptiveBatchProposalStatus,
  AdaptiveDatasetQualityReport,
  AdaptiveProposalDetail,
  AdaptiveProposalListResponse,
} from "../src/types/admin";

function makeJwt(sub: string, roleClaim: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({
      sub,
      role: roleClaim,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  return `${header}.${body}.mock_sig`;
}

async function seedAuth(page: Page, role: "ADMIN" | "USER") {
  const token = makeJwt(role === "ADMIN" ? "1" : "2", role);
  await page.addInitScript(
    ({ access }) => {
      localStorage.setItem("i18nextLng", "en");
      localStorage.setItem("taskpilot_access_token", access);
      localStorage.setItem("taskpilot_refresh_token", "11111111-1111-4111-8111-111111111111");
    },
    { access: token },
  );
}

function buildReport(): AdaptiveDatasetQualityReport {
  return {
    datasetVersion: "adaptive-dataset-v2",
    scope: { projectId: 12, managerId: 3, heuristicMode: "BALANCED", page: 0, limit: 50 },
    totalOutcomesEvaluated: 26,
    eligibleSamplesCount: 25,
    excludedSamplesCount: 1,
    manualEvidenceCount: 0,
    selfAttestedEvidenceCount: 0,
    rejectedFeedbackCount: 0,
    invalidatedOutcomesCount: 0,
    legacyOutcomeCount: 0,
    syntheticRowsCount: 1,
    pendingJournalCount: 0,
    failedJournalCount: 0,
    exclusionBreakdown: { SYNTHETIC_EXCLUDED: 1 },
    canonicalDatasetSha256: "a".repeat(64),
    sufficientEvidenceForProposal: true,
    minimumRequiredSamples: 25,
    readinessStatus: "READY",
    readinessMessage: "Sufficient eligible samples for adaptive batch proposal.",
    generatedAt: "2026-12-15T00:00:00Z",
    sampleRows: [],
  };
}

const PROPOSAL_ID = "11111111-1111-1111-1111-111111111111";

function buildDetail(
  status: AdaptiveBatchProposalStatus,
  version: number,
  scopeRevision: number,
  activeInScope: boolean,
): AdaptiveProposalDetail {
  return {
    proposalId: PROPOSAL_ID,
    scopeId: "22222222-2222-2222-2222-222222222222",
    projectId: 12,
    managerId: 3,
    heuristicMode: "BALANCED",
    status,
    weightVersion: `adaptive:${PROPOSAL_ID}`,
    baselineFingerprint: "b".repeat(64),
    manifestVersion: "adaptive-batch-manifest-v1",
    scorerVersion: "normalize-v2",
    normalizationVersion: "normalize-v2",
    algorithmVersion: "alpha-grid-v1",
    evaluationPolicyVersion: "holdout-policy-v1",
    baselineWeights: { fitWeight: 0.4, loadWeight: 0.3, performanceWeight: 0.3 },
    candidateWeights: { fitWeight: 0.64, loadWeight: 0.18, performanceWeight: 0.18 },
    baselineAlpha: 0.4,
    selectedAlpha: 0.8,
    l1Distance: 0.48,
    candidateDiffersFromBaseline: true,
    cutoffAt: "2026-12-10T00:00:00Z",
    evaluationAsOf: "2026-12-15T00:00:00Z",
    trainSampleCount: 20,
    validationSampleCount: 5,
    trainManifestSha256: "c".repeat(64),
    validationManifestSha256: "d".repeat(64),
    manifestSha256: "e".repeat(64),
    trainMetrics: {
      sampleCount: 20,
      baselineTop1Count: 10,
      baselineTop1Accuracy: 0.5,
      baselineMrr: 0.72,
      candidateTop1Count: 18,
      candidateTop1Accuracy: 0.9,
      candidateMrr: 0.95,
      top1DeltaCount: 8,
      top1Delta: 0.4,
      mrrDelta: 0.23,
      rankingChangedCount: 8,
      defaultPerformanceSampleCount: 0,
    },
    validationMetrics: {
      sampleCount: 5,
      baselineTop1Count: 2,
      baselineTop1Accuracy: 0.4,
      baselineMrr: 0.68,
      candidateTop1Count: 5,
      candidateTop1Accuracy: 1.0,
      candidateMrr: 1.0,
      top1DeltaCount: 3,
      top1Delta: 0.6,
      mrrDelta: 0.32,
      rankingChangedCount: 3,
      defaultPerformanceSampleCount: 0,
    },
    exclusions: { SYNTHETIC_EXCLUDED: 1 },
    limitations: [
      "Metrics measure historical manager preference alignment on holdout samples, not proven real-world delivery quality.",
    ],
    gateReason: null,
    holdoutReused: false,
    everActivated: status === "ACTIVE" || status === "SUPERSEDED",
    activeInScope,
    createdByUserId: 1,
    createdAt: "2026-12-15T01:00:00Z",
    evaluatedByUserId: 1,
    evaluatedAt: "2026-12-15T02:00:00Z",
    approvedByUserId: status === "APPROVED" || status === "ACTIVE" || status === "SUPERSEDED" ? 1 : null,
    approvedAt: status === "APPROVED" || status === "ACTIVE" || status === "SUPERSEDED" ? "2026-12-15T03:00:00Z" : null,
    approvalReason: status === "APPROVED" || status === "ACTIVE" || status === "SUPERSEDED" ? "Verified holdout gain" : null,
    activatedByUserId: status === "ACTIVE" || status === "SUPERSEDED" ? 1 : null,
    activatedAt: status === "ACTIVE" || status === "SUPERSEDED" ? "2026-12-15T04:00:00Z" : null,
    invalidatedAt: null,
    invalidationReason: null,
    version,
    scopeRevision,
    learningEnabled: true,
    auditEvents: [],
  };
}

function buildList(detail: AdaptiveProposalDetail | null, learningEnabled: boolean): AdaptiveProposalListResponse {
  return {
    learningEnabled,
    currentBaselineFingerprint: "b".repeat(64),
    scope: detail
      ? {
          scopeId: detail.scopeId,
          projectId: detail.projectId,
          managerId: detail.managerId,
          heuristicMode: detail.heuristicMode,
          activeProposalId: detail.activeInScope ? detail.proposalId : null,
          activeWeightVersion: detail.activeInScope ? detail.weightVersion : "baseline-v1",
          scopeRevision: detail.scopeRevision,
          updatedAt: "2026-12-15T04:00:00Z",
          rollbackTargets: [],
        }
      : null,
    proposals: detail
      ? [
          {
            proposalId: detail.proposalId,
            scopeId: detail.scopeId,
            projectId: detail.projectId,
            managerId: detail.managerId,
            heuristicMode: detail.heuristicMode,
            status: detail.status,
            weightVersion: detail.weightVersion,
            baselineFingerprint: detail.baselineFingerprint,
            baselineWeights: detail.baselineWeights,
            candidateWeights: detail.candidateWeights,
            candidateDiffersFromBaseline: detail.candidateDiffersFromBaseline,
            cutoffAt: detail.cutoffAt,
            evaluationAsOf: detail.evaluationAsOf,
            trainSampleCount: detail.trainSampleCount,
            validationSampleCount: detail.validationSampleCount,
            trainMetrics: detail.trainMetrics,
            validationMetrics: detail.validationMetrics,
            gateReason: detail.gateReason,
            holdoutReused: detail.holdoutReused,
            everActivated: detail.everActivated,
            activeInScope: detail.activeInScope,
            version: detail.version,
            scopeRevision: detail.scopeRevision,
            createdAt: detail.createdAt,
            evaluatedAt: detail.evaluatedAt,
            approvedAt: detail.approvedAt,
            activatedAt: detail.activatedAt,
            invalidatedAt: detail.invalidatedAt,
            invalidationReason: detail.invalidationReason,
          },
        ]
      : [],
    page: 0,
    size: 20,
    totalElements: detail ? 1 : 0,
    totalPages: detail ? 1 : 0,
  };
}

test.describe("P9 Adaptive Batch Learning Admin UI (isolated CI mock)", () => {
  test("blocks non-admin USER from /admin/adaptive and does not call admin adaptive APIs", async ({ page }) => {
    await seedAuth(page, "USER");
    const adminRequests: string[] = [];

    await page.route("**/api/v1/**", async (route) => {
      const url = route.request().url();
      if (url.includes("/api/v1/admin/")) {
        adminRequests.push(url);
        await route.fulfill({ status: 403, json: { status: 403, message: "Forbidden", data: null } });
        return;
      }
      if (url.endsWith("/api/v1/users/me")) {
        await route.fulfill({
          json: {
            status: 200,
            message: "OK",
            data: { id: 2, email: "member@taskpilot.local", fullName: "Regular Member", role: "USER", status: "AVAILABLE" },
          },
        });
        return;
      }
      if (url.includes("/notifications/my/stream")) {
        await route.fulfill({ status: 200, headers: { "Content-Type": "text/event-stream" }, body: "" });
        return;
      }
      await route.fulfill({ json: { status: 200, message: "OK", data: { content: [], totalElements: 0 } } });
    });

    await page.goto("/admin/adaptive");
    await expect(page).not.toHaveURL(/\/admin\/adaptive$/);
    expect(adminRequests).toHaveLength(0);
  });

  test("renders feature-flag OFF state cleanly without generic 500 error", async ({ page }) => {
    await seedAuth(page, "ADMIN");

    await page.route("**/api/v1/**", async (route) => {
      const url = route.request().url();
      if (url.endsWith("/api/v1/users/me")) {
        await route.fulfill({
          json: {
            status: 200,
            message: "OK",
            data: { id: 1, email: "admin@taskpilot.local", fullName: "System Admin", role: "ADMIN", status: "AVAILABLE" },
          },
        });
        return;
      }
      if (url.includes("/api/v1/admin/ai/adaptive/dataset-report")) {
        await route.fulfill({ json: { status: 200, message: "OK", data: buildReport() } });
        return;
      }
      if (url.includes("/api/v1/admin/ai/adaptive/proposals")) {
        await route.fulfill({ json: { status: 200, message: "OK", data: buildList(null, false) } });
        return;
      }
      if (url.includes("/notifications/my/stream")) {
        await route.fulfill({ status: 200, headers: { "Content-Type": "text/event-stream" }, body: "" });
        return;
      }
      await route.fulfill({ json: { status: 200, message: "OK", data: 0 } });
    });

    await page.goto("/admin/adaptive");
    await expect(page.getByTestId("adaptive-flag-off-banner")).toBeVisible();
    await expect(page.getByTestId("adaptive-generate-proposal-btn")).toBeDisabled();
    await expect(page.getByTestId("adaptive-p9-error-banner")).toHaveCount(0);
  });

  test("supports explicit approve -> activate -> rollback lifecycle and handles 409 stale-version refresh", async ({
    page,
  }) => {
    await seedAuth(page, "ADMIN");

    let currentDetail = buildDetail("REVIEWABLE", 1, 0, false);
    let approveAttempt = 0;

    await page.route("**/api/v1/**", async (route) => {
      const req = route.request();
      const url = req.url();
      if (url.endsWith("/api/v1/users/me")) {
        await route.fulfill({
          json: {
            status: 200,
            message: "OK",
            data: { id: 1, email: "admin@taskpilot.local", fullName: "System Admin", role: "ADMIN", status: "AVAILABLE" },
          },
        });
        return;
      }
      if (url.includes("/api/v1/admin/ai/adaptive/dataset-report")) {
        await route.fulfill({ json: { status: 200, message: "OK", data: buildReport() } });
        return;
      }
      if (url.endsWith("/approve") && req.method() === "POST") {
        approveAttempt += 1;
        if (approveAttempt === 1) {
          currentDetail = buildDetail("REVIEWABLE", 2, 0, false);
          await route.fulfill({
            status: 409,
            json: {
              status: 409,
              message: "Stale proposal version",
              data: { errorCode: "STALE_PROPOSAL_VERSION", params: { expectedVersion: 1, actualVersion: 2 } },
            },
          });
          return;
        }
        currentDetail = buildDetail("APPROVED", 3, 0, false);
        await route.fulfill({ json: { status: 200, message: "OK", data: currentDetail } });
        return;
      }
      if (url.endsWith("/activate") && req.method() === "POST") {
        currentDetail = buildDetail("ACTIVE", 4, 1, true);
        await route.fulfill({ json: { status: 200, message: "OK", data: currentDetail } });
        return;
      }
      if (url.endsWith("/scopes/rollback") && req.method() === "POST") {
        currentDetail = buildDetail("SUPERSEDED", 5, 2, false);
        await route.fulfill({
          json: {
            status: 200,
            message: "OK",
            data: {
              scope: buildList(currentDetail, true).scope,
              targetProposal: null,
            },
          },
        });
        return;
      }
      if (url.includes(`/api/v1/admin/ai/adaptive/proposals/${PROPOSAL_ID}`)) {
        await route.fulfill({ json: { status: 200, message: "OK", data: currentDetail } });
        return;
      }
      if (url.includes("/api/v1/admin/ai/adaptive/proposals")) {
        await route.fulfill({ json: { status: 200, message: "OK", data: buildList(currentDetail, true) } });
        return;
      }
      if (url.includes("/notifications/my/stream")) {
        await route.fulfill({ status: 200, headers: { "Content-Type": "text/event-stream" }, body: "" });
        return;
      }
      await route.fulfill({ json: { status: 200, message: "OK", data: 0 } });
    });

    await page.goto("/admin/adaptive");
    await page.getByTestId("adaptive-project-filter").fill("12");
    await page.getByTestId("adaptive-manager-filter").fill("3");
    await page.getByTestId(`select-proposal-btn-${PROPOSAL_ID}`).click();
    await expect(page.getByTestId("adaptive-proposal-detail")).toBeVisible();
    await expect(page.getByTestId("detail-status-badge")).toHaveText("Reviewable");

    // First approve triggers 409 stale-version -> error banner + auto-refresh to version 2
    await page.getByTestId("adaptive-approve-reason-input").fill("Verified holdout improvement");
    await page.getByTestId("adaptive-approve-btn").click();
    await page.getByTestId("adaptive-approve-confirm-btn").click();
    await expect(page.getByTestId("adaptive-p9-error-banner")).toContainText("v1");
    await expect(page.getByTestId("adaptive-p9-error-banner")).toContainText("v2");

    // Second approve after 409 refresh requires re-entering reason and explicit confirmation (does NOT auto-activate!)
    await page.getByTestId("adaptive-approve-reason-input").fill("Re-verified v2 holdout improvement");
    await page.getByTestId("adaptive-approve-btn").click();
    await page.getByTestId("adaptive-approve-confirm-btn").click();
    await expect(page.getByTestId("detail-status-badge")).toHaveText("Approved");
    await expect(page.getByTestId("adaptive-activate-btn")).toBeVisible();

    // Explicit activate confirmation
    await page.getByTestId("adaptive-activate-btn").click();
    await page.getByTestId("adaptive-activate-confirm-btn").click();
    await expect(page.getByTestId("detail-status-badge")).toHaveText("Active");

    // Explicit rollback to baseline
    await page.getByTestId("adaptive-rollback-reason-input").fill("Restore baseline weights");
    await page.getByTestId("adaptive-rollback-btn").click();
    await page.getByTestId("adaptive-rollback-confirm-btn").click();
    await expect(page.getByTestId("detail-status-badge")).toHaveText("Superseded");
  });
});
