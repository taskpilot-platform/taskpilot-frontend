import type { ChatMessage } from "@/services/ai.service";
import type {
  ToolAccess,
  ToolEvent,
  AssignmentRequirementRow,
  AssignmentRequest,
  AssignmentDraft,
  DynamicFormSpec,
  PendingActionConfirmation,
  ConfirmedTaskMutation,
  RecommendationView,
  RecommendedCandidateView,
} from "./aiChatTypes";
import i18n from "../../lib/i18n";

export const WRITE_TOOL_NAMES = new Set(["assignTaskToMember", "assignTaskToMemberByName", "recommendAndAssignTask", "updateTaskRequiredSkills", "updateTaskStatus", "patchTask", "submitTaskWork", "withdrawTaskSubmission", "reviewTaskSubmission", "reopenTask", "supersedeTaskEvaluation", "patchProject", "patchSprint", "patchTaskComment", "createSystemSkill", "patchSystemSkill", "deleteSystemSkill", "addMySkill", "patchMySkill", "deleteMySkill", "markNotificationRead", "markAllNotificationsRead", "createTask", "createSprint", "startSprint", "completeSprint", "assignTaskToSprint", "sendChannelAnnouncement", "scheduleMeeting", "createTasksFromMeetingActionItems"]);

export function createAssignmentRow(taskId = "", id?: string): AssignmentRequirementRow {
  return {
    id: id ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    taskId,
    skills: "",
    difficulty: "5",
  };
}

export function normalizeText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0111/g, "d")
    .replace(/\u00c4\u2018/g, "d");
}

export function extractAssignmentRequest(content: string): AssignmentRequest | null {
  if (content.match(/```taskpilot-form/i)) {
    return null;
  }

  const normalized = normalizeText(content);
  const asksForTaskRequirements =
    (normalized.includes("ky nang") || normalized.includes("skill")) &&
    (normalized.includes("do kho") || normalized.includes("difficulty")) &&
    normalized.includes("task");

  if (!asksForTaskRequirements) {
    return null;
  }

  const ids = new Set<string>();
  const patterns = [
    /\btask(?:\s+id)?\s*[:#]?\s*(\d{1,8})\b/gi,
    /^\s*\|?\s*(\d{1,8})\s*\|/gm,
  ];

  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      ids.add(match[1]);
    }
  }

  const projectMatch = content.match(/\bproject(?:\s+id)?\s*[:#]?\s*(\d{1,8})\b/i);

  return {
    projectId: projectMatch?.[1] ?? "",
    taskIds: Array.from(ids).slice(0, 8),
  };
}

export function createAssignmentDraft(formKey: string, request: AssignmentRequest): AssignmentDraft {
  const taskIds = request.taskIds.length > 0 ? request.taskIds : [""];
  return {
    projectId: request.projectId,
    mode: "recommend",
    rows: taskIds.map((taskId, index) => createAssignmentRow(taskId, `${formKey}-${taskId || index}`)),
  };
}

export function stripDynamicFormBlocks(content: string, isComplete = true) {
  const endPattern = isComplete ? "(?:```|$)" : "```";
  
  const formRegex = new RegExp(`\`\`\`taskpilot-form\\s*[\\s\\S]*?${endPattern}`, "gi");
  const confirmRegex = new RegExp(`\`\`\`taskpilot-confirm\\s*[\\s\\S]*?${endPattern}`, "gi");
  const jsonRegex = new RegExp(`\`\`\`json\\s*([\\s\\S]*?)${endPattern}`, "gi");

  let stripped = content
    .replace(formRegex, "")
    .replace(confirmRegex, "");

  // Also strip ```json blocks if they look like our forms
  stripped = stripped.replace(jsonRegex, (match, inner) => {
    if (inner.includes('"intent"') || inner.includes('"fields"') || inner.includes('"actionId"')) {
      return "";
    }
    return match;
  });

  // Preserve terminal signals until localizeCopilotStatusContent can explain them.
  return stripped.trim();
}

