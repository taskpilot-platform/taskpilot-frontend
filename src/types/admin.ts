export interface AdminUserResponse {
  id: number;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  role: string;
  status: string;
  currentWorkload: number | null;
  createdAt: string;
  updatedAt: string;
  accountState?: string;
  availability?: string;
  emailVerified?: boolean;
  legacyReviewRequired?: boolean;
}

export interface ProjectAttentionEligibleMember {
  userId: number;
  email: string;
  fullName: string;
  currentRole: string;
}

export interface ProjectAttentionItem {
  projectId: number;
  projectName: string;
  projectStatus: string;
  reason: string;
  since: string;
  attentionEventId: string;
  eligibleActiveMembers: ProjectAttentionEligibleMember[];
}

export interface TransferProjectManagerRequest {
  targetUserId: number;
  reason?: string;
}

export interface AdminCreateUserRequest {
  email: string;
  fullName: string;
  role: string;
}

export interface AdminUpdateUserRequest {
  role?: string;
  status?: string;
  currentWorkload?: number;
}

export interface AdminSkillResponse {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
}

export interface AdminSkillRequest {
  name: string;
  description?: string;
}

export interface SystemSettingResponse {
  keyName: string;
  valueJson: unknown;
  description: string | null;
}

export interface SystemSettingUpdateRequest {
  keyName: string;
  valueJson: unknown;
  description?: string;
}

export interface AiModelCatalogEntry {
  provider: string;
  model: string;
  tools: boolean;
  eligibleForTools: boolean;
  eligibleForText: boolean;
  status: string;
  reason: string | null;
  providerAvailable: boolean;
  verifiedBy: string | null;
}

export interface AiModelCatalogDto {
  verifiedModels: AiModelCatalogEntry[];
  blockedModels: AiModelCatalogEntry[];
  retiredPatterns: string[];
  supportedProviders: string[];
  defaultChain: string[];
}

export type AdaptiveExclusionReason =
  | "NONE"
  | "NO_SNAPSHOT_OR_DECISION"
  | "REJECTED_NO_SELECTION"
  | "MANUAL_ASSIGNMENT"
  | "SELF_ATTESTED_REVIEW"
  | "LEGACY_OUTCOME_V1"
  | "SYNTHETIC_ROW"
  | "INVALIDATED_OUTCOME"
  | "MISSING_COMPARISON_POOL"
  | "CHOSEN_CANDIDATE_NOT_IN_SNAPSHOT";

export interface AdaptiveCandidateFeatureRow {
  candidateId: number;
  fit: number;
  load: number;
  performanceInput: number;
  performanceStatus: string | null;
  recommended: boolean;
  selected: boolean;
}

export interface AdaptiveChosenOutcomeDiagnostics {
  outcomeId: string;
  evaluationId: number;
  evaluationVersion: number;
  evidenceStatus: string | null;
  qualityRating: number | null;
  rubricVersion: string | null;
  onTime: boolean | null;
  timelinessStatus: string | null;
  acceptedSubmittedAt: string | null;
  reviewedAt: string | null;
  commitmentDueAt: string | null;
}

export interface AdaptiveDatasetRow {
  rowId: string;
  snapshotId: string | null;
  decisionId: string | null;
  taskId: number | null;
  projectId: number | null;
  managerId: number | null;
  heuristicMode: string | null;
  scoringModelVersion: string | null;
  presentationContractVersion: string | null;
  weightVersion: string | null;
  selectedCandidateId: number | null;
  recommendedCandidateId: number | null;
  decisionType: string | null;
  selectedCandidateFit: number;
  selectedCandidateLoad: number;
  selectedCandidatePerformance: number;
  selectedCandidatePerformanceStatus: string | null;
  candidates: AdaptiveCandidateFeatureRow[];
  outcomeDiagnostics: AdaptiveChosenOutcomeDiagnostics | null;
}

