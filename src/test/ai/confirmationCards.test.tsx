import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiMessageExtras } from "@/components/ai/AiMessageItem";
import { dedupeToolEvents, mergeMissingConfirmationMessage } from "@/components/ai/aiChatHelpers";
import type { PendingActionConfirmation, ToolEvent } from "@/components/ai/aiChatTypes";
import type { ChatMessage } from "@/services/ai.service";

afterEach(cleanup);

let nextId = 0;
/** A proposal as the backend sends it: every attempt has its own action and request ID. */
function proposal(toolName: string, args: Record<string, unknown>): PendingActionConfirmation {
  nextId += 1;
  return {
    confirmationRequired: true,
    actionId: `act-${nextId}`,
    toolName,
    summary: `${toolName} ${nextId}`,
    payloadHash: `hash-${nextId}`,
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    arguments: { ...args, requestId: `request-${nextId}` },
  };
}

function message(confirmations: PendingActionConfirmation[], id = 1): ChatMessage {
  const blocks = confirmations.map((c) => `\`\`\`taskpilot-confirm\n${JSON.stringify(c)}\n\`\`\``);
  return { id, sender: "ASSISTANT", createdAt: "", content: ["Đã chuẩn bị xong.", ...blocks].join("\n\n") };
}

function showExtras(msg: ChatMessage) {
  render(
    <AiMessageExtras
      msg={msg} idx={0}
      dynamicFormValues={{}} updateDynamicFormValue={vi.fn()} setDynamicFormValues={vi.fn()}
      planModificationTexts={{}} setPlanModificationTexts={vi.fn()}
      assignmentDrafts={{}} setAssignmentDrafts={vi.fn()}
      skillDirectory={[]} myProjects={[]} sprintsByProject={{}} membersByProject={{}} labelsByProject={{}}
      onProjectSelected={vi.fn()} confirmPendingAction={vi.fn()} cancelPendingAction={vi.fn()} onSubmitPrompt={vi.fn()}
    />,
  );
}

const event = (confirmation: PendingActionConfirmation) =>
  ({ name: confirmation.toolName, confirmation }) as ToolEvent;
const actionIds = (events: ToolEvent[]) => events.map((e) => e.confirmation?.actionId);

describe("several confirmation cards in one answer", () => {
  it("shows one card for every task of a list", () => {
    showExtras(message(["Viết báo cáo", "Làm slide", "Quay video"].map((title) => proposal("createTask", { projectId: 2, title }))));
    expect(screen.getAllByText("Xác nhận")).toHaveLength(3);
  });

  it("keeps the proposals of a list while the answer is still streaming", () => {
    const proposals = ["A", "B"].map((title) => proposal("createTask", { projectId: 2, title }));
    expect(actionIds(dedupeToolEvents(proposals.map(event)))).toEqual(proposals.map((p) => p.actionId));
  });

  it("keeps two different changes to one task", () => {
    const changes = [{ dueDate: "2027-01-08" }, { priority: "HIGH" }].map((patchData) => proposal("patchTask", { taskId: 65, patchData }));
    expect(dedupeToolEvents(changes.map(event))).toHaveLength(2);
  });

  it("keeps only the latest attempt at the same change", () => {
    const first = proposal("patchTask", { taskId: 65, patchData: { a: 1, b: 2 }, expectedTaskVersion: 3 });
    const retry = proposal("patchTask", { expectedTaskVersion: 4, patchData: { b: 2, a: 1 }, taskId: 65 });
    expect(actionIds(dedupeToolEvents([first, retry].map(event)))).toEqual([retry.actionId]);
  });

  it("offers a repeated request again although an older card for it is still in the chat", () => {
    const old = proposal("createTask", { projectId: 2, title: "Viết báo cáo" });
    const again = proposal("createTask", { projectId: 2, title: "Viết báo cáo" });
    const merged = mergeMissingConfirmationMessage([message([old])], [again], "Chưa có lời giải thích.");
    expect(merged).toHaveLength(2);
    expect(merged[1].content).toContain(again.actionId);
  });
});