export function extractDynamicFormSpec(content: string): DynamicFormSpec | null {
  const match = content.match(/```(?:taskpilot-form|json)\s*([\s\S]*?)(?:```|$)/i);
  if (!match) {
    return null;
  }

  try {
    let jsonString = match[1].trim();
    // remove trailing commas
    jsonString = jsonString.replace(/,\s*([\]}])/g, '$1');
    // remove JS-style comments that AI sometimes adds (// ... and /* ... */)
    jsonString = jsonString.replace(/\/\/[^\n]*/g, '');
    jsonString = jsonString.replace(/\/\*[\s\S]*?\*\//g, '');
    const parsed = JSON.parse(jsonString) as DynamicFormSpec;
    if (!Array.isArray(parsed.fields) || parsed.fields.length === 0) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseConfirmationResult(value?: string) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if (parsed.confirmationRequired === true && typeof parsed.actionId === "string") {
      return parsed as PendingActionConfirmation;
    }
  } catch {
    const actionMatch = value.match(/confirmationRequired\s*=\s*true[\s\S]*?actionId\s*=\s*([^,\]\s]+)/i);
    if (!actionMatch) {
      return null;
    }
    const toolMatch = value.match(/toolName\s*=\s*([^,\]\s]+)/i);
    const summaryMatch = value.match(/summary\s*=\s*([\s\S]*?)(?:,\s*arguments=|,\s*preview=|,\s*expiresAt=|\])/i);
    return {
      actionId: actionMatch[1],
      toolName: toolMatch?.[1],
      summary: summaryMatch?.[1]?.trim(),
    };
  }
  return null;
}

