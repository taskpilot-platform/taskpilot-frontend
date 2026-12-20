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
});
