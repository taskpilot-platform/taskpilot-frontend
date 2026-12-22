import { api } from "@/lib/http";
import type {
  BurndownQueryParams,
  BurndownResponse,
  VelocityQueryParams,
  VelocityResponse,
  WorkloadResponse,
} from "@/types/analytics";

export const analyticsService = {
  getBurndown: (projectId: number, params: BurndownQueryParams) =>
    api.get<BurndownResponse>(`/v1/projects/${projectId}/analytics/burndown`, {
      sprintId: params.sprintId,
      ...(params.from ? { from: params.from } : {}),
      ...(params.to ? { to: params.to } : {}),
      ...(params.zone ? { zone: params.zone } : {}),
    }),

  getVelocity: (projectId: number, params?: VelocityQueryParams) =>
    api.get<VelocityResponse>(`/v1/projects/${projectId}/analytics/velocity`, {
      ...(params?.limit !== undefined ? { limit: params.limit } : {}),
      ...(params?.zone ? { zone: params.zone } : {}),
    }),

  getWorkload: (projectId: number) =>
    api.get<WorkloadResponse>(`/v1/projects/${projectId}/analytics/workload`),
};
