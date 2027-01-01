import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { ConfirmContext } from "@/components/ui/confirm-context";
import i18n from "@/lib/i18n";
import AdminAdaptiveScopePage from "@/pages/AdminAdaptiveScopePage";
import { adminAdaptiveService } from "@/services/admin.service";
import type {
  AdaptiveBatchProposalStatus,
  AdaptiveProposalDetail,
  AdaptiveProposalListResponse,
  AdaptiveRankingPreview,
  AdaptiveScopeDetail,
} from "@/types/admin";

const CUTOFF = "2026-12-13T16:59:59.999999Z";
const answer = <T,>(data: T) => ({ status: 200, message: "ok", data, timestamp: "" }) as never;
const fails = (errorCode: string, status = 409) => ({
  response: { status, data: { status, message: errorCode, data: { errorCode, params: {} } } },
});

function proposal(status: AdaptiveBatchProposalStatus, overrides: Partial<AdaptiveProposalDetail> = {}): AdaptiveProposalDetail {
  const metrics = {
    sampleCount: 20, baselineTop1Count: 11, baselineTop1Accuracy: 0.55, baselineMrr: 0.7, candidateTop1Count: 19,
    candidateTop1Accuracy: 0.95, candidateMrr: 0.96, top1DeltaCount: 8, top1Delta: 0.4, mrrDelta: 0.26,
    rankingChangedCount: 12, defaultPerformanceSampleCount: 0,
  };
  return {
    proposalId: "p1", scopeId: "s1", projectId: 2027, managerId: 11, heuristicMode: "BALANCED", status,
    weightVersion: "adaptive:p1", baselineFingerprint: "fp", manifestVersion: "m", scorerVersion: "s",
    normalizationVersion: "n", algorithmVersion: "a", evaluationPolicyVersion: "e",
    baselineWeights: { fitWeight: 0.23, loadWeight: 0.65, performanceWeight: 0.12 },
    candidateWeights: { fitWeight: 0.572, loadWeight: 0.308, performanceWeight: 0.12 },
    baselineAlpha: 0.261, selectedAlpha: 0.65, l1Distance: 0.684, candidateDiffersFromBaseline: true,
    cutoffAt: CUTOFF, evaluationAsOf: null, trainSampleCount: 100,
    validationSampleCount: status === "WAITING_VALIDATION" ? 0 : 20,
    trainManifestSha256: "abc", validationManifestSha256: null, manifestSha256: "abc", trainMetrics: metrics,
    validationMetrics: status === "WAITING_VALIDATION" ? null : metrics, exclusions: {}, limitations: [], gateReason: null,
    holdoutReused: false, everActivated: status === "ACTIVE", activeInScope: status === "ACTIVE", createdByUserId: 1,
    createdAt: "2027-01-02T02:00:00Z", evaluatedByUserId: null, evaluatedAt: null, approvedByUserId: null, approvedAt: null,
    approvalReason: null, activatedByUserId: null, activatedAt: null, invalidatedAt: null, invalidationReason: null,
    version: 4, scopeRevision: 7, learningEnabled: true, auditEvents: [],
    ...overrides,
  };
}

interface World {
  proposal?: AdaptiveProposalDetail;
  train?: number;
  holdout?: number;
  enabled?: boolean;
  targets?: NonNullable<AdaptiveProposalListResponse["scope"]>["rollbackTargets"];
}

/** What the server answers; a test changes it to play the next state. */
function serve({ proposal: p, train = 100, holdout = 20, enabled = true, targets = [] }: World) {
  const live = p && p.status !== "INVALIDATED" ? p : undefined;
  vi.spyOn(adminAdaptiveService, "getScope").mockResolvedValue(
    answer<AdaptiveScopeDetail>({
      scope: {
        projectId: 2027, projectName: "Demo TaskPilot", managerId: 11, managerName: "Ngọc Trần", managerEmail: "ngoc@example.com",
        sampleCount: train + holdout, status: "READY", proposalId: live?.proposalId ?? null,
        proposalStatus: live?.status ?? null, lastDecisionAt: null,
      },
      learningEnabled: enabled, minimumSamples: 20, minimumHoldout: 5,
      split: { cutoffAt: CUTOFF, trainCount: train, holdoutCount: holdout },
    }),
  );
  vi.spyOn(adminAdaptiveService, "listProposals").mockResolvedValue(
    answer<AdaptiveProposalListResponse>({
      learningEnabled: enabled, currentBaselineFingerprint: "fp-now",
      scope: {
        scopeId: "s1", projectId: 2027, managerId: 11, heuristicMode: "BALANCED",
        activeProposalId: p?.status === "ACTIVE" ? p.proposalId : null, activeWeightVersion: "baseline-v1",
        scopeRevision: 7, updatedAt: null, rollbackTargets: targets,
      },
      proposals: p ? [p] : [], page: 0, size: 20, totalElements: p ? 1 : 0, totalPages: 1,
    }),
  );
  vi.spyOn(adminAdaptiveService, "getProposalDetail").mockResolvedValue(answer(p));
}

