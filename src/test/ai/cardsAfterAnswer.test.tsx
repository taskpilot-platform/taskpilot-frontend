import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AiMessageItem } from "@/components/ai/AiMessageItem";
import type { PendingActionConfirmation, ToolEvent } from "@/components/ai/aiChatTypes";
import i18n from "@/lib/i18n";
import type { ChatMessage } from "@/services/ai.service";

beforeAll(async () => {
  await i18n.changeLanguage("vi");
});
afterEach(cleanup);

function show(content: string, toolEvents: ToolEvent[] = []) {
  const msg = { id: 1, sender: "ASSISTANT", createdAt: "", content, toolEvents } as ChatMessage;
  render(
    <AiMessageItem
      msg={msg} idx={0} t={(key: string) => i18n.t(key)}
      dynamicFormValues={{}} updateDynamicFormValue={vi.fn()} setDynamicFormValues={vi.fn()}
      planModificationTexts={{}} setPlanModificationTexts={vi.fn()}
      assignmentDrafts={{}} setAssignmentDrafts={vi.fn()}
      skillDirectory={[]} myProjects={[]} sprintsByProject={{}} membersByProject={{}} labelsByProject={{}}
      onProjectSelected={vi.fn()} confirmPendingAction={vi.fn()} cancelPendingAction={vi.fn()} onSubmitPrompt={vi.fn()}
    />,
  );
}

const ranking = (first: string, weightSource: "BASELINE" | "ADAPTIVE") =>
  ({
    name: "recommendTaskAssignmentCandidates",
    result: JSON.stringify({
      projectId: 2027,
      weightSource,
      weightVersion: weightSource === "ADAPTIVE" ? "adaptive:1a2b" : "baseline-v1",
      candidates: [{ candidateId: 5, displayName: first, rank: 1, presentationFitValue: 1, fitStatus: "MEASURED" }],
    }),
  }) as ToolEvent;

const proposal = (fields: Partial<PendingActionConfirmation>): PendingActionConfirmation => ({
  confirmationRequired: true,
  actionId: "act-1",
  toolName: "assignTaskToMember",
  summary: 'Giao việc "Thêm API xuất báo cáo tuần" (#20211) cho Khoa Nguyễn',
  payloadHash: "c8590f26",
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  arguments: { taskId: 20211, memberName: "Khoa Nguyễn", requestId: "a4452884" },
  ...fields,
});
const asBlock = (confirmation: PendingActionConfirmation) => `Đã chuẩn bị xong.\n\n\`\`\`taskpilot-confirm\n${JSON.stringify(confirmation)}\n\`\`\``;

describe("cards that stay with a complete answer", () => {
  it("keeps the ranking, with the weights behind it, to compare with the task page", () => {
    show("Khoa Nguyễn đứng đầu.", [ranking("Thảo Mai", "BASELINE"), ranking("Khoa Nguyễn", "ADAPTIVE")]);

    expect(screen.getAllByTestId("recommendation-card")).toHaveLength(1);
    expect(screen.getByTestId("candidate-name")).toHaveTextContent("Khoa Nguyễn");
    expect(screen.getByTestId("weight-source-badge")).toHaveTextContent("Thích ứng");
  });

  it("shows no ranking when none was asked for", () => {
    show("Dự án có 3 tài liệu.", [{ name: "searchProjectKnowledge", result: "[]" } as ToolEvent, { name: "queryTasks", result: "not json" } as ToolEvent]);

    expect(screen.queryByTestId("recommendation-card")).not.toBeInTheDocument();
  });

  it("asks for confirmation in words and keeps the raw values folded", () => {
    show(asBlock(proposal({})));

    expect(screen.getByTestId("confirmation-box")).toHaveTextContent('Giao việc "Thêm API xuất báo cáo tuần" (#20211) cho Khoa Nguyễn');
    expect(screen.getByRole("button", { name: "Xác nhận" })).toBeEnabled();
    expect(screen.queryByText(/Payload Hash|Expires At/)).not.toBeInTheDocument();
    expect(screen.getByText("Xem dữ liệu sẽ gửi").closest("details")).not.toHaveAttribute("open");
  });

  it("lists every task that one confirmation would create", () => {
    show(asBlock(proposal({
      toolName: "createTasksFromMeetingActionItems",
      summary: "Tạo 2 task từ cuộc họp",
      preview: { tasks: [{ title: "Thêm nút Xuất báo cáo", assigneeName: "Vy Đỗ", dueDate: "2027-01-08" }, { title: "Viết kịch bản kiểm thử", assigneeName: null, dueDate: null }] },
    })));

    const items = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(items).toEqual(["Thêm nút Xuất báo cáo · Vy Đỗ · 8/1/2027", "Viết kịch bản kiểm thử"]);
  });
});
