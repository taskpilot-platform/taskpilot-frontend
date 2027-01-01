import { api, getApiErrorMessage } from "@/lib/http";
import type { PaginatedResponse } from "@/types/api";
import type {
  AdaptiveApiErrorInfo,
  AdaptiveProposalDetail,
  AdaptiveProposalListResponse,
  AdaptiveProjectOption,
  AdaptiveRankingPreview,
  AdaptiveScopeDetail,
  AdaptiveScopePage,
  AdaptiveScopeStatus,
  ActivateAdaptiveProposalRequest,
  AdminUserResponse,
  AdminCreateUserRequest,
  AdminUpdateUserRequest,
  AdminSkillResponse,
  AdminSkillRequest,
  AiModelCatalogDto,
  ApproveAdaptiveProposalRequest,
  EvaluateAdaptiveProposalRequest,
  GenerateAdaptiveProposalRequest,
  ProjectAttentionItem,
  RollbackAdaptiveScopeRequest,
  RollbackAdaptiveScopeResponse,
  SystemSettingResponse,
  SystemSettingUpdateRequest,
  TransferProjectManagerRequest,
} from "@/types/admin";

export const adminUserService = {
  getAllUsers: (page: number = 0, size: number = 10, keyword?: string) =>
    api.get<PaginatedResponse<AdminUserResponse>>("/v1/admin/users", {
      page,
      size,
      ...(keyword?.trim() ? { keyword: keyword.trim() } : {}),
    }),
  getUserDetail: (id: number) =>
    api.get<AdminUserResponse>(`/v1/admin/users/${id}`),
  createUser: (payload: AdminCreateUserRequest) =>
    api.post<AdminUserResponse>("/v1/admin/users", payload),
  updateUser: (id: number, payload: AdminUpdateUserRequest) =>
    api.put<AdminUserResponse>(`/v1/admin/users/${id}`, payload),
  suspendUser: (id: number, reason?: string) =>
    api.post<AdminUserResponse>(
      reason?.trim()
        ? `/v1/admin/users/${id}/suspend?reason=${encodeURIComponent(reason.trim())}`
        : `/v1/admin/users/${id}/suspend`,
    ),
  reactivateUser: (id: number, reason?: string) =>
    api.post<AdminUserResponse>(
      reason?.trim()
        ? `/v1/admin/users/${id}/reactivate?reason=${encodeURIComponent(reason.trim())}`
        : `/v1/admin/users/${id}/reactivate`,
    ),
  deactivateUser: (id: number) =>
    api.del<null>(`/v1/admin/users/${id}`),
  resetPassword: (id: number) =>
    api.put<null>(`/v1/admin/users/${id}/reset-password`),
};

export const adminProjectRecoveryService = {
  listAttentionRequired: () =>
    api.get<ProjectAttentionItem[]>("/v1/admin/projects/attention-required"),
  transferManager: (projectId: number, payload: TransferProjectManagerRequest) =>
    api.post<null>(`/v1/admin/projects/${projectId}/transfer-manager`, payload),
};

export const adminSkillService = {
  getAllSkills: (keyword?: string, page: number = 0, size: number = 10) =>
    api.get<PaginatedResponse<AdminSkillResponse>>("/v1/admin/skills", {
      keyword,
      page,
      size,
    }),
  getSkillDetail: (id: number) =>
    api.get<AdminSkillResponse>(`/v1/admin/skills/${id}`),
  createSkill: (payload: AdminSkillRequest) =>
    api.post<AdminSkillResponse>("/v1/admin/skills", payload),
  updateSkill: (id: number, payload: AdminSkillRequest) =>
    api.put<AdminSkillResponse>(`/v1/admin/skills/${id}`, payload),
  deleteSkill: (id: number) =>
    api.del<null>(`/v1/admin/skills/${id}`),
};

export const adminSettingsService = {
  getAllSettings: (keyword?: string) =>
    api.get<SystemSettingResponse[]>(
      "/v1/admin/settings",
      keyword?.trim() ? { keyword: keyword.trim() } : undefined,
    ),
  updateSetting: (payload: SystemSettingUpdateRequest) =>
    api.put<SystemSettingResponse>("/v1/admin/settings", payload),
  getModelCatalog: () =>
    api.get<AiModelCatalogDto>("/v1/admin/ai/models"),
};

