import { useCallback, useEffect, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import { useTranslation } from "react-i18next";
import { createRequestId, getApiErrorMessage } from "@/lib/http";
import { hasObservedTaskVersion, isTaskVersionConflictError } from "@/lib/projectTaskDate";
import { taskService } from "@/services/task.service";
import { projectService } from "@/services/project.service";
import { profileService } from "@/services/profile.service";
import { aiService } from "@/services/ai.service";
import type { TaskDetailDto } from "@/types/task";
import type { ProjectMember } from "@/types/project";
import type { RecommendationView } from "@/components/ai/aiChatTypes";

import { TaskHeader } from "@/components/tasks/TaskHeader";
import { TaskTitleSection } from "@/components/tasks/TaskTitleSection";
import { TaskDescriptionSection } from "@/components/tasks/TaskDescriptionSection";
import { SubtaskTreeSection } from "@/components/tasks/SubtaskTreeSection";
import { TaskMetadataSidebar, type TaskSidebarPatchPayload } from "@/components/tasks/TaskMetadataSidebar";
import { TaskWorkflowPanel } from "@/components/tasks/TaskWorkflowPanel";
import { ActivityTimeline } from "@/components/tasks/ActivityTimeline";
import { RecommendationCard } from "@/components/ai/RecommendationCard";
import { ArrowLeft, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-context";

export default function TaskDetailPage() {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { projectId, taskId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [taskDetail, setTaskDetail] = useState<TaskDetailDto | null>(null);
  const [projectMembers, setProjectMembers] = useState<ProjectMember[]>([]);
  const [myUserId, setMyUserId] = useState<number | null>(null);
  const [projectTimezoneId, setProjectTimezoneId] = useState<string | undefined>(undefined);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [recommendationView, setRecommendationView] = useState<RecommendationView | null>(null);
  const [recommending, setRecommending] = useState(false);

  const currentProjectId = Number(projectId);
  const currentTaskId = Number(taskId);
  const focusedCommentIdParam = searchParams.get("commentId");
  const focusedCommentId = focusedCommentIdParam ? Number(focusedCommentIdParam) : null;

  const reloadTaskDetail = useCallback(async () => {
    const res = await taskService.getTaskById(currentTaskId);
    setTaskDetail(res.data);
  }, [currentTaskId]);

  useEffect(() => {
    const hasValidParams =
      Number.isInteger(currentProjectId) &&
      currentProjectId > 0 &&
      Number.isInteger(currentTaskId) &&
      currentTaskId > 0;

    if (!hasValidParams) {
      setIsLoading(false);
      toast.error("Invalid task URL");
      navigate("/projects", { replace: true });
      return;
    }

    const loadData = async () => {
      setIsLoading(true);
      try {
        const [taskRes, membersRes, profileRes, projectRes] = await Promise.all([
          taskService.getTaskById(currentTaskId),
          projectService.getProjectMembers(currentProjectId),
          profileService.getMe(),
          projectService.getProjectDetail(currentProjectId)
        ]);
        setTaskDetail(taskRes.data);
        setProjectMembers(membersRes.data);
        setMyUserId(profileRes.data?.id);
        setProjectTimezoneId(projectRes.data.timezoneId);
        setIsReadOnly(projectRes.data.status === "ARCHIVED");
      } catch (error) {
        toast.error(getApiErrorMessage(error));
      } finally {
        setIsLoading(false);
      }
    };

    void loadData();
  }, [currentProjectId, currentTaskId, navigate]);

  useEffect(() => {
    const maybeReload = (taskId?: number, projectId?: number) => {
      const sameTask = taskId == null || taskId === currentTaskId;
      const sameProject = projectId == null || projectId === currentProjectId;
      if (sameTask && sameProject) {
        void reloadTaskDetail();
      }
    };

    const onTaskUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ taskId?: number; projectId?: number }>).detail;
      maybeReload(detail?.taskId, detail?.projectId);
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== "taskpilot_task_updated" || !event.newValue) return;
      try {
        const detail = JSON.parse(event.newValue) as { taskId?: number; projectId?: number };
        maybeReload(detail.taskId, detail.projectId);
      } catch {
        // Ignore malformed refresh signal.
      }
    };

    window.addEventListener("taskpilot:task-updated", onTaskUpdated);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("taskpilot:task-updated", onTaskUpdated);
      window.removeEventListener("storage", onStorage);
    };
  }, [currentProjectId, currentTaskId, reloadTaskDetail]);

  const onUpdateTask = async (payload: TaskSidebarPatchPayload) => {
    if (!taskDetail) return;
    if (!hasObservedTaskVersion(taskDetail.task.version)) {
      toast.error(
        t("tasks.missing_version_error", {
          defaultValue: "Task version is missing or stale. Refreshing latest task details.",
        }),
      );
      await reloadTaskDetail();
      return;
    }
    try {
      await taskService.patchTask(taskDetail.task.id, {
        ...payload,
        expectedTaskVersion: taskDetail.task.version,
        requestId: createRequestId(),
      });
      toast.success("Task updated successfully");
      await reloadTaskDetail();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
      if (isTaskVersionConflictError(error)) {
        await reloadTaskDetail();
      }
      throw error;
    }
  };

  const onDeleteTask = async () => {
    if (!taskDetail) return;
    if (!hasObservedTaskVersion(taskDetail.task.version)) {
      toast.error(
        t("tasks.missing_version_error", {
          defaultValue: "Task version is missing or stale. Refreshing latest task details.",
        }),
      );
      await reloadTaskDetail();
      return;
    }
    const isConfirm = await confirm({
      title: t("tasks.delete_title", { defaultValue: "Xóa công việc" }),
      message: t("tasks.delete_confirm", { defaultValue: "Are you sure you want to delete this task? This will also delete all subtasks." }),
      variant: "destructive",
    });
    if (!isConfirm) return;

    try {
      await taskService.deleteTask(taskDetail.task.id, taskDetail.task.version, createRequestId());
      toast.success("Task deleted successfully");
      navigate(`/projects/${currentProjectId}/board`);
    } catch (error) {
      toast.error(getApiErrorMessage(error));
      if (isTaskVersionConflictError(error)) {
        await reloadTaskDetail();
      }
    }
  };

  const onCreateSubtask = async (title: string) => {
    if (!taskDetail) return;
    try {
      const requestId = createRequestId();
      await taskService.createTask(
        {
          projectId: currentProjectId,
          parentId: taskDetail.task.id,
          title,
          position: 0,
          requestId,
        },
        requestId,
      );
      toast.success("Subtask created");
      const res = await taskService.getTaskById(taskDetail.task.id);
      setTaskDetail(res.data);
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  };

  const onOpenTaskDetail = (id: number) => {
    navigate(`/projects/${currentProjectId}/tasks/${id}`);
  };

  if (isLoading) {
    return (
      <div className="relative min-h-full w-full bg-card animate-pulse">
        <div className="max-w-5xl mx-auto p-6 md:p-8 space-y-6">
          <div className="h-8 w-32 bg-muted rounded" />
          <div className="flex items-center justify-between pb-4 border-b border-border/40">
            <div className="h-6 w-48 bg-muted rounded" />
            <div className="h-6 w-24 bg-muted/60 rounded" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 mt-6">
            <div className="lg:col-span-2 space-y-6">
              <div className="h-10 w-3/4 bg-muted rounded" />
              <div className="h-28 bg-muted/50 rounded-lg" />
              <div className="h-36 bg-muted/40 rounded-lg" />
            </div>
            <div className="space-y-6">
              <div className="h-64 bg-muted/40 rounded-lg" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!taskDetail) {
    return (
      <div className="flex-1 p-8 text-center">
        <h2 className="text-xl font-semibold mb-2">Task not found</h2>
        <Button onClick={() => navigate(`/projects/${currentProjectId}/board`)}>
          Back to Project
        </Button>
      </div>
    );
  }

  const { task, reporter, subtasks } = taskDetail;

  const myMemberInfo = projectMembers.find(m => m.userId === myUserId);
  const isManager = myMemberInfo?.role === "MANAGER";

  return (
    <div className="relative min-h-full w-full bg-card">
      <div className="max-w-5xl mx-auto p-6 md:p-8">
        <Button variant="ghost" className="mb-4 pl-0 text-muted-foreground hover:text-foreground" onClick={() => navigate(`/projects/${currentProjectId}/board`)}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Project
        </Button>

        <TaskHeader
          taskId={task.id}
          status={task.status}
          reporterName={reporter?.fullName || `User ${task.reporterId}`}
          onDelete={onDeleteTask}
          hideFullPageBtn={true}
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10 mt-6">
          {/* Main Content Area (70%) */}
          <div className="lg:col-span-2 space-y-6">
            <TaskTitleSection
              title={task.title}
              onSave={async (val) => onUpdateTask({ title: val })}
            />

            <TaskDescriptionSection
              description={task.description || ""}
              onSave={async (val) => onUpdateTask({ description: val })}
            />

            <TaskWorkflowPanel
              task={task}
              projectTimezoneId={projectTimezoneId || task.projectTimezoneId}
              isReadOnly={isReadOnly}
              onWorkflowChanged={reloadTaskDetail}
            />

            {isManager && !isReadOnly && (
              <div className="rounded-xl border border-border/70 bg-muted/20 p-4 space-y-3" data-testid="task-ai-recommend-section">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-primary" />
                    <span>{t("copilot.recommendation.candidates_list_title")}</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={recommending}
                    data-testid="task-recommend-assignee-btn"
                    onClick={async () => {
                      setRecommending(true);
                      try {
                        const res = await aiService.recommendAssignment({
                          projectId: task.projectId,
                          taskId: task.id,
                          requiredSkills: (taskDetail.requiredSkills || []).map((s) => s.name),
                          taskTitle: task.title,
                        });
                        setRecommendationView(res);
                      } catch (err) {
                        toast.error(getApiErrorMessage(err));
                      } finally {
                        setRecommending(false);
                      }
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                    {recommending ? t("copilot.recommendation.requesting") : t("copilot.recommendation.request")}
                  </Button>
                </div>
                {recommendationView && <RecommendationCard view={recommendationView} />}
              </div>
            )}

            <SubtaskTreeSection
              subtasks={subtasks}
              onOpenTask={onOpenTaskDetail}
              onCreateSubtask={onCreateSubtask}
            />

            <ActivityTimeline
              taskId={task.id}
              currentUserId={myUserId}
              isManager={isManager}
              isReadOnly={isReadOnly}
              focusedCommentId={
                focusedCommentId && Number.isInteger(focusedCommentId) && focusedCommentId > 0
                  ? focusedCommentId
                  : null
              }
            />
          </div>

          {/* Sidebar Area (30%) */}
          <div className="space-y-6">
            <TaskMetadataSidebar
              projectId={task.projectId}
              projectTimezoneId={projectTimezoneId || task.projectTimezoneId}
              assigneeId={task.assigneeId}
              status={task.status}
              priority={task.priority}
              startDate={task.startDate}
              dueDate={task.dueDate}
              projectMembers={projectMembers}
              labels={task.labels || []}
              requiredSkills={taskDetail.requiredSkills || []}
              isManager={isManager}
              onUpdate={onUpdateTask}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