export function extractConfirmationSpecs(content: string): PendingActionConfirmation[] {
  const specs: PendingActionConfirmation[] = [];
  const pattern = /```taskpilot-confirm\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(content)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim()) as Record<string, unknown>;
      if (parsed.confirmationRequired === true && typeof parsed.actionId === "string") {
        specs.push(parsed as PendingActionConfirmation);
      }
    } catch {
      // Ignore malformed confirmation metadata.
    }
  }

  return specs;
}

export function isSkillFieldName(name: string) {
  const normalized = name.toLowerCase();
  return normalized === "skills" || normalized === "requiredskills" || normalized === "required_skills" || normalized === "requiredskillids";
}

export function taskIdFromFormIntent(intent?: string) {
  if (!intent) return null;
  const match = intent.match(/(?:task|assign_task|reassign_task)[_-]?(\d+)/i);
  return match?.[1] ?? null;
}

export function isTaskAssignmentForm(spec: DynamicFormSpec) {
  const intent = spec.intent?.toLowerCase() ?? "";
  const hasSkillField = spec.fields.some((field) => isSkillFieldName(field.name));
  return hasSkillField && (intent.includes("assign") || intent.includes("reassign") || intent.includes("task"));
}

export function numberFromUnknown(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

export function getRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function mutationFromConfirmation(confirmation: PendingActionConfirmation): ConfirmedTaskMutation {
  const args = getRecord(confirmation.arguments);
  const preview = getRecord(confirmation.preview);
  return {
    actionId: confirmation.actionId,
    toolName: confirmation.toolName,
    taskId: numberFromUnknown(args?.taskId) ?? numberFromUnknown(preview?.taskId),
    projectId: numberFromUnknown(args?.projectId) ?? numberFromUnknown(preview?.projectId),
    summary: confirmation.summary,
  };
}

/** Request IDs and expected versions differ between attempts at the same change. */
const ATTEMPT_DETAIL = /^(requestId|expected\w*Version)$/;

function withSortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withSortedKeys);
  const record = getRecord(value);
  if (!record) return value;
  return Object.fromEntries(Object.keys(record).sort().map((key) => [key, withSortedKeys(record[key])]));
}

/** Two proposals are the same when tool and arguments match. Same rule as ConfirmationBlockParser in the backend. */
export function confirmationDedupeKey(confirmation: PendingActionConfirmation) {
  const change = Object.entries(getRecord(confirmation.arguments) ?? {}).filter(([name]) => !ATTEMPT_DETAIL.test(name));
  if (change.length === 0) return confirmation.actionId;
  return `${confirmation.toolName}|${JSON.stringify(withSortedKeys(Object.fromEntries(change)))}`;
}

export function dedupeConfirmations(confirmations: PendingActionConfirmation[]) {
  const byKey = new Map<string, PendingActionConfirmation>();
  for (const confirmation of confirmations) {
    byKey.set(confirmationDedupeKey(confirmation), confirmation);
  }
  return Array.from(byKey.values());
}

export function dedupeToolEvents(events: ToolEvent[]) {
  const byKey = new Map<string, ToolEvent>();
  const passthrough: ToolEvent[] = [];
  for (const event of events) {
    const confirmation = event.confirmation ?? parseConfirmationResult(event.result);
    if (!confirmation) {
      passthrough.push(event);
      continue;
    }
    byKey.set(confirmationDedupeKey(confirmation), event);
  }
  return [...passthrough, ...byKey.values()];
}

export function notifyTaskMutation(mutation: ConfirmedTaskMutation) {
  window.dispatchEvent(new CustomEvent("taskpilot:task-updated", { detail: mutation }));
  try {
    localStorage.setItem("taskpilot_task_updated", JSON.stringify({ ...mutation, at: Date.now() }));
  } catch {
    // Best-effort cross-tab refresh signal.
  }
}

export function cleanSessionTitle(value?: string | null, fallback = "Cuộc trò chuyện mới"): string {
  if (!value) return fallback;
  let clean = value
    .replace(/<\s*(?:d?think|thought)\b[^>]*>[\s\S]*?<\s*\/\s*(?:d?think|thought)\s*>/gi, " ")
    .replace(/<\/?\s*(?:d?think|thought)\b[^>]*>/gi, " ")
    .replace(/```[\s\S]*?```/gi, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const isDirty =
    clean.startsWith("[System:") ||
    clean.startsWith("{") ||
    clean.includes("getSystemInfo") ||
    clean.toLowerCase().includes("ai utilized internal") ||
    clean.toLowerCase().includes("thought-process") ||
    clean.startsWith("{\"tool\"");

  if (isDirty) {
    clean = clean.replace(/\[System:[^\]]*\]/gi, "").trim();
    if (clean.startsWith("{") || clean.startsWith("{\"tool\"") || !clean) {
      return fallback;
    }
  }

  if (clean.length > 50) {
    clean = clean.substring(0, 47) + "...";
  }

  return clean || fallback;
}

export function stripThinkArtifacts(value?: string | null) {
  if (!value) return "";
  const cleaned = cleanSessionTitle(value, "");
  return cleaned || value
    .replace(/<\s*(?:d?think|thought)\b[^>]*>[\s\S]*?<\s*\/\s*(?:d?think|thought)\s*>/gi, " ")
    .replace(/<\/?\s*(?:d?think|thought)\b[^>]*>/gi, " ")
    .replace(/```taskpilot-(?:form|confirm)\s*[\s\S]*?```/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}



export function getToolAccess(name: string): ToolAccess {
  return WRITE_TOOL_NAMES.has(name) ? "write" : "read";
}

// Danh sách key kỹ thuật cần ẩn khỏi output
export const ID_KEY_PATTERN = /^id$|id$/i;

// Helper: format 1 object thành dòng markdown (lọc ID)
export function formatObjectLine(item: Record<string, unknown>): string {
  const fields = Object.entries(item)
    .filter(([k]) => !ID_KEY_PATTERN.test(k))
    .map(([k, v]) => {
      const label = k.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
      return `**${label}**: ${v ?? '—'}`;
    })
    .join(" | ");
  return fields || '(không có dữ liệu)';
}

// Helper: thử sửa JSON bị cắt cụt
export function tryRepairTruncatedJson(raw: string): unknown | null {
  let fixed = raw.replace(/\.{3}$/, ''); // bỏ "..."
  // Cắt bỏ entry cuối chưa hoàn chỉnh
  const lastCloseBrace = fixed.lastIndexOf('}');
  if (lastCloseBrace > 0) {
    fixed = fixed.slice(0, lastCloseBrace + 1);
    // Đóng các ngoặc mở còn lại
    const openB = (fixed.match(/\[/g) || []).length;
    const closeB = (fixed.match(/\]/g) || []).length;
    for (let i = 0; i < openB - closeB; i++) fixed += ']';
    try { return JSON.parse(fixed); } catch { /* ignore */ }
  }
  return null;
}

export function isRecommendationView(data: unknown): data is RecommendationView {
  if (!data || typeof data !== "object") return false;
  const record = data as Record<string, unknown>;
  return Array.isArray(record.candidates) && (
    typeof record.presentationContractVersion === "string" ||
    typeof record.scoringModelVersion === "string" ||
    (record.candidates.length > 0 && typeof (record.candidates[0] as Record<string, unknown>)?.displayName === "string")
  );
}

/** The ranking a tool returned, when it was asked for one. */
export function recommendationOf(tool: ToolEvent): RecommendationView | null {
  try {
    const parsed: unknown = JSON.parse(tool.result ?? "");
    return isRecommendationView(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function recommendationFitText(candidate: RecommendedCandidateView): string {
  if (candidate.fitStatus === "MISSING_REQUIREMENTS") {
    return i18n.t("copilot.recommendation.skill_fit_missing_requirements");
  }
  if (candidate.fitStatus === "MEASURED" && candidate.presentationFitValue != null) {
    const key = candidate.fitSource === "DECLARED_PROFILE" ? "skill_fit_declared" : "skill_fit_measured";
    return i18n.t(`copilot.recommendation.${key}`, { percent: Math.round(candidate.presentationFitValue * 100) });
  }
  return i18n.t("copilot.recommendation.skill_fit_insufficient");
}

export function recommendationPerformanceText(candidate: RecommendedCandidateView): string {
  if (candidate.performanceStatus === "MEASURED" && candidate.observedQualityMean != null
    && candidate.performanceSampleCount != null && candidate.evidenceWeight != null) {
    return i18n.t("copilot.recommendation.performance_measured", {
      percent: Math.round(candidate.observedQualityMean * 100),
      count: candidate.performanceSampleCount,
      evidence: Math.round(candidate.evidenceWeight * 100),
    });
  }
  return i18n.t("copilot.recommendation.performance_unavailable");
}

export function formatShortWeightVersion(weightVersion?: string | null): string | null {
  if (!weightVersion || !weightVersion.trim()) return null;
  const trimmed = weightVersion.trim();
  if (trimmed.startsWith("adaptive:") && trimmed.length > 17) {
    return `${trimmed.slice(0, 17)}`;
  }
  return trimmed;
}

export function formatRecommendationView(view: RecommendationView): string {
  const lines: string[] = [];
  lines.push(`### ${i18n.t("copilot.recommendation.title")}`);
  if (view.heuristicMode) {
    lines.push(`- **${i18n.t("copilot.recommendation.mode_label", { mode: view.heuristicMode })}**`);
  }
  const shortVersion = formatShortWeightVersion(view.weightVersion);
  if (view.weightSource || shortVersion) {
    const sourceLabel =
      view.weightSource === "ADAPTIVE"
        ? i18n.t("copilot.recommendation.weight_source_adaptive")
        : i18n.t("copilot.recommendation.weight_source_baseline");
    const detail = shortVersion ? `${sourceLabel} (${shortVersion})` : sourceLabel;
    lines.push(`- **${i18n.t("copilot.recommendation.weight_source_label", { source: detail })}**`);
  }
  if (view.requiredSkills && view.requiredSkills.length > 0) {
    lines.push(`- **${i18n.t("copilot.recommendation.skills_label", { skills: view.requiredSkills.join(", ") })}**`);
  }
  if (view.differentiationStatus === "INSUFFICIENT_TO_DIFFERENTIATE") {
    lines.push(`> **${i18n.t("copilot.recommendation.differentiation_alert_title")}**: ${i18n.t("copilot.recommendation.differentiation_alert_desc")}`);
  }
  if (view.candidates && view.candidates.length > 0) {
    lines.push(`\n**${i18n.t("copilot.recommendation.candidates_list_title")}**`);
    view.candidates.forEach((c) => {
      const fitText = recommendationFitText(c);
      const workloadText = c.workloadStatus === "MEASURED" && c.workloadUnit === "ACTIVE_TASK_COUNT"
        ? i18n.t("copilot.recommendation.active_task_count", { count: c.storedWorkloadValue ?? 0 })
        : c.storedWorkloadValue !== null && c.storedWorkloadValue !== undefined
        ? `${i18n.t("copilot.recommendation.unverified_workload_value", { value: c.storedWorkloadValue })} ${i18n.t("copilot.recommendation.unverified_workload_explanation")}`
        : i18n.t("copilot.recommendation.unverified_workload_fallback");
      const perfText = recommendationPerformanceText(c);
      lines.push(`${c.rank}. **${c.displayName}** (${c.memberStatus ?? "AVAILABLE"})`);
      lines.push(`   - ${i18n.t("copilot.recommendation.skill_fit_label")}: ${fitText}`);
      lines.push(`   - ${i18n.t("copilot.recommendation.workload_label")}: ${workloadText}`);
      lines.push(`   - ${i18n.t("copilot.recommendation.performance_label")}: ${perfText}`);
    });
  }
  if (view.aiExplanation) {
    lines.push(`\n**${i18n.t("copilot.recommendation.ai_explanation_label")}** ${view.aiExplanation}`);
  }
  return lines.join("\n");
}