export interface AdaptiveDatasetQualityReport {
  datasetVersion: string;
  scope: {
    projectId: number | null;
    managerId: number | null;
    heuristicMode: string | null;
    page: number;
    limit: number;
  };
  totalOutcomesEvaluated: number;
  eligibleSamplesCount: number;
  excludedSamplesCount: number;
  manualEvidenceCount: number;
  selfAttestedEvidenceCount: number;
  rejectedFeedbackCount: number;
  invalidatedOutcomesCount: number;
  legacyOutcomeCount: number;
  syntheticRowsCount: number;
  pendingJournalCount: number;
  failedJournalCount: number;
  exclusionBreakdown: Record<string, number>;
  canonicalDatasetSha256: string | null;
  sufficientEvidenceForProposal: boolean;
  minimumRequiredSamples: number;
  readinessStatus: string;
  readinessMessage: string;
  generatedAt: string;
  sampleRows: AdaptiveDatasetRow[];
}

export interface AdaptiveJournalReplayResult {
  replayedCount: number;
  pendingCount: number;
  failedCount: number;
}

export type AdaptiveBatchProposalStatus =
  | "WAITING_VALIDATION"
  | "REVIEWABLE"
  | "NO_IMPROVEMENT"
  | "APPROVED"
  | "ACTIVE"
  | "SUPERSEDED"
  | "INVALIDATED";

export type AdaptiveBatchAuditEventType =
  | "GENERATE"
  | "EVALUATE"
  | "APPROVE"
  | "ACTIVATE"
  | "ROLLBACK"
  | "INVALIDATE";

export interface AdaptiveWeightVector {
  fitWeight: number;
  loadWeight: number;
  performanceWeight: number;
}

export interface AdaptivePartitionMetrics {
  sampleCount: number;
  baselineTop1Count: number;
  baselineTop1Accuracy: number;
  baselineMrr: number;
  candidateTop1Count: number;
  candidateTop1Accuracy: number;
  candidateMrr: number;
  top1DeltaCount: number;
  top1Delta: number;
  mrrDelta: number;
  rankingChangedCount: number;
  defaultPerformanceSampleCount: number;
}

export interface AdaptiveRollbackTarget {
  proposalId: string;
  weightVersion: string;
  status: AdaptiveBatchProposalStatus;
  activatedAt: string | null;
  candidateWeights: AdaptiveWeightVector;
}

export interface AdaptiveScopeSummary {
  scopeId: string | null;
  projectId: number | null;
  managerId: number | null;
  heuristicMode: string;
  activeProposalId: string | null;
  activeWeightVersion: string;
  scopeRevision: number;
  updatedAt: string | null;
  rollbackTargets: AdaptiveRollbackTarget[];
}

export interface AdaptiveProposalAuditEvent {
  eventId: string;
  proposalId: string | null;
  eventType: AdaptiveBatchAuditEventType;
  actorUserId: number | null;
  occurredAt: string;
  reason: string | null;
  oldActiveProposalId: string | null;
  newActiveProposalId: string | null;
  oldScopeRevision: number | null;
  newScopeRevision: number | null;
}

export interface AdaptiveProposalSummary {
  proposalId: string;
  scopeId: string;
  projectId: number;
  managerId: number;
  heuristicMode: string;
  status: AdaptiveBatchProposalStatus;
  weightVersion: string;
  baselineFingerprint: string;
  baselineWeights: AdaptiveWeightVector;
  candidateWeights: AdaptiveWeightVector;
  candidateDiffersFromBaseline: boolean;
  cutoffAt: string;
  evaluationAsOf: string | null;
  trainSampleCount: number;
  validationSampleCount: number;
  trainMetrics: AdaptivePartitionMetrics | null;
  validationMetrics: AdaptivePartitionMetrics | null;
  gateReason: string | null;
  holdoutReused: boolean;
  everActivated: boolean;
  activeInScope: boolean;
  version: number;
  scopeRevision: number;
  createdAt: string;
  evaluatedAt: string | null;
  approvedAt: string | null;
  activatedAt: string | null;
  invalidatedAt: string | null;
  invalidationReason: string | null;
}

