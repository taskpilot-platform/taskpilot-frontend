import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { test, expect, type Page } from "@playwright/test";

interface UatManifest {
  seed: number;
  runTag: string;
  seededAtUtc: string;
  cutoffAt: string;
  evalAsOf: string;
  users: Record<string, { id: number; email: string; fullName: string }>;
  scopes: {
    insufficient: { projectId: number; managerId: number; mode: string; sampleCount: number };
    improvement: {
      projectId: number;
      managerId: number;
      mode: string;
      trainCount: number;
      validationCount: number;
      compareTaskId: number;
      reopenValidationTaskId: number;
      firstTrainSnapshotId: string;
    };
    noImprovement: {
      projectId: number;
      managerId: number;
      mode: string;
      proposalId: string;
      evaluatedStatus: string;
    };
  };
  limitations: string[];
}

const BACKEND_URL = (process.env.ADAPTIVE_UAT_BACKEND_URL || "").replace(/\/+$/, "");
const LOCAL_PASSWORD = process.env.ADAPTIVE_UAT_LOCAL_PASSWORD || "LocalUatOnly!2026";
const MANIFEST_PATH = process.env.ADAPTIVE_UAT_MANIFEST_PATH || "";
const EVIDENCE_DIR =
  process.env.ADAPTIVE_UAT_EVIDENCE_DIR || path.resolve(process.cwd(), "uat-evidence-adaptive");

