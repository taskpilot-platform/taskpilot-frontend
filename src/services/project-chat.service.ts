import { api } from "@/lib/http";
import type { RealtimeAccessLossReason } from "@/lib/realtime-access";
import { createTopicStompClient, type CreateTopicStompClientOptions } from "@/lib/stomp-topic-client";
import type { ApiResponse } from "@/types/api";
import type {
  ProjectChatMessage,
  SendChatMessagePayload,
} from "@/types/collab";
import type { PaginatedResult } from "@/services/project-files.service";
import type { Client } from "@stomp/stompjs";

export type CreateStompClientOptions = CreateTopicStompClientOptions;

export const projectChatService = {
  /**
   * Fetch chat history for project.
   */
  getMessages: (
    projectId: number,
    page: number = 0,
    size: number = 50,
  ): Promise<ApiResponse<PaginatedResult<ProjectChatMessage>>> =>
    api.get<PaginatedResult<ProjectChatMessage>>(
      `/v1/projects/${projectId}/chat/messages`,
      { page, size },
    ),

  /**
   * Incremental sync: only messages newer than `afterId` (oldest first).
   * Cheap enough to poll; usually returns an empty list.
   */
  getMessagesSince: (
    projectId: number,
    afterId: number,
    limit: number = 100,
  ): Promise<ApiResponse<ProjectChatMessage[]>> =>
    api.get<ProjectChatMessage[]>(
      `/v1/projects/${projectId}/chat/messages/since`,
      { afterId, limit },
    ),

  /**
   * Send a chat message via REST.
   */
  sendMessage: (
    projectId: number,
    payload: SendChatMessagePayload,
  ): Promise<ApiResponse<ProjectChatMessage>> =>
    api.post<ProjectChatMessage>(
      `/v1/projects/${projectId}/chat/messages`,
      payload,
    ),

  /**
   * Toggle an emoji reaction on a project channel message.
   */
  toggleReaction: (
    projectId: number,
    messageId: number,
    emoji: string,
  ): Promise<ApiResponse<ProjectChatMessage>> =>
    api.post<ProjectChatMessage>(
      `/v1/projects/${projectId}/chat/messages/${messageId}/reactions/toggle`,
      { emoji },
    ),

  /**
   * Initialize a STOMP WebSocket connection to the project chat topic.
   */
  createStompClient: (
    projectId: number,
    token: string | null,
    onMessage: (message: ProjectChatMessage) => void,
    onStatusChange?: (connected: boolean, reason?: RealtimeAccessLossReason) => void,
    options?: CreateStompClientOptions,
  ): Client =>
    createTopicStompClient<ProjectChatMessage>(
      `/topic/projects/${projectId}/chat`,
      token,
      onMessage,
      onStatusChange,
      options,
    ),
};