export function formatFriendlyToolPayload(value?: string) {
  if (!value) return null;

  // Bước 1: Thử parse JSON trực tiếp
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(value);
  } catch {
    // Bước 2: Thử sửa JSON bị cắt cụt (do backend truncate)
    parsed = tryRepairTruncatedJson(value);
  }

  // Bước 3: Nếu vẫn parse thất bại, làm sạch raw text (xóa ID, xóa JSON syntax)
  if (parsed === null) {
    return value
      .replace(/"[^"]*[Ii]d"\s*:\s*[^,}\]]+,?\s*/g, '') // xóa các cặp key:value chứa id
      .replace(/[{}[\]"]/g, '') // xóa dấu JSON
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 2)
      .map(l => `- ${l.replace(/^,\s*/, '').replace(/,\s*$/, '').replace(/\s*,\s*/g, ' | ')}`)
      .join('\n');
  }

  // Bước 4: Kiểm tra allowlisted RecommendationView để hiển thị chuyên dụng
  if (isRecommendationView(parsed)) {
    return formatRecommendationView(parsed);
  }

  // Format parsed data
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return "Danh sách trống.";
    return parsed.map((item) => {
      if (typeof item === 'object' && item !== null) {
        return `- ${formatObjectLine(item as Record<string, unknown>)}`;
      }
      return `- ${item}`;
    }).join("\n");
  }

  if (typeof parsed === 'object' && parsed !== null) {
    return Object.entries(parsed as Record<string, unknown>)
      .filter(([k]) => !ID_KEY_PATTERN.test(k))
      .map(([k, v]) => {
        const label = k.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
        return `- **${label}**: ${typeof v === 'object' ? JSON.stringify(v) : v ?? '—'}`;
      })
      .join("\n");
  }

  return String(parsed);
}

