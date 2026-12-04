export type MeetingStatus = "ACTIVE" | "SCHEDULED" | "ENDING" | "ENDED";
export type MeetingRole = "HOST" | "PARTICIPANT";
export type MeetingRecordingStatus =
  | "IDLE"
  | "STARTING"
  | "RECORDING"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED";

export interface ProjectMeetingDto {
  id: number;
  projectId: number;
  hostId: number;
  hostName: string;
  hostAvatarUrl?: string | null;
  title: string;
  description?: string | null;
  roomName: string;
  status: MeetingStatus;
  recordingEnabled: boolean;
  recordingFileId?: number | null;
  completedRecordingFileId?: number | null;
  egressId?: string | null;
  recordingStatus?: MeetingRecordingStatus | null;
  recordingError?: string | null;
  backupStorageUsed?: boolean | null;
  scheduledStartTime?: string | null;
  scheduledEndTime?: string | null;
  startedAt: string;
  endedAt?: string | null;
  durationSeconds?: number | null;
  activeParticipantsCount: number;
  totalParticipantsCount: number;
  isHost: boolean;
  hasTranscript?: boolean;
}

export interface MeetingRecordingPlaybackResponse {
  url?: string | null;
  provider?: "b2" | "gdrive" | "s3" | string | null;
  requiresAuthHeader: boolean;
  contentType?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
  expiresAt?: string | null;
  recordingFileId?: number | null;
  egressId?: string | null;
  recordingStatus?: MeetingRecordingStatus | null;
  backupStorageUsed: boolean;
  recordingError?: string | null;
}

export interface PresignRecordingUploadRequest {
  contentType: string;
  fileName?: string;
  clientRecordingId?: string;
}

export interface PresignRecordingUploadResponse {
  uploadUrl?: string | null;
  uploadToken?: string | null;
  contentType: string;
  fileName: string;
  maxFileSizeBytes: number;
  expiresAt?: string | null;
  alreadyCompleted?: boolean;
  existingFileId?: number | null;
}

export interface CompleteRecordingUploadRequest {
  uploadToken: string;
  durationSeconds?: number;
  origin?: "BROWSER" | "IMPORT";
  coverage?: string;
  clientRecordingId?: string;
}

export interface CreateMeetingRequest {
  title: string;
  description?: string;
  recordingEnabled?: boolean;
  scheduledStartTime?: string;
  scheduledEndTime?: string;
}

export interface MeetingTokenResponse {
  token: string;
  livekitUrl: string;
  roomName: string;
  identity: string;
  participantName: string;
  isHost: boolean;
  meeting: ProjectMeetingDto;
}

export interface MeetingRecordingDto {
  id: string;
  state: "REQUESTED" | "CAPTURING" | "FINALIZING" | "UPLOADING" | "READY" | "FAILED" | "INTERRUPTED";
  version: number;
  fileId?: number | null;
  durationMs?: number | null;
  mimeType?: string | null;
  createdAt: string;
  origin: "BROWSER" | "IMPORT" | "CLOUD_EGRESS";
  coverage: string;
}

export interface MeetingParticipantDto {
  id: number;
  meetingId: number;
  userId: number;
  name: string;
  email?: string | null;
  avatarUrl?: string | null;
  role: MeetingRole;
  joinedAt: string;
  leftAt?: string | null;
  isActive: boolean;
}

export interface MeetingTranscriptDto {
  meetingId: number;
  projectId: number;
  transcript: string;
  notes: string;
  hasTranscript: boolean;
  updatedAt?: string | null;
}

export interface TranscriptSegmentInput {
  timestampSec: number;
  speakerName: string;
  language?: string;
  text: string;
}

export interface MeetingSummaryDto {
  meetingId: number;
  title: string;
  overview: string;
  keyDecisions: string[];
  actionItems: Array<{
    title: string;
    description?: string;
    assigneeName?: string;
    assigneeId?: number | null;
    priority?: string;
    suggestedDueDate?: string | null;
  }>;
  highlights: string[];
  sourceUsed: string;
  generatedAt?: string | null;
  aiGenerated: boolean;
}
