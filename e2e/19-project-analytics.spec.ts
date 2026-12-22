import { test, expect } from "./helpers/isolated-test";
import { setupWorkspaceMocks, DEFAULT_MOCK_USER } from "./helpers/mock-setup";

test.describe("P10.1 Project Analytics (Isolated Chromium)", () => {
  test("renders burndown, velocity, and workload charts with partial gaps, corrections, and unassigned tasks", async ({
    page,
  }) => {
    await setupWorkspaceMocks(page, {
      language: "en",
      user: DEFAULT_MOCK_USER,
      isManager: true,
    });

    await page.route("**/v1/projects/100/sprints", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: 200,
          message: "OK",
          data: [
            {
              id: 201,
              projectId: 100,
              name: "Sprint Active",
              goal: "Ship analytics",
              status: "ACTIVE",
              startDate: "2026-12-16",
              endDate: "2026-12-20",
              version: 1,
            },
            {
              id: 202,
              projectId: 100,
              name: "Sprint 1",
              goal: "Foundation",
              status: "COMPLETED",
              startDate: "2026-12-01",
              endDate: "2026-12-14",
              version: 2,
              completedAt: "2026-12-14T18:00:00Z",
            },
          ],
        }),
      });
    });

    await page.route("**/v1/projects/100/analytics/burndown**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: 200,
          message: "OK",
          data: {
            projectId: 100,
            sprintId: 201,
            unit: "TASK_COUNT",
            zone: "Asia/Ho_Chi_Minh",
            from: "2026-12-16",
            to: "2026-12-19",
            coverage: {
              status: "PARTIAL",
              availableSince: "2026-12-17T00:00:00Z",
              source: "TASK_ANALYTICS_HISTORY",
              gaps: ["No history recorded for 2026-12-16"],
            },
            days: [
              {
                date: "2026-12-16",
                scopeTasks: null,
                remainingTasks: null,
                acceptedDoneTasks: null,
                legacyDoneTasks: null,
                selfAttestedDoneTasks: null,
              },
              {
                date: "2026-12-17",
                scopeTasks: 4,
                remainingTasks: 3,
                acceptedDoneTasks: 1,
                legacyDoneTasks: 1,
                selfAttestedDoneTasks: 0,
              },
              {
                date: "2026-12-18",
                scopeTasks: 5,
                remainingTasks: 2,
                acceptedDoneTasks: 3,
                legacyDoneTasks: 0,
                selfAttestedDoneTasks: 1,
              },
              {
                date: "2026-12-19",
                scopeTasks: 5,
                remainingTasks: 1,
                acceptedDoneTasks: 4,
                legacyDoneTasks: 0,
                selfAttestedDoneTasks: 1,
              },
            ],
          },
        }),
      });
    });

    await page.route("**/v1/projects/100/analytics/velocity**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: 200,
          message: "OK",
          data: {
            projectId: 100,
            unit: "TASK_COUNT",
            zone: "Asia/Ho_Chi_Minh",
            coverage: {
              status: "PARTIAL",
              availableSince: "2026-12-14T18:00:00Z",
              source: "SPRINT_CLOSURE_SNAPSHOTS",
              gaps: ["Missing closure snapshot for sprint 200 (Legacy)"],
            },
            sprints: [
              {
                sprintId: 200,
                sprintName: "Legacy",
                closedAt: "2026-11-30T18:00:00Z",
                acceptedDoneTasks: null,
                legacyDoneTasks: null,
                selfAttestedDoneTasks: null,
                totalTasksAtClose: null,
                carriedOverTotal: null,
                coverageStatus: "MISSING_SNAPSHOT",
                corrections: [],
              },
              {
                sprintId: 202,
                sprintName: "Sprint 1",
                closedAt: "2026-12-14T18:00:00Z",
                acceptedDoneTasks: 3,
                legacyDoneTasks: 1,
                selfAttestedDoneTasks: 1,
                totalTasksAtClose: 6,
                carriedOverTotal: 1,
                coverageStatus: "COMPLETE",
                corrections: [
                  {
                    id: 10,
                    taskId: 55,
                    correctionType: "AUDITED_CORRECTION",
                    reason: "QA regression",
                    occurredAt: "2026-12-15T10:00:00Z",
                    actorUserId: 1,
                  },
                ],
              },
            ],
          },
        }),
      });
    });

    await page.route("**/v1/projects/100/analytics/workload", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: 200,
          message: "OK",
          data: {
            projectId: 100,
            asOf: "2026-12-20T12:00:00Z",
            source: "CURRENT_TASK_STATE",
            note: "Operational current task load only; not a measure of personnel quality.",
            unassignedOpenTasks: 2,
            unassignedOverdueTasks: 1,
            members: [
              {
                memberId: 1,
                fullName: "Alex Rivera",
                openTasks: 4,
                overdueTasks: 1,
                activeWorkloadScore: 36,
              },
              {
                memberId: 2,
                fullName: "Sarah Connor",
                openTasks: 2,
                overdueTasks: 0,
                activeWorkloadScore: 18,
              },
            ],
          },
        }),
      });
    });

    await page.goto("/projects/100/analytics");
    await expect(page.getByTestId("project-analytics-tab")).toBeVisible();
    await expect(page.getByTestId("burndown-svg")).toBeVisible();
    await expect(page.getByTestId("velocity-svg")).toBeVisible();
    await expect(page.getByTestId("workload-svg")).toBeVisible();

    await expect(page.getByTestId("burndown-row-2026-12-16")).toContainText("—");
    await expect(page.getByTestId("velocity-row-202")).toContainText("AUDITED_CORRECTION");
    await expect(page.getByTestId("workload-row-1")).toContainText("Alex Rivera");
    await expect(page.getByText(/2 unassigned open/i)).toBeVisible();
    await expect(page.getByText(/not a measure of personnel quality/i)).toBeVisible();
  });

  for (const mode of ["late-success", "late-failure"] as const) {
    test(`ignores project A ${mode} response after SPA navigation to project B`, async ({
      page,
    }) => {
      await setupWorkspaceMocks(page, {
        language: "en",
        user: DEFAULT_MOCK_USER,
        isManager: true,
      });

      let releaseA!: () => void;
      let markHeldA!: () => void;
      const requestedA = new Promise<void>((resolve) => {
        markHeldA = resolve;
      });
      const blockedA = new Promise<void>((resolve) => {
        releaseA = resolve;
      });

      const reply = (route: Parameters<Parameters<typeof page.route>[1]>[0], data: unknown) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: 200, message: "OK", data }),
        });

      await page.route(/\/v1\/projects\/(100|200)(?:\/[^?]*)?(?:\?.*)?$/, async (route) => {
        const match = new URL(route.request().url()).pathname.match(/\/v1\/projects\/(100|200)(.*)/);
        if (!match) return route.continue();
        const projectId = Number(match[1]);
        const path = match[2];
        const sprintId = projectId + 1;

        if (path === "") {
          return reply(route, {
            id: projectId,
            name: `Review Project ${projectId}`,
            status: "ACTIVE",
            timezoneId: "Asia/Ho_Chi_Minh",
            workflowMode: "SCRUM",
            heuristicMode: "BALANCED",
          });
        }
        if (path === "/sprints") {
          if (projectId === 100) {
            markHeldA();
            await blockedA;
            if (mode === "late-failure") {
              return route.fulfill({
                status: 500,
                contentType: "application/json",
                body: JSON.stringify({ status: 500, message: "STALE_PROJECT_100_FAILURE" }),
              });
            }
          }
          return reply(route, [
            {
              id: sprintId,
              projectId,
              name: `Sprint ${projectId}`,
              status: "ACTIVE",
              version: 1,
              startDate: "2026-12-20",
              endDate: "2026-12-24",
            },
          ]);
        }
        if (path === "/members") {
          return reply(route, [{ userId: 1, fullName: "Alex Rivera", role: "MANAGER" }]);
        }
        if (path === "/summary") {
          return reply(route, {
            totalTasks: 1,
            todoTasks: 1,
            inProgressTasks: 0,
            doneTasks: 0,
            reviewTasks: 0,
            completionRate: 0,
          });
        }
        if (path === "/analytics/burndown") {
          return reply(route, {
            projectId,
            sprintId,
            unit: "TASK_COUNT",
            zone: "Asia/Ho_Chi_Minh",
            from: "2026-12-20",
            to: "2026-12-22",
            coverage: {
              status: "COMPLETE",
              availableSince: "2026-12-20T00:00:00Z",
              source: "TASK_ANALYTICS_HISTORY",
              gaps: [],
            },
            days: [
              {
                date: "2026-12-20",
                scopeTasks: 1,
                remainingTasks: 1,
                acceptedDoneTasks: 0,
                legacyDoneTasks: 0,
                selfAttestedDoneTasks: 0,
              },
              {
                date: "2026-12-22",
                scopeTasks: 1,
                remainingTasks: 1,
                acceptedDoneTasks: 0,
                legacyDoneTasks: 0,
                selfAttestedDoneTasks: 0,
              },
            ],
          });
        }
        if (path === "/analytics/velocity") {
          return reply(route, {
            projectId,
            unit: "TASK_COUNT",
            zone: "Asia/Ho_Chi_Minh",
            coverage: {
              status: "NO_HISTORY",
              availableSince: null,
              source: "SPRINT_CLOSURE_SNAPSHOTS",
              gaps: ["NO_CLOSED_SPRINTS"],
            },
            sprints: [],
          });
        }
        if (path === "/analytics/workload") {
          return reply(route, {
            projectId,
            asOf: "2026-12-22T02:00:00Z",
            source: "CURRENT_TASK_STATE",
            note: "Test fixture",
            unassignedOpenTasks: 1,
            unassignedOverdueTasks: 0,
            members: [],
          });
        }
        return reply(route, []);
      });

      await page.goto("/projects/100/analytics");
      await requestedA;
      await page.evaluate(() => {
        window.history.pushState(null, "", "/projects/200/analytics");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      await expect(page.getByRole("heading", { name: "Review Project 200", exact: true })).toBeVisible();
      await expect(page.getByTestId("burndown-svg")).toBeVisible();

      const staleResponse = page.waitForResponse(
        (res) => new URL(res.url()).pathname.endsWith("/v1/projects/100/sprints"),
      );
      releaseA();
      await staleResponse;
      await page.waitForTimeout(150);

      expect(new URL(page.url()).pathname).toBe("/projects/200/analytics");
      await expect(page.getByRole("heading", { name: "Review Project 200", exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Review Project 100", exact: true })).toHaveCount(0);
      await expect(page.getByTestId("burndown-svg")).toBeVisible();
      await expect(page.getByText("STALE_PROJECT_100_FAILURE")).toHaveCount(0);
    });
  }

  for (const mode of ["late-success", "late-failure"] as const) {
    test(`ignores stale create-task ${mode} continuation after SPA navigation to project B`, async ({
      page,
    }) => {
      await setupWorkspaceMocks(page, {
        language: "en",
        user: DEFAULT_MOCK_USER,
        isManager: true,
      });

      let releaseCreateA!: () => void;
      let markCreateHeldA!: () => void;
      const createRequestedA = new Promise<void>((resolve) => {
        markCreateHeldA = resolve;
      });
      const createBlockedA = new Promise<void>((resolve) => {
        releaseCreateA = resolve;
      });

      const reply = (route: Parameters<Parameters<typeof page.route>[1]>[0], data: unknown) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: 200, message: "OK", data }),
        });

      await page.route(/\/v1\/projects\/(100|200)(?:\/[^?]*)?(?:\?.*)?$/, async (route) => {
        const match = new URL(route.request().url()).pathname.match(/\/v1\/projects\/(100|200)(.*)/);
        if (!match) return route.continue();
        const projectId = Number(match[1]);
        const path = match[2];
        const sprintId = projectId + 1;

        if (path === "") {
          return reply(route, {
            id: projectId,
            name: `Review Project ${projectId}`,
            status: "ACTIVE",
            timezoneId: "Asia/Ho_Chi_Minh",
            workflowMode: "SCRUM",
            heuristicMode: "BALANCED",
          });
        }
        if (path === "/sprints") {
          return reply(route, [
            {
              id: sprintId,
              projectId,
              name: `Sprint ${projectId}`,
              status: "ACTIVE",
              version: 1,
              startDate: "2026-12-20",
              endDate: "2026-12-24",
            },
          ]);
        }
        if (path === "/members") {
          return reply(route, [{ userId: 1, fullName: "Alex Rivera", role: "MANAGER" }]);
        }
        if (path === "/summary") {
          return reply(route, {
            totalTasks: 1,
            todoTasks: 1,
            inProgressTasks: 0,
            doneTasks: 0,
            reviewTasks: 0,
            completionRate: 0,
          });
        }
        if (path === "/analytics/burndown") {
          return reply(route, {
            projectId,
            sprintId,
            unit: "TASK_COUNT",
            zone: "Asia/Ho_Chi_Minh",
            from: "2026-12-20",
            to: "2026-12-22",
            coverage: {
              status: "COMPLETE",
              availableSince: "2026-12-20T00:00:00Z",
              source: "TASK_ANALYTICS_HISTORY",
              gaps: [],
            },
            days: [
              {
                date: "2026-12-20",
                scopeTasks: 1,
                remainingTasks: 1,
                acceptedDoneTasks: 0,
                legacyDoneTasks: 0,
                selfAttestedDoneTasks: 0,
              },
              {
                date: "2026-12-22",
                scopeTasks: 1,
                remainingTasks: 1,
                acceptedDoneTasks: 0,
                legacyDoneTasks: 0,
                selfAttestedDoneTasks: 0,
              },
            ],
          });
        }
        if (path === "/analytics/velocity") {
          return reply(route, {
            projectId,
            unit: "TASK_COUNT",
            zone: "Asia/Ho_Chi_Minh",
            coverage: {
              status: "NO_HISTORY",
              availableSince: null,
              source: "SPRINT_CLOSURE_SNAPSHOTS",
              gaps: ["NO_CLOSED_SPRINTS"],
            },
            sprints: [],
          });
        }
        if (path === "/analytics/workload") {
          return reply(route, {
            projectId,
            asOf: "2026-12-22T02:00:00Z",
            source: "CURRENT_TASK_STATE",
            note: "Test fixture",
            unassignedOpenTasks: 1,
            unassignedOverdueTasks: 0,
            members: [],
          });
        }
        return reply(route, []);
      });

      await page.route(/\/v1\/tasks(?:\?.*)?$/, async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        markCreateHeldA();
        await createBlockedA;
        if (mode === "late-failure") {
          return route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ status: 500, message: "STALE_CREATE_100_FAILURE" }),
          });
        }
        return reply(route, {
          id: 999,
          projectId: 100,
          title: "Late create regression",
          status: "TODO",
          priority: "MEDIUM",
          version: 0,
        });
      });

      await page.goto("/projects/100/analytics");
      await expect(page.getByRole("heading", { name: "Review Project 100", exact: true })).toBeVisible();
      await expect(page.getByTestId("burndown-svg")).toBeVisible();

      await page.getByRole("button", { name: "Create Task", exact: true }).click();
      await page.getByRole("textbox", { name: "Title", exact: true }).fill("Late create regression");
      await page.getByRole("button", { name: "Create", exact: true }).click();
      await createRequestedA;

      await page.keyboard.press("Escape");
      await page.evaluate(() => {
        window.history.pushState(null, "", "/projects/200/analytics");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      await expect(page.getByRole("heading", { name: "Review Project 200", exact: true })).toBeVisible();
      await expect(page.getByTestId("burndown-svg")).toBeVisible();

      const createResponse = page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname.endsWith("/v1/tasks"),
      );
      releaseCreateA();
      await createResponse;
      await page.waitForTimeout(200);

      expect(new URL(page.url()).pathname).toBe("/projects/200/analytics");
      await expect(page.getByRole("heading", { name: "Review Project 200", exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Review Project 100", exact: true })).toHaveCount(0);
      await expect(page.getByTestId("burndown-svg")).toBeVisible();
      await expect(page.getByText("Task created successfully")).toHaveCount(0);
      await expect(page.getByText("STALE_CREATE_100_FAILURE")).toHaveCount(0);
      await expect(page.locator(".Toastify__toast")).toHaveCount(0);
    });
  }
});
