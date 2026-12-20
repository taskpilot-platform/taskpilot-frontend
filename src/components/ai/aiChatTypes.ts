export type ToolAccess = "read" | "write";

export type PendingActionConfirmation = {
  actionId: string;
  payloadHash?: string;
  toolName?: string;
  summary?: string;
  arguments?: Record<string, unknown>;
  preview?: Record<string, unknown>;
  expiresAt?: string;
  status?: string;
  confirmationRequired?: boolean;
};

export type ToolEvent = {
  name: string;
  arguments?: string;
  result?: string;
  confirmation?: PendingActionConfirmation;
  isConfirmed?: boolean;
};

export type AssignmentRequirementRow = {
  id: string;
  taskId: string;
  skills: string;
  difficulty: string;
};

export type AssignmentRequest = {
  projectId: string;
  taskIds: string[];
};

export type AssignmentDraft = {
  projectId: string;
  mode: "recommend" | "assign";
  rows: AssignmentRequirementRow[];
};

export type DynamicFormField = {
  name: string;
  label: string;
  type?: "text" | "textarea" | "number" | "select" | "multiselect" | "checkbox" | "date";
  placeholder?: string;
  defaultValue?: string | number | boolean;
  value?: string | number | boolean;
  required?: boolean;
  options?: Array<{ label: string; value: string } | string>;
  min?: number;
  max?: number;
};

export type DynamicFormSpec = {
  title?: string;
  description?: string;
  intent?: string;
  submitLabel?: string;
  fields: DynamicFormField[];
};

export type ConfirmedTaskMutation = {
  actionId: string;
  toolName?: string;
  taskId?: number;
  projectId?: number;
  summary?: string;
};

export type InterleavedSegment = {
  type: 'think' | 'response';
  content: string;
  isUnclosed?: boolean;
};

export type ChatComposerProps = {
  placeholder: string;
  modelName: string;
  maxChars: number;
  getLastPrompt: () => string;
  onSubmit: (message: string) => void;
  isStreaming: boolean;
  onStop: () => void;
  stopTooltip: string;
};

export type MetricDataStatus = "MEASURED" | "INSUFFICIENT_DATA" | "UNVERIFIED" | "DEFAULT" | "MISSING_REQUIREMENTS";
export type RecommendationDifferentiationStatus = "DIFFERENTIATED" | "INSUFFICIENT_TO_DIFFERENTIATE" | "UNKNOWN";
export type RecommendationDecisionType = "ACCEPT" | "OVERRIDE" | "REJECT";
export type RecordedRecommendationDecisionType = "ACCEPTED" | "OVERRIDDEN" | "REJECTED" | "CANCELED" | "EXPIRED";

export interface RecommendationDecisionRequest {
  decisionType: RecommendationDecisionType;
  selectedCandidateId?: number;
  taskId?: number;
  expectedTaskVersion?: number;
  requestId?: string;
  reasonCode?: string;
  note?: string;
}

export interface RecommendationDecisionResponse {
  decisionId: string;
  snapshotId: string;
  projectId: number;
  taskId: number | null;
  decisionType: RecordedRecommendationDecisionType;
  selectedCandidateId: number | null;
  recommendedCandidateId: number | null;
  taskVersion: number | null;
  assignmentVersion: number | null;
  createdAt: string;
}

export type RecommendedCandidateView = {
  rank: number;
  candidateId?: number;
  displayName: string;
  presentationFitValue?: number | null;
  fitStatus: MetricDataStatus;
  fitSource?: "DECLARED_PROFILE";
  storedWorkloadValue?: number | null;
  workloadStatus: MetricDataStatus;
  workloadUnit?: string | null;
  workloadScope?: string | null;
  workloadMeasuredAt?: string | null;
  performanceStatus: MetricDataStatus;
  performanceSampleCount?: number | null;
  performanceWindowLimit?: number | null;
  observedQualityMean?: number | null;
  evidenceWeight?: number | null;
  memberStatus?: string | null;
};

export type RecommendationView = {
  snapshotId?: string | null;
  taskId?: number | null;
  taskVersion?: number | null;
  projectId?: number;
  requiredSkills?: string[];
  candidates: RecommendedCandidateView[];
  differentiationStatus?: RecommendationDifferentiationStatus;
  presentationContractVersion?: string;
  scoringModelVersion?: string;
  heuristicMode?: string;
  weightSource?: "BASELINE" | "ADAPTIVE" | string | null;
  weightVersion?: string | null;
  aiExplanation?: string | null;
  recordedDecision?: RecommendationDecisionResponse | null;
};
