import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import { extractPastedMarkdownTable, isMultilineText } from "@/components/chat/clipboardTable";
import { ChatMessageMarkdown } from "@/components/chat/ChatMessageMarkdown";
import { ProjectChatTab } from "@/components/chat/ProjectChatTab";
import { TeamRoomChatView } from "@/components/chat/TeamRoomChatView";
import { projectChatService } from "@/services/project-chat.service";
import { teamChatService } from "@/services/team-chat.service";
import { meetingService } from "@/services/meeting.service";
import { useAuthStore } from "@/stores/auth.store";
import type { ProjectChatMessage, TeamChatRoomDto } from "@/types/collab";

describe("MS Teams 2.0 Chat Rich Parity (Tables, Markdown, Reactions, Attachments, Meetings)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ accessToken: "test-jwt-token" });
    vi.spyOn(teamChatService, "createRoomStompClient").mockReturnValue({
      activate: vi.fn(),
      deactivate: vi.fn().mockResolvedValue(undefined),
    } as never);
    vi.spyOn(meetingService, "getMeetings").mockResolvedValue([]);
  });

  afterEach(() => {
    useAuthStore.setState({ accessToken: null });
  });

  describe("clipboardTable helper", () => {
    it("converts HTML <table> clipboard data into a GFM Markdown table", () => {
      const clipboard = {
        getData: (type: string) =>
          type === "text/html"
            ? "<table><tr><th>Epic</th><th>Team</th></tr><tr><td>STIX-1</td><td>SEB</td></tr><tr><td>STIX-2 | Core</td><td>Fulfillment</td></tr></table>"
            : "",
      };

      const result = extractPastedMarkdownTable(clipboard);
      expect(result).toBe(
        "| Epic | Team |\n| --- | --- |\n| STIX-1 | SEB |\n| STIX-2 \\| Core | Fulfillment |"
      );
    });

    it("converts Excel/TSV plain text into a GFM Markdown table", () => {
      const clipboard = {
        getData: (type: string) =>
          type === "text/plain" ? "Name\tRole\nAlice\tLead\nBob\tDev" : "",
      };

      const result = extractPastedMarkdownTable(clipboard);
      expect(result).toBe("| Name | Role |\n| --- | --- |\n| Alice | Lead |\n| Bob | Dev |");
    });

    it("returns null for plain single-line text and detects multiline text", () => {
      const clipboard = {
        getData: (type: string) => (type === "text/plain" ? "hello world" : ""),
      };

      expect(extractPastedMarkdownTable(clipboard)).toBeNull();
      expect(isMultilineText("hello world")).toBe(false);
      expect(isMultilineText("line 1\nline 2")).toBe(true);
    });
  });

  describe("ChatMessageMarkdown", () => {
    it("renders links, GFM tables, and does not execute raw HTML", () => {
      const md = [
        "Check https://example.com/task",
        "",
        "| Col A | Col B |",
        "| --- | --- |",
        "| Val 1 | Val 2 |",
        "",
        "<script>window.__xss=1</script>",
      ].join("\n");

      const { container } = render(<ChatMessageMarkdown content={md} />);
      const link = screen.getByRole("link", { name: "https://example.com/task" });
      expect(link).toHaveAttribute("href", "https://example.com/task");
      expect(link).toHaveAttribute("target", "_blank");
      expect(screen.getByText("Col A")).toBeInTheDocument();
      expect(screen.getByText("Val 2")).toBeInTheDocument();
      expect(container.querySelector("script")).toBeNull();
    });
  });

  describe("ProjectChatTab reactions, meetings, and rich composer", () => {
    it("toggles reactions, replaces message in-place on STOMP update, renders active meeting Join card, and expands composer on table paste", async () => {
      let stompOnMessage: ((msg: ProjectChatMessage) => void) | null = null;
      vi.spyOn(projectChatService, "createStompClient").mockImplementation(
        (_projectId, _token, onMessage) => {
          stompOnMessage = onMessage;
          return {
            activate: vi.fn(),
            deactivate: vi.fn().mockResolvedValue(undefined),
          } as never;
        }
      );

      vi.spyOn(projectChatService, "getMessages").mockResolvedValue({
        status: 200,
        message: "OK",
        data: {
          content: [
            {
              id: 10,
              projectId: 100,
              senderId: 2,
              senderName: "Lê Minh",
              messageType: "TEXT",
              content: "Mọi người check bảng sprint nhé",
              createdAt: "2026-12-31T03:00:00Z",
              reactions: [],
            },
          ],
          totalElements: 1,
          totalPages: 1,
          number: 0,
          size: 50,
        },
      });

      const toggleSpy = vi.spyOn(projectChatService, "toggleReaction").mockResolvedValue({
        status: 200,
        message: "OK",
        data: {
          id: 10,
          projectId: 100,
          senderId: 2,
          senderName: "Lê Minh",
          messageType: "TEXT",
          content: "Mọi người check bảng sprint nhé",
          createdAt: "2026-12-31T03:00:00Z",
          reactions: [{ emoji: "👍", count: 1, userIds: [1] }],
        },
      });

      vi.spyOn(meetingService, "getMeetings").mockResolvedValue([
        {
          id: 501,
          projectId: 100,
          title: "Daily Standup Live",
          status: "ACTIVE",
          recordingEnabled: true,
          hostId: 2,
          hostName: "Lê Minh",
          roomName: "meeting-100-501",
          startedAt: "2026-12-31T03:05:00Z",
          endedAt: null,
          durationSeconds: 300,
          activeParticipantsCount: 3,
          totalParticipantsCount: 3,
          isHost: false,
        },
      ]);

      const onJoinMeeting = vi.fn();
      const onActiveMeetingChange = vi.fn();

      render(
        <ProjectChatTab
          projectId={100}
          currentUserId={1}
          onJoinMeeting={onJoinMeeting}
          onActiveMeetingChange={onActiveMeetingChange}
        />
      );

      await waitFor(() => {
        expect(screen.getByText("Mọi người check bảng sprint nhé")).toBeInTheDocument();
        expect(screen.getByTestId("chat-meeting-card-501")).toBeInTheDocument();
      });

      expect(onActiveMeetingChange).toHaveBeenCalledWith(
        expect.objectContaining({ id: 501, status: "ACTIVE" })
      );

      fireEvent.click(screen.getByTestId("chat-meeting-join-btn-501"));
      expect(onJoinMeeting).toHaveBeenCalledWith(501);

      // Toggle quick reaction on channel message
      fireEvent.click(screen.getByTestId("project-quick-react-10-👍"));
      await waitFor(() => {
        expect(toggleSpy).toHaveBeenCalledWith(100, 10, "👍");
        expect(screen.getByTestId("project-reaction-pill-10-👍")).toHaveTextContent("1");
      });

      // STOMP reaction update replaces in-place without duplicating
      expect(stompOnMessage).not.toBeNull();
      act(() => {
        (stompOnMessage as (msg: ProjectChatMessage) => void)({
          id: 10,
          projectId: 100,
          senderId: 2,
          senderName: "Lê Minh",
          messageType: "TEXT",
          content: "Mọi người check bảng sprint nhé",
          createdAt: "2026-12-31T03:00:00Z",
          reactions: [{ emoji: "👍", count: 2, userIds: [1, 2] }],
        });
      });

      await waitFor(() => {
        expect(screen.getByTestId("project-reaction-pill-10-👍")).toHaveTextContent("2");
        expect(screen.getAllByText("Mọi người check bảng sprint nhé")).toHaveLength(1);
      });

      // Pasting a table automatically expands the rich composer
      const input = screen.getByPlaceholderText(/Nhập tin nhắn|Type a message/i);
      fireEvent.paste(input, {
        clipboardData: {
          items: [],
          getData: (type: string) =>
            type === "text/plain" ? "Task\tStatus\nUI\tDone" : "",
        },
      });

      await waitFor(() => {
        expect(screen.getByTestId("teams-rich-composer-expanded")).toBeInTheDocument();
        const textarea = screen.getByPlaceholderText(/Nhập tin nhắn|Type a message/i) as HTMLTextAreaElement;
        expect(textarea.value).toContain("| Task | Status |");
      });
    });
  });

  describe("TeamRoomChatView attachment upload", () => {
    it("uploads an attachment and sends an attachment-only message", async () => {
      const room: TeamChatRoomDto = {
        id: 55,
        name: "Core Team",
        type: "GROUP",
        isPrivate: true,
        createdBy: 1,
        createdAt: "2026-12-31T01:00:00Z",
        updatedAt: "2026-12-31T01:00:00Z",
        unreadCount: 0,
        members: [{ userId: 1, fullName: "Thiện", role: "OWNER", joinedAt: "2026-12-31T01:00:00Z" }],
      };

      vi.spyOn(teamChatService, "getMessages").mockResolvedValue({
        status: 200,
        message: "OK",
        data: { content: [], totalElements: 0, totalPages: 0, number: 0, size: 50 },
      });
      const uploadSpy = vi.spyOn(teamChatService, "uploadAttachment").mockResolvedValue({
        status: 201,
        message: "Uploaded",
        data: {
          id: 901,
          roomId: 55,
          fileName: "demo.png",
          contentType: "image/png",
          fileSize: 123,
          createdAt: "2026-12-31T03:10:00Z",
        },
      });
      const sendSpy = vi.spyOn(teamChatService, "sendMessage").mockResolvedValue({
        status: 201,
        message: "Sent",
        data: {
          id: 301,
          roomId: 55,
          senderId: 1,
          senderName: "Thiện",
          content: "demo.png",
          messageType: "IMAGE",
          isDeleted: false,
          createdAt: "2026-12-31T03:10:01Z",
          reactions: [],
          attachmentId: 901,
          attachmentFileName: "demo.png",
          attachmentContentType: "image/png",
          attachmentFileSize: 123,
        },
      });

      render(<TeamRoomChatView room={room} currentUserId={1} />);

      await waitFor(() => {
        expect(screen.getByTestId("team-room-file-input")).toBeInTheDocument();
      });

      const fileInput = screen.getByTestId("team-room-file-input") as HTMLInputElement;
      const png = new File(["pngbytes"], "demo.png", { type: "image/png" });
      fireEvent.change(fileInput, { target: { files: [png] } });
      expect(screen.getByTestId("team-room-pending-attachment")).toBeInTheDocument();

      fireEvent.click(screen.getByTestId("team-room-chat-send-btn"));

      await waitFor(() => {
        expect(uploadSpy).toHaveBeenCalledWith(55, png);
        expect(sendSpy).toHaveBeenCalledWith(55, {
          content: "",
          messageType: "IMAGE",
          replyToId: null,
          attachmentId: 901,
        });
      });
    });
  });
});
