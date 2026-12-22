import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "i18next";
import { AxiosError, AxiosHeaders } from "axios";
import { ProjectAnalyticsTab } from "@/components/analytics/ProjectAnalyticsTab";
import { analyticsService } from "@/services/analytics.service";
import type { BurndownResponse, VelocityResponse, WorkloadResponse } from "@/types/analytics";
import type { SprintDto } from "@/types/sprint";

const makeSprints = (projectId: number): SprintDto[] => [
  {
    id: projectId * 10 + 1,
    projectId,
    name: `Sprint Active ${projectId}`,
    goal: "Deliver analytics",
    status: "ACTIVE",
    startDate: "2026-12-16",
    endDate: "2026-12-20",
  },
  {
    id: projectId * 10 + 2,
    projectId,
    name: `Sprint Closed ${projectId}`,
    goal: "Previous work",
    status: "COMPLETED",
    startDate: "2026-12-01",
    endDate: "2026-12-14",
  },
];

const makeBurndown = (overrides?: Partial<BurndownResponse>): BurndownResponse => ({
  projectId: 1,
  sprintId: 11,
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
      scopeTasks: 5,
      remainingTasks: 4,
      acceptedDoneTasks: 1,
      legacyDoneTasks: 1,
      selfAttestedDoneTasks: 0,
    },
    {
      date: "2026-12-18",
      scopeTasks: 6,
      remainingTasks: 3,
      acceptedDoneTasks: 3,
      legacyDoneTasks: 1,
      selfAttestedDoneTasks: 1,
    },
    {
      date: "2026-12-19",
      scopeTasks: 6,
      remainingTasks: 2,
      acceptedDoneTasks: 4,
      legacyDoneTasks: 0,
      selfAttestedDoneTasks: 1,
    },
  ],
  ...overrides,
});

const makeVelocity = (overrides?: Partial<VelocityResponse>): VelocityResponse => ({
  projectId: 1,
  unit: "TASK_COUNT",
  zone: "Asia/Ho_Chi_Minh",
  coverage: {
    status: "PARTIAL",
    availableSince: "2026-12-01T10:00:00Z",
    source: "SPRINT_CLOSURE_SNAPSHOTS",
    gaps: ["Missing closure snapshot for sprint 9 (Legacy Sprint)"],
  },
  sprints: [
    {
      sprintId: 9,
      sprintName: "Legacy Sprint",
      closedAt: "2026-11-15T10:00:00Z",
      acceptedDoneTasks: null,
      legacyDoneTasks: null,
      selfAttestedDoneTasks: null,
      totalTasksAtClose: null,
      carriedOverTotal: null,
      coverageStatus: "MISSING_SNAPSHOT",
      corrections: [],
    },
    {
      sprintId: 10,
      sprintName: "Sprint 10",
      closedAt: "2026-12-01T10:00:00Z",
      acceptedDoneTasks: 4,
      legacyDoneTasks: 2,
      selfAttestedDoneTasks: 1,
      totalTasksAtClose: 9,
      carriedOverTotal: 2,
      coverageStatus: "COMPLETE",
      corrections: [
        {
          id: 501,
          taskId: 88,
          correctionType: "AUDITED_CORRECTION",
          reason: "Regression in QA",
          occurredAt: "2026-12-02T09:00:00Z",
          actorUserId: 2,
        },
      ],
    },
  ],
  ...overrides,
});

const makeWorkload = (overrides?: Partial<WorkloadResponse>): WorkloadResponse => ({
  projectId: 1,
  asOf: "2026-12-20T12:00:00Z",
  source: "CURRENT_TASK_STATE",
  note: "Operational current task load only; not a measure of personnel quality.",
  unassignedOpenTasks: 2,
  unassignedOverdueTasks: 1,
  members: [
    {
      memberId: 2,
      fullName: "An Nguyen",
      openTasks: 5,
      overdueTasks: 1,
      activeWorkloadScore: 42,
    },
    {
      memberId: 3,
      fullName: "Minh Tran",
      openTasks: 2,
      overdueTasks: 0,
      activeWorkloadScore: 18,
    },
  ],
  ...overrides,
});