export function formatToolPayload(value?: string) {
  if (!value) return null;
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

export function summarizeToolResult(value?: string) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      const labels = parsed
        .slice(0, 3)
        .map((item) => {
          if (item && typeof item === "object") {
            const record = item as Record<string, unknown>;
            const id = typeof record.id === "number" || typeof record.id === "string" ? `#${record.id}` : "";
            const title = typeof record.title === "string" ? record.title : "";
            return [id, title].filter(Boolean).join(" ");
          }
          return "";
        })
        .filter(Boolean);
      return labels.length > 0
        ? `${parsed.length} item${parsed.length === 1 ? "" : "s"}: ${labels.join(", ")}`
        : `${parsed.length} item${parsed.length === 1 ? "" : "s"}`;
    }
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      if (typeof record.title === "string" && typeof record.status === "string") {
        return `${record.title} - ${record.status}`;
      }
      if (typeof record.status === "string") {
        return record.status;
      }
      if (typeof record.name === "string") {
        return record.name;
      }
    }
  } catch {
    // Plain text result.
  }
  return value.length > 160 ? `${value.slice(0, 160)}...` : value;
}

export const TOOL_NAME_MAPPING: Record<string, string> = {
  getMyProjects: "Danh sách dự án của tôi",
  getProjectMembers: "Thành viên dự án",
  getTasksByProject: "Danh sách task",
  getTaskById: "Chi tiết task",
  createTask: "Tạo task mới",
  updateTask: "Cập nhật task",
  deleteTask: "Xóa task",
  submitTaskWork: "Nộp task để duyệt",
  withdrawTaskSubmission: "Rút bài nộp",
  reviewTaskSubmission: "Nghiệm thu / Trả lại task",
  reopenTask: "Mở lại task",
  supersedeTaskEvaluation: "Cập nhật đánh giá nghiệm thu",
  searchTasks: "Tìm kiếm task",
  getTaskComments: "Bình luận",
  addTaskComment: "Thêm bình luận",
};



