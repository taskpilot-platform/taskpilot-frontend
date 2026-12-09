import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { ProjectChatTab } from "@/components/chat/ProjectChatTab";
import { projectChatService } from "@/services/project-chat.service";
import { useAuthStore } from "@/stores/auth.store";

const SLOW_RESPONSE_MS = 3000; // slower than the 2s background poll interval

describe("ProjectChatTab with an API slower than the poll interval", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ accessToken: "tok" });
    vi.spyOn(projectChatService, "createStompClient").mockReturnValue({
      activate: vi.fn(),
      deactivate: vi.fn().mockResolvedValue(undefined),
    } as unknown as ReturnType<typeof projectChatService.createStompClient>);
  });

  afterEach(() => {
    useAuthStore.setState({ accessToken: null });
  });

  it("still shows messages and does not pile up requests", async () => {
    const getMessages = vi.spyOn(projectChatService, "getMessages").mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(
            () =>
              resolve({
                status: 200,
                message: "Success",
                data: {
                  content: [
                    {
                      id: 1,
                      projectId: 100,
                      senderId: 2,
                      senderName: "Sarah Connor",
                      messageType: "TEXT",
                      content: "slow but delivered",
                      createdAt: "2026-10-08T08:00:00Z",
                    },
                  ],
                  totalElements: 1,
                  totalPages: 1,
                  number: 0,
                  size: 50,
                },
              }),
            SLOW_RESPONSE_MS,
          );
        }),
    );

    render(<ProjectChatTab projectId={100} currentUserId={1} />);

    // Before the fix every response was discarded as stale by the next poll, so this never appeared.
    expect(await screen.findByText("slow but delivered", {}, { timeout: 6000 })).toBeInTheDocument();
    // Initial load only; polls are skipped while it is pending.
    expect(getMessages.mock.calls.length).toBeLessThanOrEqual(2);
  }, 15000);
});