describe("ProjectAnalyticsTab", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    vi.restoreAllMocks();
  });

  it("renders real burndown, velocity, and workload charts with null gaps, provenance, and no false claims", async () => {
    vi.spyOn(analyticsService, "getBurndown").mockResolvedValue({
      status: 200,
      message: "OK",
      data: makeBurndown(),
    });
    vi.spyOn(analyticsService, "getVelocity").mockResolvedValue({
      status: 200,
      message: "OK",
      data: makeVelocity(),
    });
    vi.spyOn(analyticsService, "getWorkload").mockResolvedValue({
      status: 200,
      message: "OK",
      data: makeWorkload(),
    });

    render(
      <ProjectAnalyticsTab
        projectId={1}
        sprints={makeSprints(1)}
        projectTimezoneId="Asia/Ho_Chi_Minh"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("burndown-svg")).toBeInTheDocument();
      expect(screen.getByTestId("velocity-svg")).toBeInTheDocument();
      expect(screen.getByTestId("workload-svg")).toBeInTheDocument();
    });

    expect(screen.getAllByText(/TASK_COUNT/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Asia\/Ho_Chi_Minh/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/PARTIAL/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/No history recorded for 2026-12-16/)).toBeInTheDocument();
    expect(screen.getAllByText(/Sprint 10/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Legacy Sprint/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/AUDITED_CORRECTION/)).toBeInTheDocument();
    expect(screen.getAllByText(/An Nguyen/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Minh Tran/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/2 unassigned open/i)).toBeInTheDocument();
    expect(screen.getByText(/not a measure of personnel quality/i)).toBeInTheDocument();

    // Missing day (2026-12-16) must show em-dash ("—"), never fabricated zero.
    const missingRow = screen.getByTestId("burndown-row-2026-12-16");
    expect(missingRow).toHaveTextContent("—");
    expect(missingRow).not.toHaveTextContent(/\b0\b/);

    // Must not fabricate story points or productivity claims.
    expect(document.body.textContent).not.toMatch(/story points/i);
    expect(document.body.textContent).not.toMatch(/productivity ranking/i);

    // Accessible SVG descriptions present
    expect(screen.getByTestId("burndown-svg")).toHaveAttribute("role", "img");
    expect(screen.getByTestId("velocity-svg")).toHaveAttribute("role", "img");
    expect(screen.getByTestId("workload-svg")).toHaveAttribute("role", "img");
  });

  it("ignores delayed response from scope A after switching to project B", async () => {
    let resolveBurndownA!: (value: { status: number; message: string; data: BurndownResponse }) => void;
    let resolveVelocityA!: (value: { status: number; message: string; data: VelocityResponse }) => void;
    let resolveWorkloadA!: (value: { status: number; message: string; data: WorkloadResponse }) => void;

    vi.spyOn(analyticsService, "getBurndown").mockImplementation((projectId) => {
      if (projectId === 1) {
        return new Promise((resolve) => {
          resolveBurndownA = resolve;
        });
      }
      return Promise.resolve({
        status: 200,
        message: "OK",
        data: makeBurndown({
          projectId: 2,
          sprintId: 21,
          coverage: {
            status: "COMPLETE",
            availableSince: "2026-12-01T00:00:00Z",
            source: "TASK_ANALYTICS_HISTORY",
            gaps: [],
          },
          days: [
            {
              date: "2026-12-19",
              scopeTasks: 9,
              remainingTasks: 3,
              acceptedDoneTasks: 6,
              legacyDoneTasks: 0,
              selfAttestedDoneTasks: 0,
            },
          ],
        }),
      });
    });
    vi.spyOn(analyticsService, "getVelocity").mockImplementation((projectId) => {
      if (projectId === 1) {
        return new Promise((resolve) => {
          resolveVelocityA = resolve;
        });
      }
      return Promise.resolve({
        status: 200,
        message: "OK",
        data: makeVelocity({
          projectId: 2,
          sprints: [
            {
              sprintId: 22,
              sprintName: "Project B Sprint",
              closedAt: "2026-12-10T00:00:00Z",
              acceptedDoneTasks: 7,
              legacyDoneTasks: 0,
              selfAttestedDoneTasks: 0,
              totalTasksAtClose: 8,
              carriedOverTotal: 1,
              coverageStatus: "COMPLETE",
              corrections: [],
            },
          ],
          coverage: {
            status: "COMPLETE",
            availableSince: "2026-12-10T00:00:00Z",
            source: "SPRINT_CLOSURE_SNAPSHOTS",
            gaps: [],
          },
        }),
      });
    });
    vi.spyOn(analyticsService, "getWorkload").mockImplementation((projectId) => {
      if (projectId === 1) {
        return new Promise((resolve) => {
          resolveWorkloadA = resolve;
        });
      }
      return Promise.resolve({
        status: 200,
        message: "OK",
        data: makeWorkload({
          projectId: 2,
          unassignedOpenTasks: 0,
          unassignedOverdueTasks: 0,
          members: [
            { memberId: 99, fullName: "Project B Member", openTasks: 1, overdueTasks: 0, activeWorkloadScore: 10 },
          ],
        }),
      });
    });

    const { rerender } = render(
      <ProjectAnalyticsTab projectId={1} sprints={makeSprints(1)} projectTimezoneId="UTC" />,
    );

    rerender(<ProjectAnalyticsTab projectId={2} sprints={makeSprints(2)} projectTimezoneId="UTC" />);

    await waitFor(() => {
      expect(screen.getByTestId("velocity-row-22")).toHaveTextContent("Project B Sprint");
      expect(screen.getByTestId("workload-row-99")).toHaveTextContent("Project B Member");
    });

    // Resolve delayed responses for project A
    resolveBurndownA({
      status: 200,
      message: "OK",
      data: makeBurndown({ projectId: 1, sprintId: 11 }),
    });
    resolveVelocityA({
      status: 200,
      message: "OK",
      data: makeVelocity({ projectId: 1 }),
    });
    resolveWorkloadA({
      status: 200,
      message: "OK",
      data: makeWorkload({ projectId: 1 }),
    });

    await waitFor(() => {
      expect(screen.getByTestId("velocity-row-22")).toHaveTextContent("Project B Sprint");
    });
    expect(screen.queryByTestId("velocity-row-10")).not.toBeInTheDocument();
    expect(screen.queryByTestId("workload-row-2")).not.toBeInTheDocument();
    expect(screen.getByTestId("workload-row-99")).toHaveTextContent("Project B Member");
  });

  it("shows NO_HISTORY, empty workload, 403 error, and Vietnamese labels cleanly", async () => {
    const forbidden = new AxiosError(
      "Forbidden",
      "403",
      undefined,
      undefined,
      {
        status: 403,
        statusText: "Forbidden",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { status: 403, message: "You are not a member of this project" },
      },
    );
    const bdSpy = vi.spyOn(analyticsService, "getBurndown").mockRejectedValueOnce(forbidden);
    const velSpy = vi.spyOn(analyticsService, "getVelocity").mockRejectedValueOnce(forbidden);
    const wlSpy = vi.spyOn(analyticsService, "getWorkload").mockRejectedValueOnce(forbidden);

    const { rerender } = render(
      <ProjectAnalyticsTab projectId={1} sprints={makeSprints(1)} projectTimezoneId="UTC" />,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/You are not a member of this project/i).length).toBeGreaterThanOrEqual(1);
    });

    await act(async () => {
      await i18n.changeLanguage("vi");
    });
    bdSpy.mockResolvedValue({
      status: 200,
      message: "OK",
      data: makeBurndown({
        coverage: { status: "NO_HISTORY", availableSince: null, source: "TASK_ANALYTICS_HISTORY", gaps: [] },
        days: [
          {
            date: "2026-12-16",
            scopeTasks: null,
            remainingTasks: null,
            acceptedDoneTasks: null,
            legacyDoneTasks: null,
            selfAttestedDoneTasks: null,
          },
        ],
      }),
    });
    velSpy.mockResolvedValue({
      status: 200,
      message: "OK",
      data: makeVelocity({
        coverage: { status: "NO_HISTORY", availableSince: null, source: "SPRINT_CLOSURE_SNAPSHOTS", gaps: ["NO_CLOSED_SPRINTS"] },
        sprints: [],
      }),
    });
    wlSpy.mockResolvedValue({
      status: 200,
      message: "OK",
      data: makeWorkload({ unassignedOpenTasks: 0, unassignedOverdueTasks: 0, members: [] }),
    });

    rerender(<ProjectAnalyticsTab projectId={3} sprints={makeSprints(3)} projectTimezoneId="Asia/Ho_Chi_Minh" />);

    await waitFor(() => {
      expect(screen.getAllByText(/Chưa có lịch sử/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Chưa có thành viên/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("analytics-refresh-btn"));
    await waitFor(() => {
      expect(wlSpy).toHaveBeenCalledTimes(3);
    });
    expect(screen.getByText(/Chỉ là tải công việc vận hành hiện tại/)).toBeInTheDocument();
  });

  it("ignores stale sprints belonging to another project and syncs timezone when loaded asynchronously", async () => {
    const bdSpy = vi.spyOn(analyticsService, "getBurndown").mockResolvedValue({
      status: 200,
      message: "OK",
      data: makeBurndown({ projectId: 2, sprintId: 21 }),
    });
    vi.spyOn(analyticsService, "getVelocity").mockResolvedValue({
      status: 200,
      message: "OK",
      data: makeVelocity({ projectId: 2 }),
    });
    vi.spyOn(analyticsService, "getWorkload").mockResolvedValue({
      status: 200,
      message: "OK",
      data: makeWorkload({ projectId: 2 }),
    });

    const { rerender } = render(
      <ProjectAnalyticsTab
        projectId={2}
        sprints={makeSprints(1)}
        projectTimezoneId={undefined}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("analytics-workload-card")).toBeInTheDocument();
    });
    // Must NEVER request project 2 burndown using project 1's sprintId.
    expect(bdSpy).not.toHaveBeenCalled();

    rerender(
      <ProjectAnalyticsTab
        projectId={2}
        sprints={makeSprints(2)}
        projectTimezoneId="Asia/Ho_Chi_Minh"
      />,
    );

    await waitFor(() => {
      expect(bdSpy).toHaveBeenCalledWith(2, expect.objectContaining({ sprintId: 21 }));
    });
    expect(screen.getByLabelText("Timezone")).toHaveValue("Asia/Ho_Chi_Minh");
  });
});