async function backendLogin(email: string): Promise<string> {
  const res = await fetch(`${BACKEND_URL}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: LOCAL_PASSWORD }),
  });
  if (!res.ok) {
    throw new Error(`Login failed for ${email}: HTTP ${res.status}`);
  }
  const json = (await res.json()) as { data: { token: string } };
  return json.data.token;
}

async function setBrowserSession(page: Page, jwt: string) {
  await page.goto("/login");
  await page.evaluate((token) => {
    localStorage.setItem("i18nextLng", "en");
    localStorage.setItem("taskpilot_access_token", token);
    localStorage.removeItem("taskpilot_refresh_token");
  }, jwt);
}

async function captureWithUatBanner(page: Page, filename: string, caption: string) {
  const utcNow = new Date().toISOString();
  await page.evaluate(
    ({ stamp, text }) => {
      const existing = document.getElementById("taskpilot-adaptive-uat-banner");
      if (existing) existing.remove();
      const bar = document.createElement("div");
      bar.id = "taskpilot-adaptive-uat-banner";
      bar.style.cssText =
        "position:sticky;top:0;z-index:99999;background:#111827;color:#f9fafb;padding:8px 16px;font-family:ui-monospace,monospace;font-size:12px;border-bottom:2px solid #f59e0b;display:flex;justify-content:space-between;gap:12px;";
      const left = document.createElement("span");
      left.textContent = `UAT / SIMULATED LOCAL SEED (REAL API + PG17) — ${text}`;
      const right = document.createElement("span");
      right.textContent = `UTC: ${stamp}`;
      bar.appendChild(left);
      bar.appendChild(right);
      document.body.prepend(bar);
    },
    { stamp: utcNow, text: caption },
  );
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const target = path.join(EVIDENCE_DIR, filename);
  await page.screenshot({ path: target, fullPage: true });
  return { file: filename, capturedAtUtc: utcNow, caption };
}

test.describe("P9 Adaptive Batch Learning — Real Live-API UAT (NO mocks, isolated local PG17)", () => {
  test("executes full real-API lifecycle and captures UI screenshots + API assertions", async ({ page }) => {
    const manifest: UatManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf-8"));
    const adminJwt = await backendLogin(manifest.users.admin.email);
    const pm1Jwt = await backendLogin(manifest.users.pm1.email);
    const reviewer1Jwt = await backendLogin(manifest.users.pm1Reviewer.email);

    const screenshots: Array<{ file: string; capturedAtUtc: string; caption: string }> = [];
    const assertions: Record<string, unknown> = {
      seed: manifest.seed,
      runTag: manifest.runTag,
      executedAtUtc: new Date().toISOString(),
      limitations: manifest.limitations,
    };

    // 1a. Insufficient readiness state (<20 samples)
    await setBrowserSession(page, adminJwt);
    await page.goto("/admin/adaptive");
    await page.getByTestId("adaptive-project-filter").fill(String(manifest.scopes.insufficient.projectId));
    await page.getByTestId("adaptive-manager-filter").fill(String(manifest.scopes.insufficient.managerId));
    await page.getByTestId("adaptive-mode-filter").selectOption("BALANCED");
    await expect(page.getByTestId("adaptive-readiness-banner")).toContainText("4 / 20");
    screenshots.push(
      await captureWithUatBanner(
        page,
        "01a-readiness-insufficient.png",
        "Scope 0: Insufficient Evidence (4/20 required eligible samples)",
      ),
    );

    // 1b. No-Improvement scope (baseline already optimal -> NO_IMPROVEMENT, approve blocked)
    await page.getByTestId("adaptive-project-filter").fill(String(manifest.scopes.noImprovement.projectId));
    await page.getByTestId("adaptive-manager-filter").fill(String(manifest.scopes.noImprovement.managerId));
    await page.getByTestId("adaptive-mode-filter").selectOption("BALANCED");
    await page.getByTestId(`select-proposal-btn-${manifest.scopes.noImprovement.proposalId}`).click();
    await expect(page.getByTestId("adaptive-proposal-detail")).toBeVisible();
    await expect(page.getByTestId("detail-status-badge")).toHaveText("No Improvement");
    await expect(page.getByTestId("adaptive-approve-btn")).toHaveCount(0);
    screenshots.push(
      await captureWithUatBanner(
        page,
        "01b-no-improvement-scope.png",
        "Scope 2: Holdout Evaluated NO_IMPROVEMENT (Approve/Activate Blocked)",
      ),
    );
    assertions.noImprovementScope = {
      projectId: manifest.scopes.noImprovement.projectId,
      proposalId: manifest.scopes.noImprovement.proposalId,
      status: "NO_IMPROVEMENT",
    };

    // 2. Scope 1 (Improvement): Generate frozen proposal + Evaluate Holdout -> REVIEWABLE
    await page.getByTestId("adaptive-project-filter").fill(String(manifest.scopes.improvement.projectId));
    await page.getByTestId("adaptive-manager-filter").fill(String(manifest.scopes.improvement.managerId));
    await page.getByTestId("adaptive-mode-filter").selectOption("BALANCED");
    await expect(page.getByTestId("adaptive-readiness-banner")).toContainText("25 / 20");

    await page.getByTestId("adaptive-cutoff-input").fill(manifest.cutoffAt);
    await page.getByTestId("adaptive-generate-proposal-btn").click();
    await expect(page.getByTestId("adaptive-proposal-detail")).toBeVisible();
    await expect(page.getByTestId("detail-status-badge")).toHaveText("Waiting Validation");

    await page.getByTestId("adaptive-eval-as-of-input").fill(manifest.evalAsOf);
    await page.getByTestId("adaptive-evaluate-btn").click();
    await expect(page.getByTestId("detail-status-badge")).toHaveText("Reviewable");
    await expect(page.getByTestId("detail-weights-table")).toBeVisible();
    await expect(page.getByTestId("detail-train-metrics")).toBeVisible();
    await expect(page.getByTestId("detail-val-metrics")).toBeVisible();

    // Fetch real evaluated proposal JSON via real HTTP API for assertions manifest
    const listRes = await fetch(
      `${BACKEND_URL}/api/v1/admin/ai/adaptive/proposals?projectId=${manifest.scopes.improvement.projectId}&managerId=${manifest.scopes.improvement.managerId}&mode=BALANCED`,
      { headers: { Authorization: `Bearer ${adminJwt}` } },
    );
    const listJson = (await listRes.json()) as { data: { proposals: Array<{ proposalId: string }> } };
    const proposal1Id = listJson.data.proposals[0].proposalId;
    const detailRes = await fetch(`${BACKEND_URL}/api/v1/admin/ai/adaptive/proposals/${proposal1Id}`, {
      headers: { Authorization: `Bearer ${adminJwt}` },
    });
    const detailJson = (await detailRes.json()) as {
      data: {
        proposalId: string;
        status: string;
        weightVersion: string;
        baselineWeights: unknown;
        candidateWeights: unknown;
        trainSampleCount: number;
        validationSampleCount: number;
        trainMetrics: unknown;
        validationMetrics: unknown;
        exclusions: Record<string, number>;
        trainManifestSha256: string;
        validationManifestSha256: string;
      };
    };
    expect(detailJson.data.status).toBe("REVIEWABLE");
    expect(detailJson.data.trainSampleCount).toBe(20);
    expect(detailJson.data.validationSampleCount).toBe(5);
    expect(detailJson.data.exclusions.SYNTHETIC_EXCLUDED).toBeGreaterThanOrEqual(1);

    assertions.improvementProposal = {
      proposalId: detailJson.data.proposalId,
      weightVersion: detailJson.data.weightVersion,
      baselineWeights: detailJson.data.baselineWeights,
      candidateWeights: detailJson.data.candidateWeights,
      trainSampleCount: detailJson.data.trainSampleCount,
      validationSampleCount: detailJson.data.validationSampleCount,
      trainMetrics: detailJson.data.trainMetrics,
      validationMetrics: detailJson.data.validationMetrics,
      exclusions: detailJson.data.exclusions,
      trainManifestSha256: detailJson.data.trainManifestSha256,
      validationManifestSha256: detailJson.data.validationManifestSha256,
    };

    await page.getByTestId("adaptive-proposal-detail").scrollIntoViewIfNeeded();
    screenshots.push(
      await captureWithUatBanner(
        page,
        "02-proposal-weights-metrics.png",
        "Scope 1: Evaluated Proposal (Baseline vs Candidate Weights + Train/Holdout Top-1 & MRR)",
      ),
    );

    // 3. Exact same live candidate-state fixture BEFORE activation (as PM1 on real TaskDetailPage)
    await setBrowserSession(page, pm1Jwt);
    const taskUrl = `/projects/${manifest.scopes.improvement.projectId}/tasks/${manifest.scopes.improvement.compareTaskId}`;
    await page.goto(taskUrl);
    await page.getByTestId("task-recommend-assignee-btn").click();
    await expect(page.getByTestId("recommendation-card")).toBeVisible();
    await expect(page.getByTestId("weight-source-badge")).toContainText("Baseline");
    await expect(page.getByTestId("candidate-row-1")).toContainText(manifest.users.candLight.fullName);
    await page.getByTestId("recommendation-card").scrollIntoViewIfNeeded();
    screenshots.push(
      await captureWithUatBanner(
        page,
        "03-recommendation-before-activation.png",
        "Live Task Recommendation BEFORE Activation (Baseline · #1 Generalist Low Load · Confirm Required)",
      ),
    );
    assertions.beforeActivation = {
      taskId: manifest.scopes.improvement.compareTaskId,
      weightSource: "BASELINE",
      top1Candidate: manifest.users.candLight.fullName,
    };

    // 4. Explicit Approve (does NOT auto-activate) -> Explicit Activate (as Admin)
    await setBrowserSession(page, adminJwt);
    await page.goto("/admin/adaptive");
    await page.getByTestId("adaptive-project-filter").fill(String(manifest.scopes.improvement.projectId));
    await page.getByTestId("adaptive-manager-filter").fill(String(manifest.scopes.improvement.managerId));
    await page.getByTestId("adaptive-mode-filter").selectOption("BALANCED");
    await page.getByTestId(`select-proposal-btn-${proposal1Id}`).click();
    await expect(page.getByTestId("detail-status-badge")).toHaveText("Reviewable");

    await page.getByTestId("adaptive-approve-reason-input").fill("UAT verified holdout Top-1 and MRR gain");
    await page.getByTestId("adaptive-approve-btn").click();
    await page.getByTestId("adaptive-approve-confirm-btn").click();
    await expect(page.getByTestId("detail-status-badge")).toHaveText("Approved");
    await expect(page.getByTestId("detail-active-badge")).toHaveCount(0);

    await page.getByTestId("adaptive-activate-btn").click();
    await page.getByTestId("adaptive-activate-confirm-btn").click();
    await expect(page.getByTestId("detail-status-badge")).toHaveText("Active");
    await expect(page.getByTestId("detail-active-badge")).toBeVisible();
    await page.getByTestId("adaptive-proposal-detail").scrollIntoViewIfNeeded();
    screenshots.push(
      await captureWithUatBanner(
        page,
        "04-approved-and-active.png",
        "Scope 1: Explicitly Approved & Activated (ACTIVE IN SCOPE)",
      ),
    );

    // 5. Exact same live candidate-state fixture AFTER activation -> ranking flips to Specialist High Fit
    await setBrowserSession(page, pm1Jwt);
    await page.goto(taskUrl);
    await page.getByTestId("task-recommend-assignee-btn").click();
    await expect(page.getByTestId("recommendation-card")).toBeVisible();
    await expect(page.getByTestId("weight-source-badge")).toContainText("Adaptive");
    await expect(page.getByTestId("candidate-row-1")).toContainText(manifest.users.candFit.fullName);
    await page.getByTestId("technical-details-toggle").click();
    await expect(page.getByTestId("technical-weight-version")).toContainText(`adaptive:${proposal1Id}`);
    await page.getByTestId("weight-source-badge").evaluate((el) => el.scrollIntoView({ block: "start" }));
    screenshots.push(
      await captureWithUatBanner(
        page,
        "05-recommendation-after-activation.png",
        "Live Task Recommendation AFTER Activation (Same Live Fixture · Adaptive · #1 Specialist High Fit)",
      ),
    );
    assertions.afterActivation = {
      taskId: manifest.scopes.improvement.compareTaskId,
      weightSource: "ADAPTIVE",
      weightVersion: `adaptive:${proposal1Id}`,
      top1Candidate: manifest.users.candFit.fullName,
    };

    // 6. Rollback to baseline restores baseline ranking on the exact same live candidate-state fixture
    await setBrowserSession(page, adminJwt);
    await page.goto("/admin/adaptive");
    await page.getByTestId("adaptive-project-filter").fill(String(manifest.scopes.improvement.projectId));
    await page.getByTestId("adaptive-manager-filter").fill(String(manifest.scopes.improvement.managerId));
    await page.getByTestId("adaptive-mode-filter").selectOption("BALANCED");
    await page.getByTestId(`select-proposal-btn-${proposal1Id}`).click();
    await page.getByTestId("adaptive-rollback-reason-input").fill("UAT verify rollback restores baseline");
    await page.getByTestId("adaptive-rollback-btn").click();
    await page.getByTestId("adaptive-rollback-confirm-btn").click();
    await expect(page.getByTestId("adaptive-scope-summary")).toContainText("baseline-v1");

    await setBrowserSession(page, pm1Jwt);
    await page.goto(taskUrl);
    await page.getByTestId("task-recommend-assignee-btn").click();
    await expect(page.getByTestId("weight-source-badge")).toContainText("Baseline");
    await expect(page.getByTestId("candidate-row-1")).toContainText(manifest.users.candLight.fullName);
    await page.getByTestId("recommendation-card").scrollIntoViewIfNeeded();
    screenshots.push(
      await captureWithUatBanner(
        page,
        "06-rollback-restores-baseline.png",
        "After Rollback to Baseline (Same Live Fixture · Baseline · #1 Generalist Restored)",
      ),
    );
    assertions.afterRollback = {
      taskId: manifest.scopes.improvement.compareTaskId,
      weightSource: "BASELINE",
      top1Candidate: manifest.users.candLight.fullName,
    };

    // 7. Re-activate proposal, then reopen a validation task -> immediate invalidation & baseline fallback
    const postRbListRes = await fetch(
      `${BACKEND_URL}/api/v1/admin/ai/adaptive/proposals?projectId=${manifest.scopes.improvement.projectId}&managerId=${manifest.scopes.improvement.managerId}&mode=BALANCED`,
      { headers: { Authorization: `Bearer ${adminJwt}` } },
    );
    const postRbList = (await postRbListRes.json()) as { data: { scope: { scopeRevision: number } } };
    const reactivateRes = await fetch(`${BACKEND_URL}/api/v1/admin/ai/adaptive/scopes/rollback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminJwt}` },
      body: JSON.stringify({
        projectId: manifest.scopes.improvement.projectId,
        managerId: manifest.scopes.improvement.managerId,
        mode: "BALANCED",
        targetProposalId: proposal1Id,
        expectedScopeRevision: postRbList.data.scope.scopeRevision,
        idempotencyKey: crypto.randomUUID(),
        reason: "Re-activate prior validated proposal before reopen invalidation check",
      }),
    });
    expect(reactivateRes.status).toBe(200);

    // Reopen one validation task via real workflow API as independent reviewer
    const valTaskRes = await fetch(
      `${BACKEND_URL}/api/v1/tasks/${manifest.scopes.improvement.reopenValidationTaskId}`,
      { headers: { Authorization: `Bearer ${reviewer1Jwt}` } },
    );
    const valTaskJson = (await valTaskRes.json()) as { data: { task: { version: number } } };
    const reopenRes = await fetch(
      `${BACKEND_URL}/api/v1/tasks/${manifest.scopes.improvement.reopenValidationTaskId}/workflow/reopen`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${reviewer1Jwt}` },
        body: JSON.stringify({
          expectedTaskVersion: valTaskJson.data.task.version,
          requestId: crypto.randomUUID(),
          reason: "UAT reopen to verify immediate proposal invalidation",
        }),
      },
    );
    expect(reopenRes.status).toBe(200);

    // Verify immediate baseline fallback on live API recommendation
    const postReopenRecRes = await fetch(`${BACKEND_URL}/api/v1/ai/auto-assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${pm1Jwt}` },
      body: JSON.stringify({
        projectId: manifest.scopes.improvement.projectId,
        taskId: manifest.scopes.improvement.compareTaskId,
        requiredSkills: ["Java"],
        taskDifficulty: 5,
      }),
    });
    const postReopenRec = (await postReopenRecRes.json()) as {
      data: { weightSource: string; weightVersion: string; candidates: Array<{ displayName: string }> };
    };
    expect(postReopenRec.data.weightSource).toBe("BASELINE");
    expect(postReopenRec.data.candidates[0].displayName).toBe(manifest.users.candLight.fullName);

    // Capture INVALIDATED UI state in Admin Adaptive page
    await setBrowserSession(page, adminJwt);
    await page.goto("/admin/adaptive");
    await page.getByTestId("adaptive-project-filter").fill(String(manifest.scopes.improvement.projectId));
    await page.getByTestId("adaptive-manager-filter").fill(String(manifest.scopes.improvement.managerId));
    await page.getByTestId("adaptive-mode-filter").selectOption("BALANCED");
    await page.getByTestId(`select-proposal-btn-${proposal1Id}`).click();
    await expect(page.getByTestId("detail-status-badge")).toHaveText("Invalidated");
    await expect(page.getByTestId("detail-invalidation-banner")).toBeVisible();
    screenshots.push(
      await captureWithUatBanner(
        page,
        "07-reopen-invalidation.png",
        "After Reopening Reviewed Task: Proposal Immediately INVALIDATED & Scope Reverted to Baseline",
      ),
    );
    assertions.afterReopenInvalidation = {
      reopenedTaskId: manifest.scopes.improvement.reopenValidationTaskId,
      proposalStatus: "INVALIDATED",
      runtimeWeightSource: postReopenRec.data.weightSource,
      runtimeTop1Candidate: postReopenRec.data.candidates[0].displayName,
    };
    assertions.screenshots = screenshots;

    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    fs.writeFileSync(path.join(EVIDENCE_DIR, "api-assertions.json"), JSON.stringify(assertions, null, 2), "utf-8");
  });
});

