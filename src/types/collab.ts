export interface ProjectFile {
  id: number;
  projectId: number;
  uploaderId: number;
  uploaderName: string;
  uploaderEmail?: string;
  fileName: string;
  originalName: string;
  fileSize: number;
  contentType?: string;
  storageKey: string;
  storageBucket: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectChatMessage {
  id: number;
  projectId: number;
  senderId: number;
  senderName: string;
  senderEmail?: string;
  senderAvatarUrl?: string;
  content: string;
  messageType: "TEXT" | "FILE" | "SYSTEM";
  fileId?: number;
  fileName?: string;
  createdAt: string;
  reactions?: TeamChatReactionSummary[];
}

export interface SendChatMessagePayload {
  content: string;
  messageType?: "TEXT" | "FILE" | "SYSTEM";
  fileId?: number;
}

export interface TeamChatMemberDto {
  userId: number;
  fullName: string;
  email?: string | null;
  avatarUrl?: string | null;
  role: string;
  joinedAt: string;
}

export interface TeamChatRoomDto {
  id: number;
  projectId?: number | null;
  name: string;
  type: "GROUP" | "PROJECT_CHANNEL" | string;
  isPrivate: boolean;
  createdBy: number;
  createdAt: string;
  updatedAt: string;
  lastMessage?: string | null;
  lastMessageAt?: string | null;
  unreadCount: number;
  members: TeamChatMemberDto[];
}

export interface TeamChatReplyPreview {
  id: number;
  senderId: number;
  senderName: string;
  content: string;
  isDeleted: boolean;
}

export interface TeamChatReactionSummary {
  emoji: string;
  count: number;
  userIds: number[];
}

export interface TeamChatAttachmentDto {
  id: number;
  roomId: number;
  fileName: string;
  contentType?: string | null;
  fileSize: number;
  createdAt: string;
}

export interface TeamChatMessageDto {
  id: number;
  roomId: number;
  senderId: number;
  senderName: string;
  senderAvatarUrl?: string | null;
  content: string;
  messageType: "TEXT" | "SYSTEM" | "IMAGE" | "FILE" | string;
  replyToId?: number | null;
  replyTo?: TeamChatReplyPreview | null;
  isDeleted: boolean;
  createdAt: string;
  updatedAt?: string | null;
  reactions: TeamChatReactionSummary[];
  attachmentId?: number | null;
  attachmentFileName?: string | null;
  attachmentContentType?: string | null;
  attachmentFileSize?: number | null;
}

export interface TeamChatEventPayload {
  eventType: "MESSAGE" | "REACTION_UPDATED" | "MESSAGE_DELETED" | "ROOM_UPDATED" | string;
  roomId: number;
  messageId?: number | null;
  message?: TeamChatMessageDto | null;
  reactions?: TeamChatReactionSummary[];
}
