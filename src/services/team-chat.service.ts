import { api } from "@/lib/http";
import type { RealtimeAccessLossReason } from "@/lib/realtime-access";
import { createTopicStompClient, type CreateTopicStompClientOptions } from "@/lib/stomp-topic-client";
import type { ApiResponse } from "@/types/api";
import type { PaginatedResult } from "@/services/project-files.service";
import type {
  TeamChatEventPayload,
  TeamChatMemberDto,
  TeamChatMessageDto,
  TeamChatRoomDto,
} from "@/types/collab";
import type { Client } from "@stomp/stompjs";

export interface TeamChatColleagueCandidate {
  id: number;
  fullName: string;
  avatarUrl?: string | null;
}

export type CreateTeamRoomStompOptions = CreateTopicStompClientOptions;

export const teamChatService = {
  listRooms: (): Promise<ApiResponse<TeamChatRoomDto[]>> =>
    api.get<TeamChatRoomDto[]>("/v1/team-chat/rooms"),

  createRoom: (payload: {
    name: string;
    memberIds: number[];
    isPrivate?: boolean;
  }): Promise<ApiResponse<TeamChatRoomDto>> =>
    api.post<TeamChatRoomDto>("/v1/team-chat/rooms", payload),

  addMembers: (
    roomId: number,
    userIds: number[]
  ): Promise<ApiResponse<TeamChatMemberDto[]>> =>
    api.post<TeamChatMemberDto[]>(`/v1/team-chat/rooms/${roomId}/members`, { userIds }),

  getMessages: (
    roomId: number,
    page: number = 0,
    size: number = 50
  ): Promise<ApiResponse<PaginatedResult<TeamChatMessageDto>>> =>
    api.get<PaginatedResult<TeamChatMessageDto>>(
      `/v1/team-chat/rooms/${roomId}/messages`,
      { page, size }
    ),

  sendMessage: (
    roomId: number,
    payload: { content: string; messageType?: string; replyToId?: number | null }
  ): Promise<ApiResponse<TeamChatMessageDto>> =>
    api.post<TeamChatMessageDto>(`/v1/team-chat/rooms/${roomId}/messages`, payload),

  toggleReaction: (
    roomId: number,
    messageId: number,
    emoji: string
  ): Promise<ApiResponse<TeamChatMessageDto>> =>
    api.post<TeamChatMessageDto>(
      `/v1/team-chat/rooms/${roomId}/messages/${messageId}/reactions/toggle`,
      { emoji }
    ),

  deleteMessage: (
    roomId: number,
    messageId: number
  ): Promise<ApiResponse<TeamChatMessageDto>> =>
    api.del<TeamChatMessageDto>(`/v1/team-chat/rooms/${roomId}/messages/${messageId}`),

  markRead: (roomId: number, lastReadMessageId?: number | null): Promise<ApiResponse<null>> =>
    api.post<null>(`/v1/team-chat/rooms/${roomId}/read`, {
      lastReadMessageId: lastReadMessageId ?? null,
    }),

  searchColleagues: (keyword: string = ""): Promise<ApiResponse<TeamChatColleagueCandidate[]>> =>
    api.get<TeamChatColleagueCandidate[]>("/v1/team-chat/users/search", { q: keyword }),

  createRoomStompClient: (
    roomId: number,
    token: string | null,
    onEvent: (event: TeamChatEventPayload) => void,
    onStatusChange?: (connected: boolean, reason?: RealtimeAccessLossReason) => void,
    options?: CreateTeamRoomStompOptions
  ): Client =>
    createTopicStompClient<TeamChatEventPayload>(
      `/topic/team-chat/rooms/${roomId}`,
      token,
      onEvent,
      onStatusChange,
      options,
    ),
};