const confirm = vi.fn(async () => true);

function open(path = "/admin/adaptive/2027/11") {
  const router = createMemoryRouter(
    [
      { path: "/admin/adaptive/:projectId/:managerId", element: <AdminAdaptiveScopePage /> },
      { path: "/admin/adaptive", element: <p>list page</p> },
    ],
    { initialEntries: [{ pathname: path, state: { listSearch: "?status=ALL&q=ngoc" } }] },
  );
  render(
    <ConfirmContext.Provider value={{ confirm }}>
      <RouterProvider router={router} />
    </ConfirmContext.Provider>,
  );
  return router;
}

describe("AdminAdaptiveScopePage", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    confirm.mockReset().mockResolvedValue(true);
    await i18n.changeLanguage("vi");
    vi.spyOn(adminAdaptiveService, "previewProposal").mockResolvedValue(
      answer<AdaptiveRankingPreview>({
        tasks: [
          { taskId: 31, title: "Thêm API xuất báo cáo", requiredSkills: ["Java"] },
          { taskId: 30, title: "Biểu đồ tiến độ", requiredSkills: ["ReactJS", "UI/UX"] },
        ],
        task: { taskId: 31, title: "Thêm API xuất báo cáo", requiredSkills: ["Java"] },
        baseline: [
          { userId: 9, name: "Thảo Mai", rank: 1, fit: 0.76, activeTasks: 0 },
          { userId: 5, name: "Khoa Nguyễn", rank: 2, fit: 1, activeTasks: 2 },
          { userId: 2, name: "Ngọc Trần", rank: 3, fit: 0, activeTasks: 0 },
        ],
        learned: [
          { userId: 5, name: "Khoa Nguyễn", rank: 1, fit: 1, activeTasks: 2 },
          { userId: 9, name: "Thảo Mai", rank: 2, fit: 0.76, activeTasks: 0 },
        ],
      }),
    );
  });

  it("learns with the suggested cutoff, so nobody types a timestamp", async () => {
    serve({});
    const generate = vi.spyOn(adminAdaptiveService, "generateProposal").mockImplementation(async () => {
      serve({ proposal: proposal("WAITING_VALIDATION") });
      return answer(null);
    });
    open();
    expect(await screen.findByText("Học từ 100 quyết định cũ")).toBeInTheDocument();
    expect(screen.queryByTestId("ranking-preview")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("learn"));

    expect(await screen.findByTestId("check")).toBeInTheDocument();
    expect(generate).toHaveBeenCalledWith({
      projectId: 2027, managerId: 11, mode: "BALANCED", cutoffAt: CUTOFF,
      idempotencyKey: expect.any(String), expectedBaselineFingerprint: "fp-now",
    });
    expect(screen.getByTestId("fitWeight-learned")).toHaveTextContent("57,2%");
    expect(screen.getByTestId("weights-in-use")).toHaveTextContent("Đang dùng trọng số gốc");
  });

  it("checks, approves with a ready reason and activates only after a confirmation", async () => {
    serve({ proposal: proposal("WAITING_VALIDATION") });
    const check = vi.spyOn(adminAdaptiveService, "evaluateProposal").mockImplementation(async () => {
      serve({ proposal: proposal("REVIEWABLE", { version: 5 }) });
      return answer(null);
    });
    const approve = vi.spyOn(adminAdaptiveService, "approveProposal").mockImplementation(async () => {
      serve({ proposal: proposal("APPROVED", { version: 6 }) });
      return answer(null);
    });
    const activate = vi.spyOn(adminAdaptiveService, "activateProposal").mockImplementation(async () => {
      serve({ proposal: proposal("ACTIVE", { version: 7 }) });
      return answer(null);
    });
    open();

    fireEvent.click(await screen.findByTestId("check"));
    expect(await screen.findByTestId("check-result")).toHaveTextContent("11/20 → 19/20");
    expect(check).toHaveBeenCalledWith("p1", expect.objectContaining({ expectedVersion: 4 }));

    fireEvent.click(screen.getByTestId("approve"));
    fireEvent.click(await screen.findByTestId("activate"));
    expect(approve).toHaveBeenCalledWith("p1", {
      expectedVersion: 5, idempotencyKey: expect.any(String),
      reason: "Mức trùng lựa chọn tăng từ 11 lên 19 trên 20 quyết định mới",
    });

    await screen.findByTestId("in-use");
    expect(screen.getByRole("status")).toHaveTextContent("Đã kích hoạt.");
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(activate).toHaveBeenCalledWith("p1", {
      expectedVersion: 6, expectedScopeRevision: 7, idempotencyKey: expect.any(String),
    });
    expect(screen.getByTestId("weights-in-use")).toHaveTextContent("Đang dùng trọng số đã học");
  });

  it("does nothing when the activation is not confirmed, and sends one request for a double click", async () => {
    serve({ proposal: proposal("APPROVED") });
    const activate = vi.spyOn(adminAdaptiveService, "activateProposal").mockReturnValue(new Promise(() => {}));
    confirm.mockResolvedValueOnce(false);
    open();
    fireEvent.click(await screen.findByTestId("activate"));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(activate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("activate"));
    fireEvent.click(screen.getByTestId("activate"));
    await waitFor(() => expect(screen.getByTestId("activate")).toBeDisabled());
    expect(activate).toHaveBeenCalledTimes(1);
  });

  it("needs a reason before approving", async () => {
    serve({ proposal: proposal("REVIEWABLE") });
    open();
    fireEvent.change(await screen.findByRole("textbox", { name: "Lý do phê duyệt" }), { target: { value: "  " } });
    expect(screen.getByTestId("approve")).toBeDisabled();
  });

  it("undoes to the baseline by default and can go back to an earlier version", async () => {
    serve({
      proposal: proposal("ACTIVE"),
      targets: [
        {
          proposalId: "p0", weightVersion: "adaptive:p0", status: "SUPERSEDED", activatedAt: "2026-12-20T03:00:00Z",
          candidateWeights: { fitWeight: 0.44, loadWeight: 0.44, performanceWeight: 0.12 },
        },
      ],
    });
    const rollback = vi.spyOn(adminAdaptiveService, "rollbackScope").mockResolvedValue(answer(null));
    open();

    fireEvent.click(await screen.findByTestId("undo"));
    let dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hoàn tác" }));
    await waitFor(() =>
      expect(rollback).toHaveBeenLastCalledWith({
        projectId: 2027, managerId: 11, mode: "BALANCED", targetProposalId: null, expectedScopeRevision: 7,
        reason: "Quay về trọng số gốc", idempotencyKey: expect.any(String),
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByTestId("undo"));
    dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "p0" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Hoàn tác" }));
    await waitFor(() => expect(rollback).toHaveBeenLastCalledWith(expect.objectContaining({ targetProposalId: "p0" })));
  });

  it("reloads and says so when somebody else changed the proposal first", async () => {
    serve({ proposal: proposal("REVIEWABLE") });
    vi.spyOn(adminAdaptiveService, "approveProposal").mockImplementation(async () => {
      serve({ proposal: proposal("APPROVED", { version: 9 }) });
      throw fails("STALE_PROPOSAL_VERSION");
    });
    open();
    fireEvent.click(await screen.findByTestId("approve"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Đề xuất vừa được cập nhật ở nơi khác");
    expect(await screen.findByTestId("activate")).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("explains too little data, no improvement and a check that has to wait", async () => {
    serve({ train: 6, holdout: 0 });
    const first = open();
    expect(await screen.findByTestId("not-enough")).toHaveTextContent("Cần thêm 14 quyết định nữa");
    expect(screen.queryByTestId("learn")).not.toBeInTheDocument();
    await first.navigate("/admin/adaptive");

    serve({ proposal: proposal("NO_IMPROVEMENT") });
    await first.navigate("/admin/adaptive/2027/12");
    expect(await screen.findByTestId("no-change")).toHaveTextContent("Gợi ý hiện tại đã trùng 11/20 lần");
    expect(screen.queryByTestId("approve")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Học lại" }));
    expect(screen.getByTestId("learn")).toBeEnabled();

    serve({ proposal: proposal("WAITING_VALIDATION", { evaluatedAt: "2027-01-02T03:00:00Z", validationSampleCount: 2 }) });
    await first.navigate("/admin/adaptive/2027/13");
    expect(await screen.findByText(/Mới có 2 quyết định sau mốc học, cần ít nhất 5/)).toBeInTheDocument();
  });

  it("warns that the check has to wait when there are only enough decisions to learn", async () => {
    serve({ train: 22, holdout: 0 });
    open();
    expect(await screen.findByText(/chờ thêm ít nhất 5 quyết định mới/)).toBeInTheDocument();
    expect(screen.getByTestId("learn")).toBeEnabled();
  });

  it("stays readable but locks every action while learning is off", async () => {
    serve({ proposal: proposal("ACTIVE"), enabled: false });
    open();
    expect(await screen.findByTestId("adaptive-flag-off")).toBeInTheDocument();
    expect(screen.getByTestId("undo")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Học lại" })).toBeDisabled();
    expect(screen.getByTestId("weight-comparison")).toBeInTheDocument();
  });

  it("previews a real task under both weight sets and switches task", async () => {
    serve({ proposal: proposal("REVIEWABLE") });
    open();
    const learned = await screen.findByTestId("preview-learned");
    expect(within(learned).getAllByRole("listitem")[0]).toHaveTextContent("Khoa Nguyễn");
    expect(within(learned).getAllByRole("listitem")[0]).toHaveTextContent("lên 1 bậc");
    const before = within(screen.getByTestId("preview-baseline")).getAllByRole("listitem");
    expect(before[0]).toHaveTextContent("Thảo Mai");
    expect(before, "people without any required skill are left out").toHaveLength(2);
    expect(screen.getByTestId("ranking-preview")).toHaveTextContent("đã ẩn 1 người không có kỹ năng cần");

    fireEvent.change(within(screen.getByTestId("ranking-preview")).getByRole("combobox"), { target: { value: "30" } });
    await waitFor(() => expect(adminAdaptiveService.previewProposal).toHaveBeenLastCalledWith("p1", 30));
  });

  it("says so when the project has no open task to try", async () => {
    vi.spyOn(adminAdaptiveService, "previewProposal").mockResolvedValue(
      answer<AdaptiveRankingPreview>({ tasks: [], task: null, baseline: [], learned: [] }),
    );
    serve({ proposal: proposal("REVIEWABLE") });
    open();
    expect(await screen.findByText(/chưa có gì để xem thử/)).toBeInTheDocument();
  });

  it("asks for the data report only when the section is opened", async () => {
    serve({});
    const report = vi.spyOn(adminAdaptiveService, "getDatasetReport").mockResolvedValue(
      answer({
        eligibleSamplesCount: 120, pendingJournalCount: 2, failedJournalCount: 0,
        exclusionBreakdown: { MANUAL_ASSIGNMENT_NO_DECISION: 3, ODD_ONE: 1 },
      }),
    );
    const replay = vi.spyOn(adminAdaptiveService, "replayDueJournalEntries").mockResolvedValue(
      answer({ replayedCount: 2, pendingCount: 0, failedCount: 0 }),
    );
    open();
    const section = (await screen.findByTestId("learning-data")) as HTMLDetailsElement;
    expect(report).not.toHaveBeenCalled();

    section.open = true;
    fireEvent(section, new Event("toggle"));
    expect(await within(section).findByText("120 quyết định đủ điều kiện.")).toBeInTheDocument();
    expect(section).toHaveTextContent("Giao tay, không qua gợi ý: 3");
    expect(section).toHaveTextContent("Lý do khác (ODD_ONE): 1");
    fireEvent.click(within(section).getByRole("button", { name: "Chạy lại hàng đợi" }));
    await waitFor(() => expect(replay).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(report).toHaveBeenCalledTimes(2));
  });

  it("goes back to the same filtered list, and refuses an address without real ids", async () => {
    serve({});
    const router = open();
    fireEvent.click(await screen.findByRole("link", { name: "Quay lại danh sách" }));
    expect(router.state.location.search).toBe("?status=ALL&q=ngoc");

    await router.navigate("/admin/adaptive/abc/11");
    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/adaptive"));
  });

  it("shows why a person cannot be opened", async () => {
    serve({});
    vi.spyOn(adminAdaptiveService, "getScope").mockRejectedValue(fails("SCOPE_NOT_FOUND", 404));
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent("Người này không quản lý dự án đang mở nào");
  });
});