export const parseThinkingToSteps = (thinking: string, stepTitlePrefix: string) => {
  if (thinking.includes("Step 1:")) {
    const rawSteps = thinking.split(/(?=Step \d+:)/g).filter(s => s.trim().length > 0);
    const steps: Array<{ type: 'thought' | 'tool', content: string, title?: string, toolData?: unknown }> = [];

    rawSteps.forEach((s, idx) => {
      const titleMatch = s.match(/Step \d+:\s*(.*)/);
      const title = titleMatch ? titleMatch[1].trim() : undefined;
      const content = title ? s.replace(/Step \d+:\s*(.*)/, '').trim() : s.trim();

      steps.push({
        type: 'thought',
        content: content || title || stepTitlePrefix,
        title: title || `${stepTitlePrefix} ${idx + 1}`
      });
    });

    if (steps.length === 0 && thinking.trim()) {
      steps.push({ type: 'thought', content: thinking.trim(), title: 'Analysis' });
    }

    return steps;
  }

  // Otherwise split by paragraphs
  const paragraphs = thinking.split(/\n\n+/).filter(s => s.trim().length > 0);
  return paragraphs.map((content, idx) => ({
    type: 'thought',
    content: content.trim(),
    title: `${stepTitlePrefix} ${idx + 1}`
  }));
};



  export const parseInterleavedContent = (content: string) => {
    interface Segment {
      type: 'think' | 'response';
      content: string;
      isUnclosed?: boolean;
    }
    const segments: Segment[] = [];
    let currentIndex = 0;

    while (currentIndex < content.length) {
      const openMatch = content.slice(currentIndex).match(/<(d?think|thought)\b[^>]*>/i);
      if (!openMatch) {
        const remaining = content.slice(currentIndex).trim();
        if (remaining) {
          segments.push({ type: 'response', content: remaining });
        }
        break;
      }

      const openTagIndex = currentIndex + openMatch.index!;
      const beforeText = content.slice(currentIndex, openTagIndex).trim();
      if (beforeText) {
        segments.push({ type: 'response', content: beforeText });
      }

      const openTagLength = openMatch[0].length;
      const tagName = openMatch[1];
      const closeTagRegex = new RegExp(`</\\s*${tagName}\\s*>`, 'i');
      const closeMatch = content.slice(openTagIndex + openTagLength).match(closeTagRegex);

      if (!closeMatch) {
        const thinkContent = content.slice(openTagIndex + openTagLength);
        segments.push({ type: 'think', content: thinkContent, isUnclosed: true });
        break;
      }

      const closeTagIndex = openTagIndex + openTagLength + closeMatch.index!;
      const thinkContent = content.slice(openTagIndex + openTagLength, closeTagIndex);
      segments.push({ type: 'think', content: thinkContent, isUnclosed: false });

      currentIndex = closeTagIndex + closeMatch[0].length;
    }

    return segments;
  };

  export const extractThinkPayload = (content: string) => {
    const segments = parseInterleavedContent(content);
    const hasThinkTag = segments.some(s => s.type === 'think');
    const lastSegment = segments[segments.length - 1];
    const hasUnclosedThink = lastSegment ? (lastSegment.type === 'think' && !!lastSegment.isUnclosed) : false;

    const responseText = segments
      .filter(s => s.type === 'response')
      .map(s => s.content)
      .join("\n\n");

    const thinkingText = segments
      .filter(s => s.type === 'think')
      .map(s => s.content.trim())
      .filter(Boolean)
      .join("\n\n");

    return {
      hasThinkTag,
      hasUnclosedThink,
      beforeThink: responseText,
      afterThink: "",
      thinkingText,
    };
  };

export const COPILOT_STATUS_CODES = new Set([
  "COPILOT_MODELS_EXHAUSTED",
  "COPILOT_TURN_DEADLINE_EXCEEDED",
  "COPILOT_MAX_ATTEMPTS_REACHED",
  "COPILOT_NO_AVAILABLE_MODEL",
  "COPILOT_CONFIRMATION_EXPLANATION_INCOMPLETE",
]);