export const adminAdaptiveService = {
  listScopes: (params: {
    status?: AdaptiveScopeStatus;
    q?: string;
    projectId?: number;
    page: number;
    size: number;
  }) =>
    api.get<AdaptiveScopePage>("/v1/admin/ai/adaptive/scopes", {
      page: params.page,
      size: params.size,
      ...(params.status ? { status: params.status } : {}),
      ...(params.q?.trim() ? { q: params.q.trim() } : {}),
      ...(params.projectId != null ? { projectId: params.projectId } : {}),
    }),
  searchScopeProjects: (q: string) =>
    api.get<AdaptiveProjectOption[]>(
      "/v1/admin/ai/adaptive/scopes/projects",
      q.trim() ? { q: q.trim() } : undefined,
    ),
  getScope: (projectId: number, managerId: number) =>
    api.get<AdaptiveScopeDetail>(`/v1/admin/ai/adaptive/scopes/${projectId}/${managerId}`),
  previewProposal: (proposalId: string, taskId?: number) =>
    api.get<AdaptiveRankingPreview>(
      `/v1/admin/ai/adaptive/proposals/${encodeURIComponent(proposalId)}/preview`,
      taskId != null ? { taskId } : undefined,
    ),
  getDatasetReport: (params?: {
    projectId?: number;
    managerId?: number;
    mode?: string;
    page?: number;
    limit?: number;
  }) => {
    const query: Record<string, string | number> = {};
    if (params?.projectId != null) query.projectId = params.projectId;
    if (params?.managerId != null) query.managerId = params.managerId;
    if (params?.mode?.trim()) query.mode = params.mode.trim();
    if (params?.page != null) query.page = params.page;
    if (params?.limit != null) query.limit = params.limit;
    return api.get<import("@/types/admin").AdaptiveDatasetQualityReport>(
      "/v1/admin/ai/adaptive/dataset-report",
      Object.keys(query).length > 0 ? query : undefined,
    );
  },
  replayDueJournalEntries: (limit = 50) =>
    api.post<import("@/types/admin").AdaptiveJournalReplayResult>(
      `/v1/admin/ai/adaptive/journal/replay?limit=${encodeURIComponent(String(limit))}`,
    ),
  listProposals: (params?: {
    projectId?: number;
    managerId?: number;
    mode?: string;
    page?: number;
    size?: number;
  }) => {
    const query: Record<string, string | number> = {};
    if (params?.projectId != null) query.projectId = params.projectId;
    if (params?.managerId != null) query.managerId = params.managerId;
    if (params?.mode?.trim()) query.mode = params.mode.trim();
    if (params?.page != null) query.page = params.page;
    if (params?.size != null) query.size = params.size;
    return api.get<AdaptiveProposalListResponse>(
      "/v1/admin/ai/adaptive/proposals",
      Object.keys(query).length > 0 ? query : undefined,
    );
  },
  getProposalDetail: (proposalId: string) =>
    api.get<AdaptiveProposalDetail>(
      `/v1/admin/ai/adaptive/proposals/${encodeURIComponent(proposalId)}`,
    ),
  generateProposal: (payload: GenerateAdaptiveProposalRequest) =>
    api.post<AdaptiveProposalDetail>("/v1/admin/ai/adaptive/proposals", payload),
  evaluateProposal: (proposalId: string, payload: EvaluateAdaptiveProposalRequest) =>
    api.post<AdaptiveProposalDetail>(
      `/v1/admin/ai/adaptive/proposals/${encodeURIComponent(proposalId)}/evaluate`,
      payload,
    ),
  approveProposal: (proposalId: string, payload: ApproveAdaptiveProposalRequest) =>
    api.post<AdaptiveProposalDetail>(
      `/v1/admin/ai/adaptive/proposals/${encodeURIComponent(proposalId)}/approve`,
      payload,
    ),
  activateProposal: (proposalId: string, payload: ActivateAdaptiveProposalRequest) =>
    api.post<AdaptiveProposalDetail>(
      `/v1/admin/ai/adaptive/proposals/${encodeURIComponent(proposalId)}/activate`,
      payload,
    ),
  rollbackScope: (payload: RollbackAdaptiveScopeRequest) =>
    api.post<RollbackAdaptiveScopeResponse>(
      "/v1/admin/ai/adaptive/scopes/rollback",
      payload,
    ),
};

export function extractAdaptiveApiError(error: unknown): AdaptiveApiErrorInfo {
  const fallbackMessage = getApiErrorMessage(error);
  if (error && typeof error === "object" && "response" in error) {
    const resp = (error as { response?: { status?: number; data?: { message?: string; data?: unknown } } }).response;
    const status = typeof resp?.status === "number" ? resp.status : null;
    const payload = resp?.data?.data;
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      const rec = payload as Record<string, unknown>;
      const errorCode = typeof rec.errorCode === "string" && rec.errorCode.trim() ? rec.errorCode.trim() : null;
      const params =
        rec.params && typeof rec.params === "object" && !Array.isArray(rec.params)
          ? (rec.params as Record<string, unknown>)
          : {};
      return {
        errorCode,
        params,
        status,
        fallbackMessage: resp?.data?.message || fallbackMessage,
      };
    }
    return {
      errorCode: null,
      params: {},
      status,
      fallbackMessage: resp?.data?.message || fallbackMessage,
    };
  }
  return {
    errorCode: null,
    params: {},
    status: null,
    fallbackMessage,
  };
}
