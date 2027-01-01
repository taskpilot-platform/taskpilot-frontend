import { test, expect } from "./helpers/isolated-test";
import type { Page } from "@playwright/test";
import type {
  AdaptiveBatchProposalStatus,
  AdaptiveProposalDetail,
  AdaptiveProposalListResponse,
  AdaptiveRankingPreview,
  AdaptiveScopeDetail,
  AdaptiveScopePage,
  AdaptiveScopeRow,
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

function buildScope(detail: AdaptiveProposalDetail | null): AdaptiveScopeRow {
  const live = detail && detail.status !== "SUPERSEDED" ? detail : null;
  return {
    projectId: 12,
    projectName: "Website",
    managerId: 3,
    managerName: "Dana Manager",
    managerEmail: "dana@taskpilot.local",
    sampleCount: 25,
    status: !live ? "READY" : live.activeInScope ? "ACTIVE" : "IN_REVIEW",
    proposalId: live?.proposalId ?? null,
    proposalStatus: live?.status ?? null,
    lastDecisionAt: "2026-12-14T00:00:00Z",
  };
}

const PREVIEW: AdaptiveRankingPreview = {
  tasks: [{ taskId: 40, title: "Export report", requiredSkills: ["Java"] }],
  task: { taskId: 40, title: "Export report", requiredSkills: ["Java"] },
  baseline: [
    { userId: 8, name: "Free Person", rank: 1, fit: 0.76, activeTasks: 0 },
    { userId: 9, name: "Skilled Person", rank: 2, fit: 1, activeTasks: 2 },
  ],
  learned: [
    { userId: 9, name: "Skilled Person", rank: 1, fit: 1, activeTasks: 2 },
    { userId: 8, name: "Free Person", rank: 2, fit: 0.76, activeTasks: 0 },
  ],
};

const ok = (data: unknown) => ({ json: { status: 200, message: "OK", data } });

/** Answers every read from the current proposal; `write` may answer a POST first. */
async function mockAdmin(
  page: Page,
  world: { detail: AdaptiveProposalDetail | null; enabled?: boolean },
  write?: (action: string) => { status?: number; json: unknown } | null,
) {
  const enabled = world.enabled ?? true;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const answer = request.method() === "POST" ? write?.(path.split("/").at(-1) ?? "") : null;
    if (answer) return route.fulfill(answer);
    if (path.endsWith("/users/me")) {
      return route.fulfill(
        ok({ id: 1, email: "admin@taskpilot.local", fullName: "System Admin", role: "ADMIN", status: "AVAILABLE" }),
      );
    }
    if (path.includes("/notifications/my/stream")) {
      return route.fulfill({ status: 200, headers: { "Content-Type": "text/event-stream" }, body: "" });
    }
    if (path.endsWith("/adaptive/scopes")) {
      const row = buildScope(world.detail);
      const counts = { READY: 0, IN_REVIEW: 0, ACTIVE: 0, NO_CHANGE: 0, INSUFFICIENT: 0, ALL: 1, [row.status]: 1 };
      return route.fulfill(
        ok({
          learningEnabled: enabled, minimumSamples: 20, counts, items: [row], page: 0, size: 10, totalElements: 1, totalPages: 1,
        } satisfies AdaptiveScopePage),
      );
    }
    if (path.endsWith("/adaptive/scopes/12/3")) {
      return route.fulfill(
        ok({
          scope: buildScope(world.detail), learningEnabled: enabled, minimumSamples: 20, minimumHoldout: 5,
          split: { cutoffAt: "2026-12-10T00:00:00Z", trainCount: 20, holdoutCount: 5 },
        } satisfies AdaptiveScopeDetail),
      );
    }
    if (path.endsWith("/preview")) return route.fulfill(ok(PREVIEW));
    if (path.endsWith(`/proposals/${PROPOSAL_ID}`)) return route.fulfill(ok(world.detail));
    if (path.endsWith("/adaptive/proposals")) return route.fulfill(ok(buildList(world.detail, enabled)));
    return route.fulfill(ok(0));
  });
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

  test("stays readable but locks actions while learning is off", async ({ page }) => {
    await seedAuth(page, "ADMIN");
    await mockAdmin(page, { detail: null, enabled: false });

    await page.goto("/admin/adaptive");
    await expect(page.getByTestId("adaptive-flag-off")).toBeVisible();
    await page.getByRole("link", { name: "Open Dana Manager, Website" }).click();

    await expect(page.getByTestId("adaptive-flag-off")).toBeVisible();
    await expect(page.getByTestId("learn")).toBeDisabled();
  });

  test("approves after a stale-version reload, activates, previews the change and undoes it", async ({ page }) => {
    await seedAuth(page, "ADMIN");
    const world: { detail: AdaptiveProposalDetail | null } = { detail: buildDetail("REVIEWABLE", 1, 0, false) };
    let approvals = 0;
    await mockAdmin(page, world, (action) => {
      if (action === "approve" && ++approvals === 1) {
        world.detail = buildDetail("REVIEWABLE", 2, 0, false);
        return {
          status: 409,
          json: {
            status: 409,
            message: "Stale proposal version",
            data: { errorCode: "STALE_PROPOSAL_VERSION", params: { expectedVersion: 1, actualVersion: 2 } },
          },
        };
      }
      if (action === "approve") world.detail = buildDetail("APPROVED", 3, 0, false);
      if (action === "activate") world.detail = buildDetail("ACTIVE", 4, 1, true);
      if (action === "rollback") world.detail = buildDetail("SUPERSEDED", 5, 2, false);
      return ok(world.detail);
    });

    await page.goto("/admin/adaptive?status=ALL");
    await page.getByRole("link", { name: "Open Dana Manager, Website" }).click();
    await expect(page.getByTestId("check-result")).toHaveText("2/5 → 5/5");
    await expect(page.getByTestId("preview-learned").getByRole("listitem").first()).toContainText("Skilled Person");

    await page.getByTestId("approve").click();
    await expect(page.getByRole("alert").filter({ hasText: "updated elsewhere" })).toBeVisible();
    await page.getByTestId("approve").click();
    await expect(page.getByTestId("weights-in-use")).toHaveText("Using baseline weights");

    await page.getByTestId("activate").click();
    await page.getByRole("dialog").getByRole("button", { name: "Activate", exact: true }).click();
    await expect(page.getByTestId("weights-in-use")).toHaveText("Using learned weights");

    await page.getByTestId("undo").click();
    await page.getByRole("dialog").getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByTestId("weights-in-use")).toHaveText("Using baseline weights");
    await expect(page.getByTestId("learn")).toBeEnabled();

    await page.getByRole("link", { name: "Back to the list" }).click();
    await expect(page).toHaveURL(/\/admin\/adaptive\?status=ALL$/);
  });
});
