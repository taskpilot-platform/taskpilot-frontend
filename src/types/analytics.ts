export type AnalyticsCoverageStatus = "COMPLETE" | "PARTIAL" | "NO_HISTORY";

export type SprintAnalyticsCoverageStatus =
  | "COMPLETE"
  | "MISSING_SNAPSHOT"
  | "INVALID_SNAPSHOT";

export interface CoverageDto {
  status: AnalyticsCoverageStatus;
  availableSince: string | null;
  source: string;
  gaps: string[];
}

export interface BurndownDayDto {
  date: string;
  scopeTasks: number | null;
  remainingTasks: number | null;
  acceptedDoneTasks: number | null;
  legacyDoneTasks: number | null;
  selfAttestedDoneTasks: number | null;
}

export interface BurndownResponse {
  projectId: number;
  sprintId: number;
  unit: string;
  zone: string;
  from: string;
  to: string;
  coverage: CoverageDto;
  days: BurndownDayDto[];
}

export interface VelocityCorrectionDto {
  id: number;
  taskId: number | null;
  correctionType: string;
  reason: string;
  occurredAt: string;
  actorUserId: number;
}

export interface VelocitySprintDto {
  sprintId: number;
  sprintName: string;
  closedAt: string | null;
  acceptedDoneTasks: number | null;
  legacyDoneTasks: number | null;
  selfAttestedDoneTasks: number | null;
  totalTasksAtClose: number | null;
  carriedOverTotal: number | null;
  coverageStatus: SprintAnalyticsCoverageStatus;
  corrections: VelocityCorrectionDto[];
}

export interface VelocityResponse {
  projectId: number;
  unit: string;
  zone: string;
  coverage: CoverageDto;
  sprints: VelocitySprintDto[];
}

export interface MemberWorkloadDto {
  memberId: number;
  fullName: string;
  openTasks: number;
  overdueTasks: number;
  activeWorkloadScore: number;
}

export interface WorkloadResponse {
  projectId: number;
  asOf: string;
  source: string;
  note: string;
  unassignedOpenTasks: number;
  unassignedOverdueTasks: number;
  members: MemberWorkloadDto[];
}

export interface BurndownQueryParams {
  sprintId: number;
  from?: string;
  to?: string;
  zone?: string;
}

export interface VelocityQueryParams {
  limit?: number;
  zone?: string;
}