export interface AdaptiveProposalDetail {
  proposalId: string;
  scopeId: string;
  projectId: number;
  managerId: number;
  heuristicMode: string;
  status: AdaptiveBatchProposalStatus;
  weightVersion: string;
  baselineFingerprint: string;
  manifestVersion: string;
  scorerVersion: string;
  normalizationVersion: string;
  algorithmVersion: string;
  evaluationPolicyVersion: string;
  baselineWeights: AdaptiveWeightVector;
  candidateWeights: AdaptiveWeightVector;
  baselineAlpha: number;
  selectedAlpha: number;
  l1Distance: number;
  candidateDiffersFromBaseline: boolean;
  cutoffAt: string;
  evaluationAsOf: string | null;
  trainSampleCount: number;
  validationSampleCount: number;
  trainManifestSha256: string;
  validationManifestSha256: string | null;
  manifestSha256: string;
  trainMetrics: AdaptivePartitionMetrics | null;
  validationMetrics: AdaptivePartitionMetrics | null;
  exclusions: Record<string, number>;
  limitations: string[];
  gateReason: string | null;
  holdoutReused: boolean;
  everActivated: boolean;
  activeInScope: boolean;
  createdByUserId: number | null;
  createdAt: string;
  evaluatedByUserId: number | null;
  evaluatedAt: string | null;
  approvedByUserId: number | null;
  approvedAt: string | null;
  approvalReason: string | null;
  activatedByUserId: number | null;
  activatedAt: string | null;
  invalidatedAt: string | null;
  invalidationReason: string | null;
  version: number;
  scopeRevision: number;
  learningEnabled: boolean;
  auditEvents: AdaptiveProposalAuditEvent[];
}

export interface AdaptiveProposalListResponse {
  learningEnabled: boolean;
  currentBaselineFingerprint: string | null;
  scope: AdaptiveScopeSummary | null;
  proposals: AdaptiveProposalSummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface GenerateAdaptiveProposalRequest {
  projectId: number;
  managerId: number;
  mode: string;
  cutoffAt: string;
  idempotencyKey: string;
  expectedBaselineFingerprint?: string | null;
}

export interface EvaluateAdaptiveProposalRequest {
  evaluationAsOf: string;
  expectedVersion: number;
  idempotencyKey: string;
}

export interface ApproveAdaptiveProposalRequest {
  expectedVersion: number;
  idempotencyKey: string;
  reason: string;
}

export interface ActivateAdaptiveProposalRequest {
  expectedVersion: number;
  expectedScopeRevision: number;
  idempotencyKey: string;
}

export interface RollbackAdaptiveScopeRequest {
  projectId: number;
  managerId: number;
  mode: string;
  targetProposalId: string | null;
  expectedScopeRevision: number;
  idempotencyKey: string;
  reason: string;
}

export interface RollbackAdaptiveScopeResponse {
  scope: AdaptiveScopeSummary;
  previousActiveProposalId: string | null;
  currentActiveProposalId: string | null;
  currentWeightVersion: string;
  rolledBackToBaseline: boolean;
  targetProposal: AdaptiveProposalDetail | null;
}

export interface AdaptiveApiErrorInfo {
  errorCode: string | null;
  params: Record<string, unknown>;
  status: number | null;
  fallbackMessage: string;
}

export type AdaptiveScopeStatus = "READY" | "IN_REVIEW" | "ACTIVE" | "NO_CHANGE" | "INSUFFICIENT";

/** One manager of one project; the server learns separately for each of them. */
export interface AdaptiveScopeRow {
  projectId: number;
  projectName: string;
  managerId: number;
  managerName: string;
  managerEmail: string;
  sampleCount: number;
  status: AdaptiveScopeStatus;
  proposalId: string | null;
  proposalStatus: AdaptiveBatchProposalStatus | null;
  lastDecisionAt: string | null;
}

export interface AdaptiveScopePage {
  learningEnabled: boolean;
  minimumSamples: number;
  counts: Record<AdaptiveScopeStatus | "ALL", number>;
  items: AdaptiveScopeRow[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface AdaptiveProjectOption {
  projectId: number;
  name: string;
}

export interface AdaptiveScopeDetail {
  scope: AdaptiveScopeRow;
  learningEnabled: boolean;
  minimumSamples: number;
  minimumHoldout: number;
  /** Learn from decisions up to cutoffAt, check on the newer ones. holdoutCount 0 means the check has to wait. */
  split: { cutoffAt: string; trainCount: number; holdoutCount: number };
}

export interface AdaptiveOpenTask {
  taskId: number;
  title: string;
  requiredSkills: string[];
}

export interface AdaptivePreviewCandidate {
  userId: number;
  name: string;
  rank: number;
  fit: number;
  activeTasks: number;
}

export interface AdaptiveRankingPreview {
  tasks: AdaptiveOpenTask[];
  task: AdaptiveOpenTask | null;
  baseline: AdaptivePreviewCandidate[];
  learned: AdaptivePreviewCandidate[];
}
