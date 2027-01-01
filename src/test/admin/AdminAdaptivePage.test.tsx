import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import i18n from "@/lib/i18n";
import AdminAdaptivePage from "@/pages/AdminAdaptivePage";
import { adminAdaptiveService } from "@/services/admin.service";
import type { AdaptiveScopePage, AdaptiveScopeRow } from "@/types/admin";

const ngoc: AdaptiveScopeRow = {
  projectId: 2027,
  projectName: "Demo TaskPilot",
  managerId: 11,
  managerName: "Ngọc Trần",
  managerEmail: "ngoc@example.com",
  sampleCount: 120,
  status: "READY",
  proposalId: null,
  proposalStatus: null,
  lastDecisionAt: null,
};

function pageOf(items: AdaptiveScopeRow[], overrides: Partial<AdaptiveScopePage> = {}): AdaptiveScopePage {
  return {
    learningEnabled: true,
    minimumSamples: 20,
    counts: { READY: 9, IN_REVIEW: 3, ACTIVE: 11, NO_CHANGE: 6, INSUFFICIENT: 71, ALL: 100 },
    items,
    page: 0,
    size: 10,
    totalElements: items.length,
    totalPages: 1,
    ...overrides,
  };
}

const answer = <T,>(data: T) => ({ status: 200, message: "ok", data, timestamp: "" }) as never;

function open(path = "/admin/adaptive") {
  const router = createMemoryRouter(
    [
      { path: "/admin/adaptive", element: <AdminAdaptivePage /> },
      { path: "/admin/adaptive/:projectId/:managerId", element: <p>detail page</p> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe("AdminAdaptivePage", () => {
  const list = vi.spyOn(adminAdaptiveService, "listScopes");

  beforeEach(async () => {
    await i18n.changeLanguage("vi");
    list.mockReset().mockResolvedValue(answer(pageOf([ngoc])));
  });
  afterEach(() => vi.useRealTimers());

  it("opens on the people who are ready and never asks for everything", async () => {
    open();

    const row = await screen.findByTestId("scope-2027-11");
    expect(within(row).getByText("Ngọc Trần")).toBeInTheDocument();
    expect(within(row).getByTestId("scope-status")).toHaveTextContent("Sẵn sàng học");
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith({ status: "READY", q: "", projectId: undefined, page: 0, size: 10 });
    expect(screen.getByTestId("tab-READY")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("tab-INSUFFICIENT")).toHaveTextContent("71");
  });

  it("searches every status once typing stops", async () => {
    const router = open();
    await screen.findByTestId("scope-2027-11");
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const box = screen.getByRole("searchbox", { name: "Tìm dự án, tên hoặc email quản lý" });
    for (const value of ["n", "ngo", "ngoc tran"]) fireEvent.change(box, { target: { value } });
    expect(list).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(400));

    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenLastCalledWith({ status: undefined, q: "ngoc tran", projectId: undefined, page: 0, size: 10 });
    expect(router.state.location.search).toContain("q=ngoc+tran");
  });

  it("keeps the newest answer when an older one arrives late", async () => {
    let answerReady: (value: never) => void = () => {};
    list.mockReset().mockImplementation(({ status }) =>
      status === "READY"
        ? new Promise((resolve) => (answerReady = resolve))
        : Promise.resolve(answer(pageOf([{ ...ngoc, managerId: 12, managerName: "Huy Lê", status: "ACTIVE" }]))),
    );
    open();
    fireEvent.click(await screen.findByTestId("tab-ACTIVE"));
    await screen.findByText("Huy Lê");

    await act(async () => answerReady(answer(pageOf([ngoc]))));

    expect(screen.queryByText("Ngọc Trần")).not.toBeInTheDocument();
    expect(screen.getByText("Huy Lê")).toBeInTheDocument();
  });

  it("pages on the server and starts over when the page size or the tab changes", async () => {
    list.mockResolvedValue(answer(pageOf([ngoc], { totalElements: 71, totalPages: 8 })));
    open("/admin/adaptive?status=INSUFFICIENT");
    expect(await screen.findByTestId("scopes-range")).toHaveTextContent("1 đến 10 trong 71");

    fireEvent.click(screen.getByRole("button", { name: "Sau" }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, size: 10 })));
    await waitFor(() => expect(screen.getByTestId("scopes-range")).toHaveTextContent("11 đến 20 trong 71"));

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "50" } });
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 0, size: 50 })));
  });

  it("finds a project by typing and shows all of its managers", async () => {
    const projects = vi
      .spyOn(adminAdaptiveService, "searchScopeProjects")
      .mockResolvedValue(answer([{ projectId: 2027, name: "Demo TaskPilot" }]));
    const router = open();
    fireEvent.click(await screen.findByTestId("project-filter"));
    fireEvent.change(screen.getByRole("textbox", { name: "Gõ tên dự án" }), { target: { value: "demo" } });

    fireEvent.click(await screen.findByRole("button", { name: "Demo TaskPilot" }));

    expect(projects).toHaveBeenLastCalledWith("demo");
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith({ status: undefined, q: "", projectId: 2027, page: 0, size: 10 }),
    );
    expect(screen.getByTestId("project-filter")).toHaveTextContent("Dự án: Demo TaskPilot");

    fireEvent.click(screen.getByRole("button", { name: "Xóa lọc" }));
    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("opens one manager and remembers the filters for the way back", async () => {
    const router = open("/admin/adaptive?status=ALL&q=ngoc");
    fireEvent.click(await screen.findByRole("link", { name: "Mở Ngọc Trần, Demo TaskPilot" }));

    expect(router.state.location.pathname).toBe("/admin/adaptive/2027/11");
    expect(router.state.location.state).toEqual({ listSearch: "?status=ALL&q=ngoc" });
  });

  it("says which step a pending person waits for and how far a new one is", async () => {
    list.mockResolvedValue(
      answer(
        pageOf([
          { ...ngoc, status: "IN_REVIEW", proposalId: "p1", proposalStatus: "APPROVED" },
          { ...ngoc, managerId: 13, managerName: "Lan Phạm", sampleCount: 6, status: "INSUFFICIENT" },
        ]),
      ),
    );
    open("/admin/adaptive?status=ALL");

    expect(within(await screen.findByTestId("scope-2027-11")).getByTestId("scope-status")).toHaveTextContent("Chờ kích hoạt");
    expect(screen.getByTestId("scope-2027-13")).toHaveTextContent("6 trên 20");
  });

  it("explains an empty result, a switched off feature and a failure", async () => {
    list.mockResolvedValue(answer(pageOf([], { learningEnabled: false })));
    open("/admin/adaptive?q=nobody&status=ALL");
    expect(await screen.findByTestId("scopes-empty")).toHaveTextContent("Không có quản lý nào khớp bộ lọc này.");
    expect(screen.getByTestId("adaptive-flag-off")).toHaveTextContent("Tính năng học đang tắt.");

    list.mockRejectedValue({ isAxiosError: true, response: { status: 500, data: { message: "Server down" } } });
    fireEvent.click(screen.getByRole("button", { name: "Tải lại" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Server down");
  });
});
