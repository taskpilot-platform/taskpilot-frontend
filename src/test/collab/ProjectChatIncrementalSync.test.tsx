import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { ProjectChatTab } from "@/components/chat/ProjectChatTab";
import { projectChatService } from "@/services/project-chat.service";
import { meetingService } from "@/services/meeting.service";
import { useAuthStore } from "@/stores/auth.store";
import type { ProjectChatMessage } from "@/types/collab";

function message(id: number, content: string): ProjectChatMessage {
  return {
    id,
    projectId: 100,
    senderId: 2,
    senderName: "Sarah Connor",
    messageType: "TEXT",
    content,
    createdAt: "2026-10-08T08:00:00Z",
  } as ProjectChatMessage;
}

function historyPage(items: ProjectChatMessage[]) {
  return {
    status: 200,
    message: "Success",
    data: {
      // history is returned newest first
      content: [...items].reverse(),
      totalElements: items.length,
      totalPages: 1,
      number: 0,
      size: 50,
    },
  };
}

describe("ProjectChatTab incremental sync", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ accessToken: "tok" });
    vi.spyOn(meetingService, "getMeetings").mockResolvedValue([]);
    vi.spyOn(projectChatService, "createStompClient").mockReturnValue({
      activate: vi.fn(),
      deactivate: vi.fn().mockResolvedValue(undefined),
    } as unknown as ReturnType<typeof projectChatService.createStompClient>);
  });

  afterEach(() => {
    useAuthStore.setState({ accessToken: null });
  });

  it("polls only for newer messages instead of reloading the whole history", async () => {
    const getMessages = vi
      .spyOn(projectChatService, "getMessages")
      .mockResolvedValue(historyPage([message(1, "first message")]) as never);
    const getSince = vi
      .spyOn(projectChatService, "getMessagesSince")
      .mockResolvedValue({ status: 200, message: "Success", data: [message(2, "second message")] } as never);

    render(<ProjectChatTab projectId={100} currentUserId={1} />);

    expect(await screen.findByText("first message")).toBeInTheDocument();
    // The socket is mocked and never reports "connected", so the fast (2s) poll interval applies.
    expect(await screen.findByText("second message", {}, { timeout: 5000 })).toBeInTheDocument();

    expect(getSince).toHaveBeenCalledWith(100, 1, 100);
    expect(getMessages).toHaveBeenCalledTimes(1);
  }, 15000);

  it("falls back to full history when the incremental endpoint is missing", async () => {
    const getMessages = vi
      .spyOn(projectChatService, "getMessages")
      .mockResolvedValueOnce(historyPage([message(1, "first message")]) as never)
      .mockResolvedValue(historyPage([message(1, "first message"), message(2, "second message")]) as never);
    const getSince = vi
      .spyOn(projectChatService, "getMessagesSince")
      .mockRejectedValue({ response: { status: 404 } });

    render(<ProjectChatTab projectId={100} currentUserId={1} />);

    expect(await screen.findByText("first message")).toBeInTheDocument();
    expect(await screen.findByText("second message", {}, { timeout: 5000 })).toBeInTheDocument();

    expect(getSince).toHaveBeenCalledTimes(1); // not retried once marked unsupported
    expect(getMessages.mock.calls.length).toBeGreaterThanOrEqual(2);
  }, 15000);
});
