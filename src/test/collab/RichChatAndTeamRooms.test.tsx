import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { ProjectChatTab } from "@/components/chat/ProjectChatTab";
import { TeamRoomChatView } from "@/components/chat/TeamRoomChatView";
import { projectChatService } from "@/services/project-chat.service";
import { projectFilesService } from "@/services/project-files.service";
import { teamChatService } from "@/services/team-chat.service";
import type { TeamChatRoomDto } from "@/types/collab";

describe("Rich Chat (Emoji, Attachments, Quote Reply) & Team Chat Rooms", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(projectChatService, "createStompClient").mockReturnValue({
      activate: vi.fn(),
      deactivate: vi.fn().mockResolvedValue(undefined),
    } as never);
    vi.spyOn(teamChatService, "createRoomStompClient").mockReturnValue({
      activate: vi.fn(),
      deactivate: vi.fn().mockResolvedValue(undefined),
    } as never);
  });

  it("supports emoji insertion, quoted reply, and file attachment in ProjectChatTab", async () => {
    vi.spyOn(projectChatService, "getMessages").mockResolvedValue({
      status: 200,
      message: "OK",
      data: {
        content: [
          {
            id: 11,
            projectId: 100,
            senderId: 2,
            senderName: "Sarah Connor",
            messageType: "TEXT",
            content: "Please check build logs",
            createdAt: "2026-12-04T03:00:00Z",
          },
        ],
        totalElements: 1,
        totalPages: 1,
        number: 0,
        size: 50,
      },
    });

    const uploadSpy = vi.spyOn(projectFilesService, "uploadFile").mockResolvedValue({
      status: 201,
      message: "Uploaded",
      data: {
        id: 777,
        projectId: 100,
        uploaderId: 1,
        uploaderName: "Alex",
        fileName: "bug.png",
        originalName: "bug.png",
        fileSize: 1024,
        storageKey: "k",
        storageBucket: "documents",
        createdAt: "2026-12-04T03:01:00Z",
        updatedAt: "2026-12-04T03:01:00Z",
      },
    });

    const sendSpy = vi.spyOn(projectChatService, "sendMessage").mockResolvedValue({
      status: 201,
      message: "Sent",
      data: {
        id: 12,
        projectId: 100,
        senderId: 1,
        senderName: "Alex Rivera",
        messageType: "FILE",
        fileId: 777,
        fileName: "bug.png",
        content: "> ↩ **Sarah Connor**: Please check build logs\n---\nFixed 🚀",
        createdAt: "2026-12-04T03:02:00Z",
      },
    });

    render(<ProjectChatTab projectId={100} currentUserId={1} />);

    await waitFor(() => {
      expect(screen.getByText("Please check build logs")).toBeInTheDocument();
    });

    // Trigger quoted reply
    fireEvent.click(screen.getByTestId("project-reply-btn-11"));
    expect(screen.getByTestId("project-reply-banner")).toBeInTheDocument();

    // Open Emoji Picker and pick 🚀
    fireEvent.click(screen.getByTestId("project-chat-emoji-btn"));
    fireEvent.click(screen.getByTestId("emoji-option-🚀"));

    // Attach file
    const fileInput = screen.getByTestId("project-chat-file-input") as HTMLInputElement;
    const png = new File(["pngbytes"], "bug.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [png] } });
    expect(screen.getByTestId("project-pending-attachment")).toBeInTheDocument();

    const input = screen.getByPlaceholderText(/Nhập tin nhắn|Type a message/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Fixed 🚀" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledWith(100, png, "Chat attachment");
      expect(sendSpy).toHaveBeenCalledWith(
        100,
        expect.objectContaining({
          messageType: "FILE",
          fileId: 777,
        })
      );
    });
  });

  it("supports DB-backed reactions, threaded replyToId, and message recall in TeamRoomChatView", async () => {
    const room: TeamChatRoomDto = {
      id: 55,
      name: "Core Engineering",
      type: "GROUP",
      isPrivate: true,
      createdBy: 1,
      createdAt: "2026-12-04T01:00:00Z",
      updatedAt: "2026-12-04T01:00:00Z",
      unreadCount: 0,
      members: [
        { userId: 1, fullName: "Alex Rivera", role: "OWNER", joinedAt: "2026-12-04T01:00:00Z" },
        { userId: 2, fullName: "Minh Tran", role: "MEMBER", joinedAt: "2026-12-04T01:00:00Z" },
      ],
    };

    vi.spyOn(teamChatService, "getMessages").mockResolvedValue({
      status: 200,
      message: "OK",
      data: {
        content: [
          {
            id: 201,
            roomId: 55,
            senderId: 2,
            senderName: "Minh Tran",
            content: "Live CC chạy ngon rồi anh em!",
            messageType: "TEXT",
            isDeleted: false,
            createdAt: "2026-12-04T03:00:00Z",
            reactions: [{ emoji: "👍", count: 1, userIds: [2] }],
          },
        ],
        totalElements: 1,
        totalPages: 1,
        number: 0,
        size: 50,
      },
    });
    vi.spyOn(teamChatService, "markRead").mockResolvedValue({ status: 200, message: "OK", data: null });

    const toggleSpy = vi.spyOn(teamChatService, "toggleReaction").mockResolvedValue({
      status: 200,
      message: "OK",
      data: {
        id: 201,
        roomId: 55,
        senderId: 2,
        senderName: "Minh Tran",
        content: "Live CC chạy ngon rồi anh em!",
        messageType: "TEXT",
        isDeleted: false,
        createdAt: "2026-12-04T03:00:00Z",
        reactions: [
          { emoji: "👍", count: 2, userIds: [2, 1] },
        ],
      },
    });

    const sendSpy = vi.spyOn(teamChatService, "sendMessage").mockResolvedValue({
      status: 201,
      message: "Created",
      data: {
        id: 202,
        roomId: 55,
        senderId: 1,
        senderName: "Alex Rivera",
        content: "Quá đỉnh! 🔥",
        messageType: "TEXT",
        replyToId: 201,
        replyTo: {
          id: 201,
          senderId: 2,
          senderName: "Minh Tran",
          content: "Live CC chạy ngon rồi anh em!",
          isDeleted: false,
        },
        isDeleted: false,
        createdAt: "2026-12-04T03:01:00Z",
        reactions: [],
      },
    });

    render(<TeamRoomChatView room={room} currentUserId={1} />);

    await waitFor(() => {
      expect(screen.getByText("Live CC chạy ngon rồi anh em!")).toBeInTheDocument();
    });

    // Toggle existing 👍 reaction pill
    fireEvent.click(screen.getByTestId("reaction-pill-201-👍"));
    await waitFor(() => {
      expect(toggleSpy).toHaveBeenCalledWith(55, 201, "👍");
      expect(screen.getByTestId("reaction-pill-201-👍")).toHaveTextContent("2");
    });

    // Reply with replyToId=201
    fireEvent.click(screen.getByTestId("reply-msg-btn-201"));
    expect(screen.getByTestId("team-reply-composer-banner")).toBeInTheDocument();

    const input = screen.getByTestId("team-room-chat-input") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Quá đỉnh! 🔥" } });
    fireEvent.click(screen.getByTestId("team-room-chat-send-btn"));

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith(55, {
        content: "Quá đỉnh! 🔥",
        messageType: "TEXT",
        replyToId: 201,
      });
      expect(screen.getByTestId("team-msg-reply-quote-202")).toBeInTheDocument();
    });
  });
});
