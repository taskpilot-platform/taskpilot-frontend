import { test, expect } from "./helpers/isolated-test";
import type { Page } from "@playwright/test";

function makeJwt(sub: string, expOffsetSec: number, roleClaim?: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({
      sub,
      ...(roleClaim ? { role: roleClaim } : {}),
      exp: Math.floor(Date.now() / 1000) + expOffsetSec,
    }),
  ).toString("base64url");
  return `${header}.${body}.mock_sig`;
}

async function setupCommentScrollMocks(page: Page) {
  const token = makeJwt("1", 900, "USER");
  await page.addInitScript(
    ({ access }) => {
      localStorage.setItem("i18nextLng", "en");
      localStorage.setItem("taskpilot_access_token", access);
      localStorage.setItem("taskpilot_refresh_token", "11111111-1111-4111-8111-111111111111");
      localStorage.setItem("userRole", "USER");
      localStorage.setItem("navContext", "WORKSPACE");
    },
    { access: token },
  );

  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
    const ok = (data: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: 200, message: "OK", data }),
      });

    if (url.includes("/stream")) {
      return route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: ": ok\n\n",
      });
    }
    if (url.includes("/users/me")) {
      return ok({ id: 1, fullName: "Lê Minh", email: "minh@taskpilot.test", role: "USER", status: "ACTIVE" });
    }
    if (url.includes("/notifications/my/unread-count")) {
      return ok({ count: 0 });
    }
    if (url.includes("/projects/my")) {
      return ok({
        content: [{ id: 10, name: "TaskPilot", description: "Core workspace", status: "ACTIVE" }],
        totalElements: 1,
        totalPages: 1,
        number: 0,
      });
    }
    if (url.includes("/projects/10/members")) {
      return ok([
        { userId: 1, role: "MANAGER", fullName: "Lê Minh", email: "minh@taskpilot.test" },
        { userId: 2, role: "MEMBER", fullName: "Diana Tester", email: "diana@taskpilot.test" },
      ]);
    }
    if (url.includes("/projects/10/labels")) {
      return ok([]);
    }
    if (url.includes("/projects/10/sprints")) {
      return ok([]);
    }
    if (url.includes("/projects/10")) {
      return ok({
        id: 10,
        name: "TaskPilot",
        description: "Core workspace",
        status: "ACTIVE",
        timezoneId: "Asia/Ho_Chi_Minh",
      });
    }
    if (url.match(/\/api\/v1\/comments(\?|$)/)) {
      return ok({
        content: Array.from({ length: 16 }, (_, i) => ({
          id: i + 1,
          taskId: 101,
          taskTitle: "Verify Google & GitHub OAuth2 on Netlify Prod",
          projectId: 10,
          projectName: "TaskPilot",
          parentCommentId: null,
          author: { id: 2, fullName: "Diana Tester", avatarUrl: null },
          content: `Comment #${i + 1}: verifying comment focus and single scroll container.`,
          mentions: [{ id: 1, fullName: "Lê Minh", avatarUrl: null }],
          deleted: false,
          deletedAt: null,
          createdAt: "2026-12-03T10:04:37Z",
          updatedAt: "2026-12-03T10:04:37Z",
        })),
        totalElements: 16,
        totalPages: 1,
        number: 0,
      });
    }
    if (url.includes("/tasks/101/workflow")) {
      return ok({
        taskId: 101,
        projectId: 10,
        taskVersion: 3,
        assignmentVersion: 1,
        criteriaRevision: 1,
        dueCommitmentRevision: 1,
        status: "IN_PROGRESS",
        legacyReviewMissingSubmission: false,
        otherActiveManagersExist: false,
        canSubmit: true,
        canWithdraw: false,
        canReview: false,
        canSelfAttest: false,
        canReopen: false,
        canSupersede: false,
        canRecoverLegacyReview: false,
        rubricVersion: "v1",
        rubric: [],
        submissions: [],
        reviews: [],
        evaluations: [],
        deadlineRevisions: [],
      });
    }
    if (url.includes("/tasks/101/comments")) {
      return ok(
        Array.from({ length: 12 }, (_, i) => ({
          id: i + 1,
          taskId: 101,
          parentCommentId: null,
          author: { id: i % 2 === 0 ? 2 : 1, fullName: i % 2 === 0 ? "Diana Tester" : "Lê Minh", avatarUrl: null },
          content: `Comment #${i + 1}: @Lê Minh tested login Google & GitHub on Netlify prod with clean layout!`,
          mentions: [{ id: 1, fullName: "Lê Minh", avatarUrl: null }],
          deleted: false,
          deletedAt: null,
          createdAt: "2026-12-03T10:04:37Z",
          updatedAt: "2026-12-03T10:04:37Z",
        })),
      );
    }
    if (url.includes("/tasks/101")) {
      return ok({
        task: {
          id: 101,
          projectId: 10,
          title: "Verify Google & GitHub OAuth2 on Netlify Prod",
          description: "Detailed verification checklist line.\n".repeat(24),
          status: "IN_PROGRESS",
          priority: "HIGH",
          reporterId: 1,
          assigneeId: 1,
          version: 3,
          labels: [],
        },
        assignee: { id: 1, fullName: "Lê Minh", email: "minh@taskpilot.test", avatarUrl: null },
        reporter: { id: 1, fullName: "Lê Minh", email: "minh@taskpilot.test", avatarUrl: null },
        subtasks: [],
        requiredSkills: [],
      });
    }
    return ok({});
  });
}