export function hasVisibleAssistantText(buffer: string): boolean {
  if (!buffer) return false;
  return extractThinkPayload(buffer).beforeThink.trim().length > 0;
}

/**
 * Discards any partial visible answer streamed by a failed attempt before a mid-turn
 * model switch or retry, while keeping thinking blocks intact.
 */
export function discardPartialStreamResponse(buffer: string): string {
  if (!buffer) return "";
  const segments = parseInterleavedContent(buffer);
  const hasVisible = segments.some((s) => s.type === "response" && s.content.length > 0);
  if (!hasVisible) {
    return buffer;
  }
  const thinkBlocks = segments
    .filter((s) => s.type === "think")
    .map((s) => (s.isUnclosed ? `<think>${s.content}` : `<think>${s.content}</think>`));
  if (thinkBlocks.length === 0) {
    return "";
  }
  const lastIsUnclosed = segments.some((s) => s.type === "think" && s.isUnclosed);
  return lastIsUnclosed ? thinkBlocks.join("\n\n") : `${thinkBlocks.join("\n\n")}\n\n`;
}

export function resolveStreamErrorMessage(
  raw: string | null | undefined,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        code?: unknown;
        params?: unknown;
        error?: unknown;
        message?: unknown;
      };
      if (typeof parsed.code === "string" && parsed.code.trim()) {
        const code = parsed.code.trim();
        const params =
          parsed.params && typeof parsed.params === "object" && !Array.isArray(parsed.params)
            ? (parsed.params as Record<string, unknown>)
            : undefined;
        const key = `copilot.status.${code}`;
        const translated = t(key, params);
        if (translated && translated !== key) {
          return translated;
        }
        return code;
      }
      if (typeof parsed.error === "string" && parsed.error.trim()) {
        return parsed.error.trim();
      }
      if (typeof parsed.message === "string" && parsed.message.trim()) {
        return parsed.message.trim();
      }
    } catch {
      // Legacy plain-text SSE error fallback
    }
  }

  if (COPILOT_STATUS_CODES.has(trimmed)) {
    const key = `copilot.status.${trimmed}`;
    const translated = t(key);
    return translated && translated !== key ? translated : trimmed;
  }

  return trimmed;
}

export function localizeCopilotStatusContent(
  content: string,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string {
  if (!content) return content;
  if (/^MISSING_TOOL:/m.test(content)) {
    const key = "copilot.status.COPILOT_TOOL_UNAVAILABLE";
    const translated = t(key);
    const explanation = translated && translated !== key
      ? translated
      : "Copilot could not find a suitable tool for this request. Please specify the project containing the document and try again.";
    return content.replace(/^MISSING_TOOL:[^\n]*/gm, () => explanation);
  }
  const trimmed = content.trim();
  if (COPILOT_STATUS_CODES.has(trimmed)) {
    const key = `copilot.status.${trimmed}`;
    const translated = t(key);
    return translated && translated !== key ? translated : content;
  }
  return content;
}

export function mergeMissingConfirmationMessage(
  messages: ChatMessage[],
  confirmations: PendingActionConfirmation[],
  note: string,
): ChatMessage[] {
  if (!confirmations || confirmations.length === 0) {
    return messages;
  }
  const existingActionIds = new Set<string>();
  for (const msg of messages) {
    if (msg.sender !== "ASSISTANT" || !msg.content) continue;
    for (const spec of extractConfirmationSpecs(msg.content)) {
      existingActionIds.add(spec.actionId);
    }
  }

  const missing = dedupeConfirmations(confirmations).filter(
    (conf) => !existingActionIds.has(conf.actionId),
  );
  if (missing.length === 0) {
    return messages;
  }

  const blocks = missing.map(
    (conf) =>
      `\`\`\`taskpilot-confirm\n${JSON.stringify({ ...conf, confirmationRequired: true })}\n\`\`\``,
  );
  const localMsg: ChatMessage = {
    id: -Date.now(),
    sender: "ASSISTANT",
    createdAt: new Date().toISOString(),
    content: `${note}\n\n${blocks.join("\n\n")}`.trim(),
  };
  return [...messages, localMsg];
}