async function assertSingleMainScrollContainer(page: Page) {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const aside = document.querySelector("aside");
    const asideRect = aside ? aside.getBoundingClientRect() : null;
    const main = document.querySelector("main");
    const mainScrollableContainers: Array<{ tag: string; cls: string; scrollH: number; clientH: number }> = [];

    for (const el of document.querySelectorAll("main, main *")) {
      const cs = window.getComputedStyle(el);
      if (
        (cs.overflowY === "auto" || cs.overflowY === "scroll") &&
        el.scrollHeight > el.clientHeight + 1
      ) {
        mainScrollableContainers.push({
          tag: el.tagName,
          cls: String(el.className || "").slice(0, 80),
          scrollH: el.scrollHeight,
          clientH: el.clientHeight,
        });
      }
    }

    const escapedSrOnly: Array<{ text: string; offsetParentTag: string; bottom: number }> = [];
    for (const el of document.querySelectorAll("main .sr-only")) {
      const htmlEl = el as HTMLElement;
      const offsetParentTag = htmlEl.offsetParent?.tagName ?? "NULL";
      if (offsetParentTag === "BODY" || offsetParentTag === "HTML") {
        escapedSrOnly.push({
          text: (htmlEl.textContent || "").trim(),
          offsetParentTag,
          bottom: Math.round(htmlEl.getBoundingClientRect().bottom),
        });
      }
    }

    return {
      innerHeight: window.innerHeight,
      docScrollHeight: doc.scrollHeight,
      windowScrollY: window.scrollY,
      asideTop: asideRect ? Math.round(asideRect.top) : null,
      asideBottom: asideRect ? Math.round(asideRect.bottom) : null,
      mainScrollTop: main ? main.scrollTop : null,
      mainScrollableContainers,
      escapedSrOnly,
    };
  });

  // Document itself must never overflow vertically when inside MainLayout (no outer browser scrollbar)
  expect(metrics.docScrollHeight).toBeLessThanOrEqual(metrics.innerHeight);
  expect(metrics.windowScrollY).toBe(0);

  // No sr-only inside <main> may escape its containing block to BODY/HTML
  expect(metrics.escapedSrOnly).toEqual([]);

  // On desktop viewports, sidebar must stay flush with viewport top & bottom (never pushed off-screen)
  if (metrics.asideTop !== null && metrics.asideBottom !== null && metrics.asideBottom > 0) {
    expect(metrics.asideTop).toBe(0);
    expect(metrics.asideBottom).toBe(metrics.innerHeight);
  }

  return metrics;
}

test.describe("Single-Scroll Layout & Containing-Block Guards", () => {
  test("task detail with focused comment has only ONE vertical scrollbar and no sr-only overflow across desktop and short laptop viewports", async ({
    page,
  }) => {
    await setupCommentScrollMocks(page);
    await page.setViewportSize({ width: 1917, height: 890 });

    await page.goto("/projects/10/tasks/101?commentId=10", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Comment #10:")).toBeVisible();
    await page.waitForTimeout(350);

    const desktopMetrics = await assertSingleMainScrollContainer(page);
    expect(desktopMetrics.mainScrollableContainers.map((c) => c.tag)).toEqual(["MAIN"]);
    expect(desktopMetrics.mainScrollTop).toBeGreaterThan(0);

    // Shorter laptop viewport (where sidebar could otherwise clip or outer scroll could appear)
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.waitForTimeout(250);
    const laptopMetrics = await assertSingleMainScrollContainer(page);
    expect(laptopMetrics.mainScrollableContainers.map((c) => c.tag)).toEqual(["MAIN"]);
  });

  test("navigating from scrolled /comments into a focused task comment preserves single scroll and pinned sidebar", async ({
    page,
  }) => {
    await setupCommentScrollMocks(page);
    await page.setViewportSize({ width: 1440, height: 860 });

    await page.goto("/comments", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Comment #10:")).toBeVisible();

    // Scroll /comments main container before clicking a comment link
    await page.evaluate(() => {
      const main = document.querySelector("main");
      if (main) main.scrollTop = 700;
    });

    await page.getByText("Comment #10:").click();
    await expect(page).toHaveURL(/\/projects\/10\/tasks\/101\?commentId=10/);
    await expect(page.getByText("Verify Google & GitHub OAuth2 on Netlify Prod")).toBeVisible();
    await page.waitForTimeout(350);

    const metrics = await assertSingleMainScrollContainer(page);
    expect(metrics.mainScrollableContainers.map((c) => c.tag)).toEqual(["MAIN"]);
    expect(metrics.mainScrollTop).toBeGreaterThan(0);
  });

  test("mobile task detail and project settings maintain single scroll container without html overflow", async ({
    page,
  }) => {
    await setupCommentScrollMocks(page);

    // Mobile viewport on task detail
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/projects/10/tasks/101?commentId=10", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Comment #10:")).toBeVisible();
    await page.waitForTimeout(300);
    const mobileMetrics = await assertSingleMainScrollContainer(page);
    expect(mobileMetrics.mainScrollableContainers.map((c) => c.tag)).toEqual(["MAIN"]);

    // Project settings on desktop must not have nested page-level scrollbars
    await page.setViewportSize({ width: 1440, height: 860 });
    await page.goto("/projects/10/settings", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: /settings/i })).toBeVisible();
    await page.waitForTimeout(200);
    const settingsMetrics = await assertSingleMainScrollContainer(page);
    expect(settingsMetrics.mainScrollableContainers.every((c) => c.tag === "MAIN")).toBe(true);
  });
});
