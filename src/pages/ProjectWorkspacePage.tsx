import React, { forwardRef, useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentPropsWithoutRef } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import {
  LayoutDashboard,
  FolderKanban,
  ListChecks,
  RefreshCw,
  Search,
  Users,
  PlusCircle,
  Loader2,
  ChevronDown,
  ChevronRight,
  Edit2,
  Clock,
  Activity,
  CheckCircle2,
  CircleDashed,
  FileText,
  Settings,
  Archive,
  ArrowLeftRight,
  ArrowLeft,
  CalendarDays,
  MoreHorizontal,
  Play,
  SquareCheckBig,
  Trash2,
  LogOut,
  BookOpen,
  FolderOpen,
  MessageSquare,
  Video,
  Calendar,
  BarChart3
} from "lucide-react";
import { useLeaveProject } from "@/hooks/useLeaveProject";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useConfirm } from "@/components/ui/confirm-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { createRequestId, getApiErrorMessage } from "@/lib/http";
import {
  formatInstantToProjectDateInput,
  hasObservedTaskVersion,
  isTaskVersionConflictError,
  isValidTaskDateRange as checkTaskDateRange,
} from "@/lib/projectTaskDate";
import { projectService } from "@/services/project.service";
import { taskService } from "@/services/task.service";
import { sprintService } from "@/services/sprint.service";
import { profileService } from "@/services/profile.service";
import { projectStorage } from "@/lib/storage";
import { getTaskTone, TASK_TONE_CLASS } from "@/lib/task-tone";
import { TaskDetailSheet } from "@/components/tasks/TaskDetailSheet";
import { TaskWorkflowDialogs, type ActiveWorkflowDialogKind } from "@/components/tasks/TaskWorkflowDialogs";
import { CompleteSprintDialog } from "@/components/sprints/CompleteSprintDialog";
import type { TaskSidebarPatchPayload } from "@/components/tasks/TaskMetadataSidebar";
import { ProjectKnowledgeTab } from "@/components/knowledge/ProjectKnowledgeTab";
import { ProjectFilesTab } from "@/components/files/ProjectFilesTab";
import { ProjectChatTab } from "@/components/chat/ProjectChatTab";
import { ProjectMeetingsTab } from "@/components/meetings/ProjectMeetingsTab";
import { ProjectCalendarTab } from "@/components/calendar/ProjectCalendarTab";
import { ProjectAnalyticsTab } from "@/components/analytics/ProjectAnalyticsTab";
import type { MyProject, Project, ProjectMember, ProjectSummary } from "@/types/project";
import type { TaskDetailDto, TaskDto, TaskPriority, TaskStatus, TaskWorkflowHistory } from "@/types/task";
import type { BacklogResponse, BoardResponse, SprintDto } from "@/types/sprint";
import type { TimelineResponse, TimelineTaskDto } from "@/types/timeline";

const VALID_TABS = ["overview", "board", "backlog", "timeline", "calendar", "analytics", "knowledge", "files", "chat", "meetings"] as const;
type ViewMode = (typeof VALID_TABS)[number];
type BacklogSortMode = "position" | "createdAt" | "priority";
const VALID_TAB_SET = new Set<string>(VALID_TABS);
const isViewMode = (value: string | undefined): value is ViewMode =>
  value ? VALID_TAB_SET.has(value) : false;

const statusOrder: TaskStatus[] = ["TODO", "IN_PROGRESS", "REVIEW", "DONE"];

const priorityBadgeClass: Record<TaskPriority, string> = {
  URGENT: "border-red-600 bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  HIGH: "border-orange-500/40 text-orange-600 dark:text-orange-300",
  MEDIUM: "border-amber-500/40 text-amber-600 dark:text-amber-300",
  LOW: "border-emerald-500/40 text-emerald-600 dark:text-emerald-300",
};

const priorityScore: Record<TaskPriority, number> = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

const DAY_MS = 24 * 60 * 60 * 1000;

const timelineDateFormatter = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const timelineTickFormatter = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
});

const taskStatusLabel: Record<TaskStatus, string> = {
  TODO: "To do",
  IN_PROGRESS: "In progress",
  REVIEW: "Review",
  DONE: "Done",
};

function parseTimelineDate(value?: string | null) {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

function formatTimelineDate(value?: string | null) {
  const time = parseTimelineDate(value);
  return time === null ? "No date" : timelineDateFormatter.format(new Date(time));
}

function formatTimelineRange(start?: string | null, end?: string | null) {
  const hasStart = parseTimelineDate(start) !== null;
  const hasEnd = parseTimelineDate(end) !== null;

  if (hasStart && hasEnd) return `${formatTimelineDate(start)} - ${formatTimelineDate(end)}`;
  if (hasStart) return `From ${formatTimelineDate(start)}`;
  if (hasEnd) return `Until ${formatTimelineDate(end)}`;
  return "No dates";
}

function isValidTaskDateRange(start?: string | null, due?: string | null, timezoneId?: string) {
  const startDate = formatInstantToProjectDateInput(start, timezoneId);
  const dueDate = formatInstantToProjectDateInput(due, timezoneId);
  return checkTaskDateRange(startDate || null, dueDate || null);
}

const formSchema = z.object({
  title: z.string().min(1, "Title is required").max(100, "Title is too long"),
  description: z.string().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
  assigneeId: z.string().optional(),
  sprintId: z.string().optional(),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
});

const DateInput = forwardRef<HTMLInputElement, ComponentPropsWithoutRef<"input">>(
  ({ className, onChange, value, defaultValue, ...props }, ref) => {
    const [uncontrolledEmpty, setUncontrolledEmpty] = useState(() => !defaultValue);
    const isControlled = value !== undefined;
    const isEmpty = isControlled ? !value : uncontrolledEmpty;

    return (
      <div className="relative">
        <Input
          ref={ref}
          type="date"
          lang="en-GB"
          value={value}
          defaultValue={defaultValue}
          className={`date-input-ddmmyyyy ${isEmpty ? "date-input-empty" : ""} ${className ?? ""}`}
          onChange={(event) => {
            if (!isControlled) {
              setUncontrolledEmpty(!event.currentTarget.value);
            }
            onChange?.(event);
          }}
          {...props}
        />
        {isEmpty && (
          <span className="date-input-placeholder pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base text-muted-foreground md:text-sm">
            dd/mm/yyyy
          </span>
        )}
      </div>
    );
  }
);
DateInput.displayName = "DateInput";

export default function ProjectWorkspacePage() {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { projectId, tabId, taskId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const currentProjectId = Number(projectId);
  const currentTaskId = taskId ? Number(taskId) : null;

  const savedTabKey = currentProjectId ? `taskpilot_proj_${currentProjectId}_tab` : null;
  const getInitialTab = (): ViewMode => {
    if (isViewMode(tabId)) return tabId;
    if (savedTabKey) {
      const saved = sessionStorage.getItem(savedTabKey);
      if (saved && isViewMode(saved)) return saved;
    }
    return "overview";
  };
  const activeTab: ViewMode = isViewMode(tabId) ? tabId : getInitialTab();
  const initialJoinMeetingId = searchParams.get("join") ? Number(searchParams.get("join")) : null;

  const [visitedTabs, setVisitedTabs] = useState<Set<ViewMode>>(() => new Set([activeTab]));

  useEffect(() => {
    if (activeTab && savedTabKey) {
      sessionStorage.setItem(savedTabKey, activeTab);
    }
    setVisitedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab, savedTabKey]);

  const [searchInput, setSearchInput] = useState("");
  const [project, setProject] = useState<Project | null>(null);
  const [myProjects, setMyProjects] = useState<MyProject[]>([]);
  const [projectMembers, setProjectMembers] = useState<ProjectMember[]>([]);
  const [tasks, setTasks] = useState<TaskDto[]>([]);
  const [boardData, setBoardData] = useState<BoardResponse | null>(null);
  const [backlogData, setBacklogData] = useState<BacklogResponse | null>(null);
  const [timelineData, setTimelineData] = useState<TimelineResponse | null>(null);
  const [sprints, setSprints] = useState<SprintDto[]>([]);
  const [projectSummary, setProjectSummary] = useState<ProjectSummary | null>(null);
  const [myUserId, setMyUserId] = useState<number | null>(null);
  const [loadedProjectId, setLoadedProjectId] = useState<number | null>(null);
  const activeProjectIdRef = useRef<number | null>(currentProjectId);
  const projectRouteEpochRef = useRef(0);
  const workspaceLoadEpochRef = useRef(0);
  const tabLoadEpochRef = useRef(0);
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);

  const captureProjectSession = () => {
    const originProjectId = currentProjectId;
    const originTab = activeTab;
    const originRouteEpoch = projectRouteEpochRef.current;
    const isOriginSession = () =>
      activeProjectIdRef.current === originProjectId &&
      projectRouteEpochRef.current === originRouteEpoch;
    return { originProjectId, originTab, isOriginSession };
  };

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createTaskSprintId, setCreateTaskSprintId] = useState<number | null>(null);
  const createIntentRequestIdRef = useRef<string | null>(null);
  const [isSprintDialogOpen, setIsSprintDialogOpen] = useState(false);
  const [isEditSprintDialogOpen, setIsEditSprintDialogOpen] = useState(false);
  const [selectedSprintToEdit, setSelectedSprintToEdit] = useState<SprintDto | null>(null);
  const [sprintToComplete, setSprintToComplete] = useState<SprintDto | null>(null);
  const [isTaskDetailOpen, setIsTaskDetailOpen] = useState(false);
  const [selectedTaskDetail, setSelectedTaskDetail] = useState<TaskDetailDto | null>(null);
  const [boardWorkflowDialog, setBoardWorkflowDialog] = useState<{
    kind: ActiveWorkflowDialogKind;
    task: TaskDto;
    workflow?: TaskWorkflowHistory | null;
  } | null>(null);

  // Member Detail state
  const [selectedMemberForDetail, setSelectedMemberForDetail] = useState<ProjectMember | null>(null);
  const [memberTasks, setMemberTasks] = useState<TaskDto[]>([]);
  const [isLoadingMemberTasks, setIsLoadingMemberTasks] = useState(false);

  // Backlog state
  const [showSubtasks, setShowSubtasks] = useState(false);
  const [expandedTasks, setExpandedTasks] = useState<Set<number>>(new Set());
  const [sortBy, setSortBy] = useState<BacklogSortMode>("position");

  // Overview edit state removed since Settings is canonical

  const myMemberInfo = useMemo(() => projectMembers.find(m => m.userId === myUserId), [projectMembers, myUserId]);
  const { isLeaving, handleLeaveProject: handleLeaveProjectInWorkspace } = useLeaveProject(currentProjectId, projectMembers, myUserId);
  const isManager = myMemberInfo?.role === "MANAGER";
  const isArchived = project?.status === "ARCHIVED";

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { title: "", description: "", priority: "MEDIUM", assigneeId: "unassigned", sprintId: "none" },
  });

  const sprintForm = useForm({
    defaultValues: { name: "", goal: "", startDate: "", endDate: "" },
  });

  const editSprintForm = useForm({
    defaultValues: { name: "", goal: "", startDate: "", endDate: "" },
  });

  // Removed projectForm since it's no longer needed (Settings page is canonical)

  const mergeTasks = (nextTasks: TaskDto[]) => {
    setTasks(prev => Array.from(new Map([...prev, ...nextTasks].map(task => [task.id, task])).values()));
  };

  const updateTaskInAllStates = (taskId: number, payload: Partial<TaskDto>) => {
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...payload } as TaskDto : t));
    setBoardData(prev => {
      if (!prev) return null;
      return {
        ...prev,
        tasks: prev.tasks.map(t => t.id === taskId ? { ...t, ...payload } as TaskDto : t),
      };
    });

    const getSprintSectionId = (section: unknown) => {
      const byNestedSprint = section as { sprint?: { id?: number } };
      const byId = section as { id?: number };
      return byNestedSprint.sprint?.id ?? byId.id;
    };

    const processSprintGroups = <
      TTask extends { id: number },
      TSprint extends { tasks: TTask[] },
      TGroup extends { unscheduledTasks: TTask[]; sprints: TSprint[] }
    >(prev: TGroup): TGroup => {
      const hasSprintIdChange = Object.prototype.hasOwnProperty.call(payload, "sprintId");
      if (!hasSprintIdChange) {
        return {
          ...prev,
          unscheduledTasks: prev.unscheduledTasks.map((task) => task.id === taskId ? { ...task, ...payload } as TTask : task),
          sprints: prev.sprints.map((section) => ({
            ...section,
            tasks: section.tasks.map((task) => task.id === taskId ? { ...task, ...payload } as TTask : task),
          })),
        };
      }

      let targetTask: TTask | null = null;
      const newUnscheduled = prev.unscheduledTasks.filter((task) => {
        if (task.id === taskId) {
          targetTask = { ...task, ...payload } as TTask;
          return false;
        }
        return true;
      });
      const newSprints = prev.sprints.map((section) => ({
        ...section,
        tasks: section.tasks.filter((task) => {
          if (task.id === taskId) {
            targetTask = { ...task, ...payload } as TTask;
            return false;
          }
          return true;
        })
      }));

      if (targetTask) {
        if (payload.sprintId === null || payload.sprintId === undefined) {
          newUnscheduled.push(targetTask);
        } else {
          const targetSprint = newSprints.find(section => getSprintSectionId(section) === payload.sprintId);
          if (targetSprint) targetSprint.tasks.push(targetTask);
          else newUnscheduled.push(targetTask);
        }
      }

      return { ...prev, unscheduledTasks: newUnscheduled, sprints: newSprints };
    };

    setBacklogData(prev => prev ? processSprintGroups(prev) : null);
    setTimelineData(prev => prev ? processSprintGroups(prev) : null);
  };

  const loadBaseData = async (pid: number, isCurrent: () => boolean) => {
    const [projRes, membersRes, sprintRes, summaryRes, profileRes, myProjectsRes] = await Promise.all([
      projectService.getProjectDetail(pid),
      projectService.getProjectMembers(pid),
      sprintService.listSprints(pid),
      projectService.getProjectSummary(pid),
      profileService.getMe(),
      projectService.getMyProjects(0, 100)
    ]);

    if (!isCurrent()) {
      return;
    }

    setProject(projRes.data);
    setProjectMembers(membersRes.data);
    setSprints(sprintRes.data);
    setProjectSummary(summaryRes.data);
    setMyUserId(profileRes.data.id);
    setMyProjects(myProjectsRes.data.content);
  };

  const loadTabData = async (pid: number, tab: ViewMode, isCurrent?: () => boolean) => {
    if (activeProjectIdRef.current !== pid || (isCurrent && !isCurrent())) {
      return;
    }
    const wsEpoch = workspaceLoadEpochRef.current;
    const localTabEpoch = isCurrent ? tabLoadEpochRef.current : ++tabLoadEpochRef.current;
    const stillCurrent =
      isCurrent ??
      (() =>
        activeProjectIdRef.current === pid &&
        workspaceLoadEpochRef.current === wsEpoch &&
        tabLoadEpochRef.current === localTabEpoch);

    if (tab === "board" || tab === "overview" || tab === "calendar") {
      const boardRes = await sprintService.getBoard(pid);
      if (!stillCurrent()) return;
      setBoardData(boardRes.data);
      mergeTasks(boardRes.data?.tasks || []);
      return;
    }

    if (tab === "backlog") {
      const backlogRes = await sprintService.getBacklog(pid);
      if (!stillCurrent()) return;
      setBacklogData(backlogRes.data);
      mergeTasks([
        ...backlogRes.data.unscheduledTasks,
        ...backlogRes.data.sprints.flatMap(section => section.tasks),
      ]);
      return;
    }

    if (tab === "timeline") {
      const timelineRes = await sprintService.getTimeline(pid);
      if (!stillCurrent()) return;
      setTimelineData(timelineRes.data);
    }
  };

  const loadData = async (pid: number) => {
    if (activeProjectIdRef.current !== pid) {
      return;
    }
    const epoch = ++workspaceLoadEpochRef.current;
    tabLoadEpochRef.current += 1;
    const isCurrent = () =>
      activeProjectIdRef.current === pid && workspaceLoadEpochRef.current === epoch;

    setIsLoadingTasks(true);
    try {
      setProject(null);
      setProjectMembers([]);
      setProjectSummary(null);
      setSprints([]);
      setTasks([]);
      setBoardData(null);
      setBacklogData(null);
      setTimelineData(null);
      setLoadedProjectId(null);
      await loadBaseData(pid, isCurrent);
      if (!isCurrent()) return;
      await loadTabData(pid, activeTab, isCurrent);
      if (!isCurrent()) return;
      setLoadedProjectId(pid);
    } catch (error) {
      if (isCurrent()) {
        toast.error(getApiErrorMessage(error));
      }
    } finally {
      if (isCurrent()) {
        setIsLoadingTasks(false);
      }
    }
  };

  const loadProjectOnChange = useEffectEvent(loadData);
  const loadSelectedTab = useEffectEvent(loadTabData);

  useEffect(() => {
    const nextProjectId = Number.isFinite(currentProjectId) && currentProjectId > 0 ? currentProjectId : null;
    activeProjectIdRef.current = nextProjectId;
    projectRouteEpochRef.current += 1;
    if (nextProjectId) {
      void loadProjectOnChange(nextProjectId);
      projectStorage.setLastProjectId(nextProjectId);
    }
    return () => {
      projectRouteEpochRef.current += 1;
      workspaceLoadEpochRef.current += 1;
      tabLoadEpochRef.current += 1;
    };
  }, [currentProjectId]);

  useEffect(() => {
    if (!currentProjectId || loadedProjectId !== currentProjectId) {
      return;
    }

    const wsEpoch = workspaceLoadEpochRef.current;
    const tabEpoch = ++tabLoadEpochRef.current;
    let cancelled = false;
    const isCurrent = () =>
      !cancelled &&
      activeProjectIdRef.current === currentProjectId &&
      workspaceLoadEpochRef.current === wsEpoch &&
      tabLoadEpochRef.current === tabEpoch;

    setIsLoadingTasks(true);
    loadSelectedTab(currentProjectId, activeTab, isCurrent)
      .catch(error => {
        if (isCurrent()) {
          toast.error(getApiErrorMessage(error));
        }
      })
      .finally(() => {
        if (isCurrent()) {
          setIsLoadingTasks(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, currentProjectId, loadedProjectId]);

  useEffect(() => {
    if (!tabId && currentProjectId) {
      navigate(`/projects/${currentProjectId}/${activeTab}`, { replace: true });
    } else if (tabId && !isViewMode(tabId) && currentProjectId) {
      navigate(`/projects/${currentProjectId}/overview`, { replace: true });
    }
  }, [tabId, activeTab, currentProjectId, navigate]);

  const openTaskDetailOnRoute = useEffectEvent((taskId: number) => openTaskDetail(taskId));

  useEffect(() => {
    if (currentTaskId && !isTaskDetailOpen) {
      void openTaskDetailOnRoute(currentTaskId);
    }
  }, [currentTaskId, isTaskDetailOpen]);

  const groupedKanban = useMemo(() => {
    const visibleTasks = boardData?.tasks ?? tasks;
    const filteredVisibleTasks = visibleTasks.filter((task) => {
      const query = searchInput.trim().toLowerCase();
      return query.length === 0 || task.id.toString().includes(query) || task.title.toLowerCase().includes(query);
    });
    return statusOrder.map((status) => ({
      status,
      tasks: filteredVisibleTasks.filter((task) => task.status === status).sort((a, b) => a.position - b.position),
    }));
  }, [boardData, searchInput, tasks]);

  const openCreateTask = (sprintId: number | null) => {
    setCreateTaskSprintId(sprintId);
    createIntentRequestIdRef.current = createRequestId();
    form.setValue("sprintId", sprintId ? String(sprintId) : "none");
    setIsCreateModalOpen(true);
  };

  const onSubmitCreate = async (values: z.infer<typeof formSchema>) => {
    const { originProjectId, isOriginSession } = captureProjectSession();
    try {
      if (!isValidTaskDateRange(values.startDate, values.dueDate, project?.timezoneId)) {
        const message = t("tasks.date_range_error");
        form.setError("startDate", { message });
        form.setError("dueDate", { message });
        toast.error(message);
        return;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unsupported project timezone";
      toast.error(message);
      return;
    }

    try {
      const selectedSprintId = values.sprintId && values.sprintId !== "none"
        ? Number(values.sprintId)
        : createTaskSprintId;
      const requestId = createIntentRequestIdRef.current ?? createRequestId();
      createIntentRequestIdRef.current = requestId;
      await taskService.createTask(
        {
          projectId: originProjectId,
          sprintId: selectedSprintId ?? undefined,
          title: values.title,
          description: values.description,
          priority: values.priority,
          position: 0,
          assigneeId: values.assigneeId && values.assigneeId !== "unassigned" ? Number(values.assigneeId) : undefined,
          startDate: values.startDate || undefined,
          dueDate: values.dueDate || undefined,
          requestId,
        },
        requestId,
      );
      if (!isOriginSession()) return;
      toast.success("Task created successfully");
      setIsCreateModalOpen(false);
      createIntentRequestIdRef.current = null;
      form.reset();
      setCreateTaskSprintId(null);
      void loadData(originProjectId);
    } catch (error) {
      if (!isOriginSession()) return;
      toast.error(getApiErrorMessage(error));
    }
  };

  const onSubmitSprint = async (values: { name: string; goal: string; startDate: string; endDate: string }) => {
    const { originProjectId, isOriginSession } = captureProjectSession();
    try {
      await sprintService.createSprint(originProjectId, {
        name: values.name,
        goal: values.goal || undefined,
        startDate: values.startDate || undefined,
        endDate: values.endDate || undefined,
      });
      if (!isOriginSession()) return;
      toast.success("Sprint created");
      setIsSprintDialogOpen(false);
      sprintForm.reset();
      void loadData(originProjectId);
    } catch (error) {
      if (!isOriginSession()) return;
      toast.error(getApiErrorMessage(error));
    }
  };

  const openEditSprint = (sprint: SprintDto) => {
    setSelectedSprintToEdit(sprint);
    editSprintForm.reset({
      name: sprint.name || "",
      goal: sprint.goal || "",
      startDate: sprint.startDate || "",
      endDate: sprint.endDate || "",
    });
    setIsEditSprintDialogOpen(true);
  };

  const onSubmitEditSprint = async (values: { name: string; goal: string; startDate: string; endDate: string }) => {
    if (!selectedSprintToEdit) return;
    const { originProjectId, isOriginSession } = captureProjectSession();
    try {
      await sprintService.updateSprint(originProjectId, selectedSprintToEdit.id, {
        name: values.name,
        goal: values.goal || undefined,
        startDate: values.startDate || undefined,
        endDate: values.endDate || undefined,
      });
      if (!isOriginSession()) return;
      toast.success("Sprint updated successfully");
      setIsEditSprintDialogOpen(false);
      setSelectedSprintToEdit(null);
      void loadData(originProjectId);
    } catch (error) {
      if (!isOriginSession()) return;
      toast.error(getApiErrorMessage(error));
    }
  };

  const handleSprintAction = async (action: "start" | "complete" | "delete", sprint: SprintDto) => {
    if (action === "complete") {
      setSprintToComplete(sprint);
      return;
    }
    const { originProjectId, isOriginSession } = captureProjectSession();
    try {
      if (action === "start") await sprintService.startSprint(originProjectId, sprint.id);
      if (action === "delete") {
        const isConfirm = await confirm({
          title: t("sprints.delete_title", { defaultValue: "Xóa Sprint" }),
          message: t("sprints.delete_confirm", { defaultValue: "Delete this planning sprint? Tasks will return to Backlog / Unscheduled." }),
          variant: "destructive",
        });
        if (!isConfirm || !isOriginSession()) return;
        await sprintService.deleteSprint(originProjectId, sprint.id);
      }
      if (!isOriginSession()) return;
      toast.success("Sprint updated");
      void loadData(originProjectId);
    } catch (error) {
      if (!isOriginSession()) return;
      toast.error(getApiErrorMessage(error));
    }
  };

  const openTaskDetail = async (taskId: number) => {
    const { isOriginSession } = captureProjectSession();
    try {
      const res = await taskService.getTaskById(taskId);
      if (!isOriginSession()) return;
      setSelectedTaskDetail(res.data);
      setIsTaskDetailOpen(true);
    } catch (error) {
      if (!isOriginSession()) return;
      toast.error(getApiErrorMessage(error));
    }
  };

  const notifyAndRefreshMissingTaskVersion = async (taskId?: number) => {
    const { originProjectId, originTab, isOriginSession } = captureProjectSession();
    toast.error(
      t("tasks.missing_version_error", {
        defaultValue: "Task version is missing or stale. Refreshing latest task details.",
      }),
    );
    if (taskId !== undefined) {
      try {
        const fresh = await taskService.getTaskById(taskId);
        if (!isOriginSession()) return;
        if (selectedTaskDetail?.task.id === taskId) {
          setSelectedTaskDetail(fresh.data);
        }
      } catch {
        // Ignore refresh error after surfacing missing version notice
      }
    }
    if (!isOriginSession()) return;
    void loadTabData(originProjectId, originTab);
  };

  const onUpdateTask = async (payload: TaskSidebarPatchPayload) => {
    if (!selectedTaskDetail) return;
    if (!hasObservedTaskVersion(selectedTaskDetail.task.version)) {
      await notifyAndRefreshMissingTaskVersion(selectedTaskDetail.task.id);
      return;
    }
    const { originProjectId, originTab, isOriginSession } = captureProjectSession();
    const nextStartDate = Object.prototype.hasOwnProperty.call(payload, "startDate")
      ? payload.startDate
      : selectedTaskDetail.task.startDate;
    const nextDueDate = Object.prototype.hasOwnProperty.call(payload, "dueDate")
      ? payload.dueDate
      : selectedTaskDetail.task.dueDate;

    try {
      if (!isValidTaskDateRange(nextStartDate, nextDueDate, project?.timezoneId || selectedTaskDetail.task.projectTimezoneId)) {
        const message = t("tasks.date_range_error");
        toast.error(message);
        throw new Error(message);
      }
    } catch (err) {
      if (err instanceof Error && err.message === t("tasks.date_range_error")) {
        throw err;
      }
      const message = err instanceof Error ? err.message : "Unsupported project timezone";
      toast.error(message);
      throw new Error(message);
    }

    try {
      const updatedRes = await taskService.patchTask(selectedTaskDetail.task.id, {
        ...payload,
        expectedTaskVersion: selectedTaskDetail.task.version,
        requestId: createRequestId(),
      });
      if (!isOriginSession()) return;
      toast.success("Task updated successfully");

      updateTaskInAllStates(selectedTaskDetail.task.id, updatedRes.data);

      const res = await taskService.getTaskById(selectedTaskDetail.task.id);
      if (!isOriginSession()) return;
      setSelectedTaskDetail(res.data);
    } catch (error) {
      if (!isOriginSession()) return;
      toast.error(getApiErrorMessage(error));
      if (isTaskVersionConflictError(error)) {
        try {
          const fresh = await taskService.getTaskById(selectedTaskDetail.task.id);
          if (!isOriginSession()) return;
          setSelectedTaskDetail(fresh.data);
          void loadTabData(originProjectId, originTab);
        } catch {
          // Ignore refresh error after surfacing original conflict
        }
      }
      throw error; // Let the component handle loading states
    }
  };

  const handleDeleteTask = async () => {
    if (!selectedTaskDetail) return;
    if (!hasObservedTaskVersion(selectedTaskDetail.task.version)) {
      await notifyAndRefreshMissingTaskVersion(selectedTaskDetail.task.id);
      return;
    }
    const { originProjectId, originTab, isOriginSession } = captureProjectSession();
    const isConfirm = await confirm({
      title: t("tasks.delete_title", { defaultValue: "Xóa công việc" }),
      message: t("tasks.delete_confirm", { defaultValue: "Are you sure you want to delete this task? This will also delete all subtasks." }),
      variant: "destructive",
    });
    if (!isConfirm || !isOriginSession()) return;

    try {
      await taskService.deleteTask(selectedTaskDetail.task.id, selectedTaskDetail.task.version, createRequestId());
      if (!isOriginSession()) return;
      toast.success("Task deleted successfully");
      setIsTaskDetailOpen(false);
      void loadData(originProjectId);
    } catch (error) {
      if (!isOriginSession()) return;
      toast.error(getApiErrorMessage(error));
      if (isTaskVersionConflictError(error)) {
        void loadTabData(originProjectId, originTab);
      }
    }
  };

  const onCreateSubtask = async (title: string) => {
    if (!selectedTaskDetail) return;
    const { originProjectId, isOriginSession } = captureProjectSession();
    try {
      const requestId = createRequestId();
      await taskService.createTask(
        {
          projectId: originProjectId,
          parentId: selectedTaskDetail.task.id,
          title,
          position: 0,
          requestId,
        },
        requestId,
      );
      if (!isOriginSession()) return;
      toast.success("Subtask created");

      const res = await taskService.getTaskById(selectedTaskDetail.task.id);
      if (!isOriginSession()) return;
      setSelectedTaskDetail(res.data);
      void loadData(originProjectId);
    } catch (error) {
      if (!isOriginSession()) return;
      toast.error(getApiErrorMessage(error));
      throw error;
    }
  };

  // --- NATIVE HTML5 DRAG & DROP ---
  const handleDragStart = (e: React.DragEvent, taskId: number) => {
    if (isArchived) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData("taskId", taskId.toString());
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (isArchived) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = async (e: React.DragEvent, status: TaskStatus) => {
    if (isArchived) return;
    e.preventDefault();
    const taskIdStr = e.dataTransfer.getData("taskId");
    if (!taskIdStr) return;
    const taskId = Number(taskIdStr);

    const task = boardData?.tasks.find((t) => t.id === taskId) ?? tasks.find((t) => t.id === taskId);
    if (!task || task.status === status) return;
    if (!hasObservedTaskVersion(task.version)) {
      await notifyAndRefreshMissingTaskVersion(task.id);
      return;
    }

    // Workflow transitions NEVER bypass via direct moveTaskKanban.
    if (status === "REVIEW") {
      if (task.status !== "IN_PROGRESS") {
        toast.error("Task must be In Progress before submitting for review.");
        return;
      }
      if (task.assigneeId !== myUserId) {
        toast.error("Only the current active assignee can submit this task for review.");
        return;
      }
      setBoardWorkflowDialog({ kind: "submit", task });
      return;
    }

    const { originProjectId, originTab, isOriginSession } = captureProjectSession();
    if (status === "DONE") {
      if (task.status !== "REVIEW") {
        toast.error("Task must be submitted for review before marking Done.");
        return;
      }
      try {
        const wfRes = await taskService.getTaskWorkflow(task.id);
        if (!isOriginSession()) return;
        const wf = wfRes.data;
        if (wf.legacyReviewMissingSubmission) {
          setBoardWorkflowDialog({ kind: "recover_legacy_review", task, workflow: wf });
        } else if (wf.canReview) {
          setBoardWorkflowDialog({ kind: "review", task, workflow: wf });
        } else if (wf.canSelfAttest) {
          setBoardWorkflowDialog({ kind: "self_attest", task, workflow: wf });
        } else if (wf.otherActiveManagersExist) {
          toast.error("Another active manager must independently review this task.");
        } else {
          toast.error("Only an active project manager can complete this review.");
        }
      } catch (error) {
        if (!isOriginSession()) return;
        toast.error(getApiErrorMessage(error));
      }
      return;
    }

    if (task.status === "DONE") {
      if (!isManager) {
        toast.error("Only an active project manager can reopen a DONE task.");
        return;
      }
      setBoardWorkflowDialog({ kind: "reopen", task });
      return;
    }

    if (task.status === "REVIEW") {
      try {
        const wfRes = await taskService.getTaskWorkflow(task.id);
        if (!isOriginSession()) return;
        const wf = wfRes.data;
        if (wf.legacyReviewMissingSubmission) {
          setBoardWorkflowDialog({ kind: "recover_legacy_review", task, workflow: wf });
        } else if (wf.canWithdraw) {
          setBoardWorkflowDialog({ kind: "withdraw", task, workflow: wf });
        } else if (wf.canReview) {
          setBoardWorkflowDialog({ kind: "return", task, workflow: wf });
        } else {
          toast.error("Leaving REVIEW requires submission withdrawal or manager return.");
        }
      } catch (error) {
        if (!isOriginSession()) return;
        toast.error(getApiErrorMessage(error));
      }
      return;
    }

    updateTaskInAllStates(taskId, { status });

    try {
      const updated = await taskService.moveTaskKanban(
        taskId,
        {
          status,
          position: task.position,
          expectedTaskVersion: task.version,
        },
        createRequestId(),
      );
      if (!isOriginSession()) return;
      updateTaskInAllStates(taskId, updated.data);
    } catch (error) {
      if (!isOriginSession()) return;
      toast.error(getApiErrorMessage(error));
      void loadTabData(originProjectId, originTab);
    }
  };

  const handleDropToSprint = async (e: React.DragEvent, sprintId: number | null) => {
    if (isArchived) return;
    e.preventDefault();
    const taskIdStr = e.dataTransfer.getData("taskId");
    if (!taskIdStr) return;
    const taskId = Number(taskIdStr);

    const task = tasks.find((t) => t.id === taskId) ?? boardData?.tasks.find((t) => t.id === taskId);
    if (!task || task.sprintId === sprintId) return;
    if (!hasObservedTaskVersion(task.version)) {
      await notifyAndRefreshMissingTaskVersion(task.id);
      return;
    }

    const { originProjectId, originTab, isOriginSession } = captureProjectSession();
    updateTaskInAllStates(taskId, { sprintId });
    try {
      await taskService.updateTaskSprint(taskId, sprintId, task.version, createRequestId());
      if (!isOriginSession()) return;
      void loadTabData(originProjectId, originTab);
    } catch (error) {
      if (!isOriginSession()) return;
      toast.error(getApiErrorMessage(error));
      void loadTabData(originProjectId, originTab);
    }
  };

  const openMemberDetail = async (member: ProjectMember) => {
    const { originProjectId, isOriginSession } = captureProjectSession();
    setSelectedMemberForDetail(member);
    setIsLoadingMemberTasks(true);
    try {
      const res = await taskService.getTasksByProject(originProjectId);
      if (!isOriginSession()) return;
      setMemberTasks(res.data.filter(t => t.assigneeId === member.userId));
    } catch (err) {
      if (!isOriginSession()) return;
      toast.error(getApiErrorMessage(err));
    } finally {
      if (isOriginSession()) {
        setIsLoadingMemberTasks(false);
      }
    }
  };

  const getAssigneeName = (assigneeId?: number) => {
    if (!assigneeId) return "Unassigned";
    const member = projectMembers.find(m => m.userId === assigneeId);
    return member ? (member.fullName || `User ${member.userId}`) : "Unknown";
  };

  const toggleTaskExpansion = (taskId: number) => {
    setExpandedTasks(prev => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const tasksByParentId = useMemo(() => {
    const grouped = new Map<number | undefined, TaskDto[]>();

    tasks.forEach(task => {
      const parentKey = task.parentId ?? undefined;
      const siblings = grouped.get(parentKey) ?? [];
      siblings.push(task);
      grouped.set(parentKey, siblings);
    });

    grouped.forEach(siblings => {
      siblings.sort((a, b) => a.position - b.position);
    });

    return grouped;
  }, [tasks]);

  const timelineBounds = useMemo(() => {
    const dates: number[] = [];
    const addDate = (value?: string | null) => {
      const time = parseTimelineDate(value);
      if (time !== null) {
        dates.push(time);
      }
    };
    addDate(timelineData?.project?.startDate);
    addDate(timelineData?.project?.endDate);
    timelineData?.sprints.forEach(sprint => {
      addDate(sprint.startDate);
      addDate(sprint.endDate);
      sprint.tasks.forEach(task => {
        addDate(task.startDate);
        addDate(task.dueDate);
      });
    });
    timelineData?.unscheduledTasks.forEach(task => {
      addDate(task.startDate);
      addDate(task.dueDate);
    });
    const now = Date.now();
    if (dates.length === 0) {
      return { min: now - DAY_MS, max: now + DAY_MS * 14 };
    }

    const min = Math.min(...dates);
    const max = Math.max(...dates);
    return { min: min - DAY_MS, max: Math.max(max + DAY_MS, min + DAY_MS * 2) };
  }, [timelineData]);

  const timelineTicks = useMemo(() => {
    const steps = 4;
    return Array.from({ length: steps + 1 }, (_, index) => {
      const ratio = index / steps;
      const time = timelineBounds.min + (timelineBounds.max - timelineBounds.min) * ratio;
      return {
        left: `${ratio * 100}%`,
        label: timelineTickFormatter.format(new Date(time)),
      };
    });
  }, [timelineBounds]);

  const getTimelinePosition = (start?: string | null, end?: string | null) => {
    const startTime = parseTimelineDate(start);
    const endTime = parseTimelineDate(end);
    if (startTime === null || endTime === null) return null;
    const span = timelineBounds.max - timelineBounds.min;
    if (!span || Number.isNaN(span)) return null;
    const safeEndTime = Math.max(endTime, startTime + DAY_MS);
    const left = Math.max(0, Math.min(100, ((startTime - timelineBounds.min) / span) * 100));
    const width = Math.min(Math.max(1.5, 100 - left), Math.max(3, ((safeEndTime - startTime) / span) * 100));
    return { left: `${left}%`, width: `${width}%` };
  };

  const splitTimelineTasks = (items: TimelineTaskDto[]) => {
    const isValidDate = (d?: string | null) => {
      return parseTimelineDate(d) !== null;
    };

    const scheduled = items.filter(task => isValidDate(task.startDate) && isValidDate(task.dueDate))
      .sort((a, b) => new Date(a.startDate!).getTime() - new Date(b.startDate!).getTime());

    return {
      scheduled,
      noDates: items.filter(task => !isValidDate(task.startDate) || !isValidDate(task.dueDate))
    };
  };

  const renderTimelineScale = () => (
    <div className="grid gap-2 px-2 text-[11px] text-muted-foreground md:grid-cols-[minmax(180px,260px)_1fr]">
      <div className="hidden font-medium uppercase tracking-wider md:block">Task</div>
      <div className="relative h-8">
        {timelineTicks.map((tick, index) => (
          <div
            key={tick.left}
            className={`absolute top-0 flex flex-col gap-1 ${index === 0
                ? "translate-x-0 items-start"
                : index === timelineTicks.length - 1
                  ? "-translate-x-full items-end"
                  : "-translate-x-1/2 items-center"
              }`}
            style={{ left: tick.left }}
          >
            <span className="whitespace-nowrap text-[10px] sm:text-[11px]">{tick.label}</span>
            <span className="h-3 w-px bg-border" />
          </div>
        ))}
      </div>
    </div>
  );

  const renderTaskTimelineRow = (task: TimelineTaskDto) => {
    const position = getTimelinePosition(task.startDate, task.dueDate);
    if (!position) return null;
    const taskTone = getTaskTone(task.status, task.dueDate);
    const toneClass = TASK_TONE_CLASS.bar[taskTone];

    return (
      <button
        key={task.id}
        type="button"
        className="group grid w-full gap-2 rounded-md border border-transparent p-2 text-left transition-colors hover:border-border hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:grid-cols-[minmax(180px,260px)_1fr] md:items-center"
        onClick={() => openTaskDetail(task.id)}
        title={`${task.title} - ${formatTimelineRange(task.startDate, task.dueDate)}`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[11px] text-muted-foreground">TP-{task.id}</span>
            <Badge variant="outline" className="h-5 rounded px-1.5 text-[10px] font-medium">
              {taskStatusLabel[task.status]}
            </Badge>
          </div>
          <p className="mt-1 truncate text-sm font-medium text-foreground">{task.title}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{formatTimelineRange(task.startDate, task.dueDate)}</p>
        </div>
        <div className="relative h-9 overflow-hidden rounded-md border border-border/60 bg-muted/20">
          {timelineTicks.map((tick) => (
            <span key={tick.left} className="absolute inset-y-0 w-px bg-border/70" style={{ left: tick.left }} />
          ))}
          <span
            className={`absolute top-1/2 h-5 -translate-y-1/2 rounded border shadow-sm ${toneClass}`}
            style={position}
          />
        </div>
      </button>
    );
  };

  const renderBacklogTask = (task: TaskDto, level = 0) => {
    const subtasks = tasksByParentId.get(task.id) ?? [];
    const hasSubtasks = subtasks.length > 0;
    const isExpanded = showSubtasks || expandedTasks.has(task.id);

    return (
      <div key={task.id} className="flex flex-col">
        <div
          draggable={!isArchived}
          onDragStart={(e) => handleDragStart(e, task.id)}
          className={`group flex items-center justify-between p-3 rounded-md border bg-card hover:border-primary/40 cursor-pointer transition-colors ${level > 0 ? "ml-6 mt-1 border-dashed bg-muted/10 hover:bg-muted/30" : "mt-2 shadow-sm"}`}
          onClick={() => openTaskDetail(task.id)}
        >
          <div className="flex items-center gap-2 flex-1 overflow-hidden">
            {hasSubtasks ? (
              <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 z-10" onClick={(e) => { e.stopPropagation(); toggleTaskExpansion(task.id); }}>
                {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </Button>
            ) : (
              <div className="w-6 shrink-0" />
            )}
            <span className="text-xs text-muted-foreground font-mono w-14 shrink-0">TP-{task.id}</span>
            {level > 0 && <Badge variant="secondary" className="text-[9px] h-4 px-1 py-0 bg-muted-foreground/10 text-muted-foreground border-none font-medium uppercase tracking-wider shrink-0">Subtask</Badge>}
            <span className={`font-medium truncate group-hover:text-primary transition-colors ${level > 0 ? "text-sm text-foreground/80" : ""}`}>{task.title}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0 ml-4">
            {task.labels && task.labels.length > 0 && (
              <div className="flex items-center gap-1 mr-2">
                {task.labels.slice(0, 2).map((label) => (
                  <span key={label.id} className="w-2 h-2 rounded-full" style={{ backgroundColor: label.color }} title={label.name} />
                ))}
                {task.labels.length > 2 && <span className="text-[10px] text-muted-foreground">+{task.labels.length - 2}</span>}
              </div>
            )}
            <div className="flex -space-x-2 mr-2">
              {task.assigneeId && <div title={getAssigneeName(task.assigneeId)} className="h-6 w-6 rounded-full bg-primary/10 border-2 border-card flex items-center justify-center text-[9px] font-bold text-primary shadow-sm">{getAssigneeName(task.assigneeId).substring(0, 2).toUpperCase()}</div>}
            </div>
            <Badge variant="outline" className={`text-[10px] h-5 px-1.5 ${priorityBadgeClass[task.priority]}`}>{task.priority}</Badge>
            <Badge variant="secondary" className="text-[10px] h-5 px-1.5">{task.status}</Badge>
          </div>
        </div>
        {isExpanded && hasSubtasks && (
          <div className="border-l-2 border-muted/50 ml-6 pl-2 mt-1 space-y-1">
            {subtasks.map(sub => renderBacklogTask(sub, level + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen space-y-4 p-2 sm:p-6 md:p-8 flex flex-col">
      {/* HEADER */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between shrink-0">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{project?.name || t("tasks.title", "Workspace")}</h1>

            {/* Project Switcher */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full hover:bg-muted transition-colors">
                  <ChevronDown className="h-5 w-5 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64 max-h-[400px] overflow-y-auto">
                <DropdownMenuLabel className="flex items-center gap-2">
                  <ArrowLeftRight className="h-4 w-4" />
                  Switch Project
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {myProjects.length > 0 ? (
                  myProjects.map((p) => (
                    <DropdownMenuItem
                      key={p.id}
                      onClick={() => navigate(`/projects/${p.id}/${activeTab}`)}
                      className={`flex items-center gap-2 py-2.5 ${p.id === currentProjectId ? "bg-primary/10 font-semibold text-primary" : ""}`}
                    >
                      <div className={`w-2 h-2 rounded-full ${p.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-muted-foreground/30'}`} />
                      <span className="truncate flex-1">{p.name}</span>
                      {p.id === currentProjectId && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                    </DropdownMenuItem>
                  ))
                ) : (
                  <div className="px-2 py-4 text-center text-xs text-muted-foreground italic">No other projects found</div>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/projects")} className="py-2.5 text-primary focus:text-primary focus:bg-primary/5 font-medium">
                  <FolderKanban className="mr-2 h-4 w-4" />
                  See All Projects
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {isArchived && (
              <Badge variant="destructive" className="ml-2 bg-red-500/10 text-red-500 border-red-500/20 hover:bg-red-500/20">
                <Archive className="w-3 h-3 mr-1" /> Archived
              </Badge>
            )}
          </div>
          <p className="text-muted-foreground line-clamp-1">{project?.description || t("tasks.desc", "Manage tasks and subtasks.")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* All Projects Navigation */}
          <Button variant="outline" className="gap-2 shadow-sm border-primary/20 hover:bg-primary/5 text-primary group transition-all" onClick={() => navigate("/projects")}>
            <ArrowLeft className="h-4 w-4 group-hover:-translate-x-0.5 transition-transform" />
            <span className="hidden sm:inline">All Projects</span>
            <span className="sm:hidden">All</span>
          </Button>

          {isManager && (
            <Button variant="outline" className="gap-2 shadow-sm" onClick={() => navigate(`/projects/${currentProjectId}/settings`)}>
              <Settings className="h-4 w-4" />
              Settings
            </Button>
          )}

          <Dialog
            open={isCreateModalOpen}
            onOpenChange={(open) => {
              setIsCreateModalOpen(open);
              if (!open) {
                createIntentRequestIdRef.current = null;
              }
            }}
          >
            <DialogTrigger asChild>
              <Button
                className="gap-2 shadow-sm"
                disabled={isArchived || (activeTab === "board" && boardData?.workflowMode === "SCRUM" && !boardData.activeSprint)}
                onClick={() => openCreateTask(activeTab === "board" && boardData?.workflowMode === "SCRUM" ? boardData.activeSprint?.id ?? null : null)}
              >
                <PlusCircle className="h-4 w-4" />
                Create Task
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create New Task</DialogTitle>
                <DialogDescription>Add a new task to {project?.name}.</DialogDescription>
              </DialogHeader>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmitCreate)} className="space-y-4">
                  <FormField control={form.control} name="title" render={({ field }) => (
                    <FormItem><FormLabel>Title</FormLabel><FormControl><Input placeholder="E.g. Setup database schema" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="description" render={({ field }) => (
                    <FormItem><FormLabel>Description</FormLabel><FormControl><Textarea placeholder="Details about this task..." {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField control={form.control} name="priority" render={({ field }) => (
                      <FormItem><FormLabel>Priority</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select priority" /></SelectTrigger></FormControl>
                          <SelectContent>
                            <SelectItem value="LOW">Low</SelectItem><SelectItem value="MEDIUM">Medium</SelectItem>
                            <SelectItem value="HIGH">High</SelectItem><SelectItem value="URGENT">Urgent</SelectItem>
                          </SelectContent>
                        </Select><FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="assigneeId" render={({ field }) => (
                      <FormItem><FormLabel>Assignee</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Select assignee" /></SelectTrigger></FormControl>
                          <SelectContent>
                            <SelectItem value="unassigned">Unassigned</SelectItem>
                            {projectMembers.map(m => (
                              <SelectItem key={m.userId} value={m.userId.toString()}>{m.fullName || `User ${m.userId}`}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select><FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="sprintId" render={({ field }) => (
                      <FormItem><FormLabel>Sprint</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || "none"}>
                          <FormControl><SelectTrigger><SelectValue placeholder="Backlog / Unscheduled" /></SelectTrigger></FormControl>
                          <SelectContent>
                            <SelectItem value="none">Backlog / Unscheduled</SelectItem>
                            {sprints.filter(sprint => sprint.status !== "COMPLETED").map((sprint) => (
                              <SelectItem key={sprint.id} value={String(sprint.id)}>{sprint.name} - {sprint.status}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField control={form.control} name="startDate" render={({ field }) => (
                      <FormItem><FormLabel>Start Date</FormLabel>
                        <FormControl><DateInput {...field} value={field.value || ""} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="dueDate" render={({ field }) => (
                      <FormItem><FormLabel>Due Date</FormLabel>
                        <FormControl><DateInput {...field} value={field.value || ""} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setIsCreateModalOpen(false)}>Cancel</Button>
                    <Button type="submit" disabled={form.formState.isSubmitting}>
                      {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Create
                    </Button>
                  </DialogFooter>
                </form>
              </Form>
            </DialogContent>
          </Dialog>

          <Dialog open={isSprintDialogOpen} onOpenChange={setIsSprintDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" className="gap-2 shadow-sm shrink-0" disabled={isArchived}>
                <CalendarDays className="h-4 w-4" />
                Create Sprint
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Sprint</DialogTitle>
                <DialogDescription>Add a planning sprint to the backlog.</DialogDescription>
              </DialogHeader>
              <form onSubmit={sprintForm.handleSubmit(onSubmitSprint)} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="sprint-name">Sprint name</Label>
                  <Input id="sprint-name" {...sprintForm.register("name", { required: true })} placeholder="Sprint 1" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sprint-goal">Goal</Label>
                  <Textarea id="sprint-goal" {...sprintForm.register("goal")} placeholder="Build the next focused increment" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="sprint-start">Start date</Label>
                    <DateInput id="sprint-start" {...sprintForm.register("startDate")} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sprint-end">End date</Label>
                    <DateInput id="sprint-end" {...sprintForm.register("endDate")} />
                  </div>
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsSprintDialogOpen(false)}>Cancel</Button>
                  <Button type="submit">Create Sprint</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={isEditSprintDialogOpen} onOpenChange={setIsEditSprintDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Edit Sprint</DialogTitle>
                <DialogDescription>Modify sprint details.</DialogDescription>
              </DialogHeader>
              <form onSubmit={editSprintForm.handleSubmit(onSubmitEditSprint)} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-sprint-name">Sprint name</Label>
                  <Input id="edit-sprint-name" {...editSprintForm.register("name", { required: true })} placeholder="Sprint 1" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-sprint-goal">Goal</Label>
                  <Textarea id="edit-sprint-goal" {...editSprintForm.register("goal")} placeholder="Build the next focused increment" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="edit-sprint-start">Start date</Label>
                    <DateInput id="edit-sprint-start" {...editSprintForm.register("startDate")} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-sprint-end">End date</Label>
                    <DateInput id="edit-sprint-end" {...editSprintForm.register("endDate")} />
                  </div>
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsEditSprintDialogOpen(false)}>Cancel</Button>
                  <Button type="submit">Save Changes</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <CompleteSprintDialog
            open={sprintToComplete !== null}
            projectId={currentProjectId}
            sprint={sprintToComplete}
            onClose={() => setSprintToComplete(null)}
            onCompleted={() => loadData(currentProjectId)}
          />

          <Button type="button" variant="outline" className="gap-2 shadow-sm" onClick={() => void loadData(currentProjectId)}>
            <RefreshCw className={`h-4 w-4 ${isLoadingTasks ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* TABS (View Mode) */}
      <Card className="shrink-0 shadow-sm border-muted/60">
        <CardContent className="flex flex-col gap-4 pt-6 md:flex-row md:items-center md:justify-between">
          <div className="flex overflow-x-auto flex-nowrap items-center gap-2 border-b w-full md:w-auto pb-2 md:pb-0 md:border-b-0 whitespace-nowrap scrollbar-none">
            <Button type="button" variant={activeTab === "overview" ? "secondary" : "ghost"} className={`gap-2 shrink-0 ${activeTab === "overview" ? "bg-muted" : "hover:bg-muted/50"}`} onClick={() => navigate(`/projects/${currentProjectId}/overview`)}>
              <LayoutDashboard className="h-4 w-4" /> Overview
            </Button>
            <Button type="button" variant={activeTab === "board" ? "secondary" : "ghost"} className={`gap-2 shrink-0 ${activeTab === "board" ? "bg-muted" : "hover:bg-muted/50"}`} onClick={() => navigate(`/projects/${currentProjectId}/board`)}>
              <FolderKanban className="h-4 w-4" /> Board
            </Button>
            <Button type="button" variant={activeTab === "backlog" ? "secondary" : "ghost"} className={`gap-2 shrink-0 ${activeTab === "backlog" ? "bg-muted" : "hover:bg-muted/50"}`} onClick={() => navigate(`/projects/${currentProjectId}/backlog`)}>
              <ListChecks className="h-4 w-4" /> Backlog
            </Button>
            <Button type="button" variant={activeTab === "timeline" ? "secondary" : "ghost"} className={`gap-2 shrink-0 ${activeTab === "timeline" ? "bg-muted" : "hover:bg-muted/50"}`} onClick={() => navigate(`/projects/${currentProjectId}/timeline`)}>
              <CalendarDays className="h-4 w-4" /> Timeline
            </Button>
            <Button type="button" variant={activeTab === "calendar" ? "secondary" : "ghost"} className={`gap-2 shrink-0 ${activeTab === "calendar" ? "bg-muted" : "hover:bg-muted/50"}`} onClick={() => navigate(`/projects/${currentProjectId}/calendar`)} data-testid="tab-calendar">
              <Calendar className="h-4 w-4" /> Calendar
            </Button>
            <Button type="button" variant={activeTab === "analytics" ? "secondary" : "ghost"} className={`gap-2 shrink-0 ${activeTab === "analytics" ? "bg-muted" : "hover:bg-muted/50"}`} onClick={() => navigate(`/projects/${currentProjectId}/analytics`)} data-testid="tab-analytics">
              <BarChart3 className="h-4 w-4" /> {t("analytics.tab_title")}
            </Button>
            <Button type="button" variant={activeTab === "knowledge" ? "secondary" : "ghost"} className={`gap-2 shrink-0 ${activeTab === "knowledge" ? "bg-muted" : "hover:bg-muted/50"}`} onClick={() => navigate(`/projects/${currentProjectId}/knowledge`)}>
              <BookOpen className="h-4 w-4" /> {t("knowledge.tab_title")}
            </Button>
            <Button type="button" variant={activeTab === "files" ? "secondary" : "ghost"} className={`gap-2 shrink-0 ${activeTab === "files" ? "bg-muted" : "hover:bg-muted/50"}`} onClick={() => navigate(`/projects/${currentProjectId}/files`)}>
              <FolderOpen className="h-4 w-4" /> Files
            </Button>
            <Button type="button" variant={activeTab === "chat" ? "secondary" : "ghost"} className={`gap-2 shrink-0 ${activeTab === "chat" ? "bg-muted" : "hover:bg-muted/50"}`} onClick={() => navigate(`/projects/${currentProjectId}/chat`)}>
              <MessageSquare className="h-4 w-4" /> Chat
            </Button>
            <Button type="button" variant={activeTab === "meetings" ? "secondary" : "ghost"} className={`gap-2 shrink-0 ${activeTab === "meetings" ? "bg-muted" : "hover:bg-muted/50"}`} onClick={() => navigate(`/projects/${currentProjectId}/meetings`)} data-testid="tab-meetings">
              <Video className="h-4 w-4" /> Meetings
            </Button>
          </div>
          <div className="relative md:w-72">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8 bg-muted/20 border-muted/60 focus-visible:bg-background transition-colors" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search tasks..." />
          </div>
        </CardContent>
      </Card>

      {/* VIEW MODES */}
      <div className="flex-1 bg-transparent relative">
        {isLoadingTasks && !project ? (
          <div className="absolute inset-0 z-10 bg-background/80 flex flex-col items-center justify-center text-muted-foreground transition-all duration-200">
            <Loader2 className="mb-3 h-8 w-8 animate-spin text-primary" />
            <p className="text-sm font-medium">Loading workspace...</p>
          </div>
        ) : (
          <>
            {visitedTabs.has("board") && (
              <div className={`overflow-x-auto pb-4 bg-transparent ${activeTab === "board" ? "block" : "hidden"}`}>
                {boardData?.workflowMode === "SCRUM" && !boardData.activeSprint ? (
                  <Card className="max-w-xl mx-auto mt-20 border-dashed">
                    <CardContent className="p-10 text-center text-muted-foreground">
                      <CircleDashed className="h-10 w-10 mx-auto mb-3 opacity-50" />
                      <p className="font-medium text-foreground">No active sprint.</p>
                      <p className="text-sm mt-1">Start a sprint from Backlog to view work on the board.</p>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="flex min-w-[1000px] gap-5 h-[900px]">
                    {groupedKanban.map((column) => (
                      <div
                        key={column.status}
                        className="flex-1 flex flex-col rounded-xl border border-border/80 bg-card p-3.5 min-w-[300px] shadow-sm"
                        onDragOver={handleDragOver}
                        onDrop={(e) => handleDrop(e, column.status)}
                      >
                        <div className="flex items-center justify-between mb-4 shrink-0 px-1">
                          <div className="flex items-center gap-2.5">
                            <h3 className="text-sm font-semibold tracking-wide">{t(`tasks.col_${column.status.toLowerCase()}`, column.status.replace("_", " "))}</h3>
                            <Badge variant="secondary" className="text-xs bg-background/60">{column.tasks.length}</Badge>
                          </div>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground" disabled={isArchived} onClick={() => openCreateTask(boardData?.workflowMode === "SCRUM" ? boardData.activeSprint?.id ?? null : null)}>
                            <PlusCircle className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 pb-2">
                          {column.tasks.length === 0 && (
                            <div className="rounded-lg border-2 border-dashed border-muted/60 px-3 py-10 flex flex-col items-center justify-center text-xs text-muted-foreground bg-background/30">
                              <FolderKanban className="h-8 w-8 mb-2 opacity-20" />
                              Drop tasks here
                            </div>
                          )}
                          {column.tasks.map((task) => (
                            <div
                              key={task.id}
                              className={`project-task-card space-y-3 rounded-lg border border-border/60 bg-card p-3.5 shadow-sm transition-all group ${!isArchived ? "cursor-grab active:cursor-grabbing hover:border-primary/40 hover:shadow-md" : ""}`}
                              draggable={!isArchived}
                              onDragStart={(e) => handleDragStart(e, task.id)}
                              onClick={() => openTaskDetail(task.id)}
                            >
                              <div className="flex flex-col gap-1.5">
                                {task.parentId && (
                                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground font-medium uppercase tracking-tight">
                                    <span className="opacity-70">Subtask of</span>
                                    <span className="text-primary/70">TP-{task.parentId}</span>
                                  </div>
                                )}
                                <p className="text-sm font-medium leading-snug group-hover:text-primary transition-colors">{task.title}</p>
                              </div>
                              {task.description && <p className="text-xs text-muted-foreground line-clamp-2 mt-1">{task.description}</p>}
                              {task.labels && task.labels.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-2">
                                  {task.labels.map(label => (
                                    <span key={label.id} className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-medium text-white shadow-sm" style={{ backgroundColor: label.color }}>
                                      {label.name}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="flex items-center justify-between text-xs text-muted-foreground mt-3 pt-3 border-t border-border/40">
                                <span className="font-mono text-[10px] bg-muted/50 px-1.5 py-0.5 rounded font-medium">TP-{task.id}</span>
                                <div className="flex items-center gap-2">
                                  {task.assigneeId && <div className="flex items-center gap-1.5"><div className="h-4 w-4 rounded-full bg-primary/10 flex items-center justify-center text-[8px] font-bold text-primary">{getAssigneeName(task.assigneeId).substring(0, 1).toUpperCase()}</div></div>}
                                  <Badge variant="outline" className={`text-[9px] border-none px-1.5 py-0 h-4 ${priorityBadgeClass[task.priority]}`}>
                                    {task.priority}
                                  </Badge>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {visitedTabs.has("overview") && (
              <div className={`pt-2 space-y-6 bg-transparent ${activeTab === "overview" ? "block" : "hidden"}`}>
                <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6">

                  {/* Left Column (Main Info) */}
                  <div className="md:col-span-2 space-y-6">
                    {/* Project Header & Information */}
                    <Card className="shadow-sm border-muted/60 overflow-hidden">
                      <div className="h-2 bg-primary"></div>
                      <CardContent className="p-6">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between border-b pb-6 mb-6 gap-4">
                          <div>
                            <div className="flex items-center gap-3 mb-3">
                              <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{project?.name}</h2>
                              <Badge variant="secondary" className="text-sm px-2 py-0.5">{project?.status}</Badge>
                            </div>

                            <div className="flex flex-wrap items-center gap-4 text-sm mt-4">
                              <div className="flex items-center gap-1.5 text-muted-foreground bg-muted/30 px-2.5 py-1 rounded-md border border-border/40">
                                <span className="font-mono text-xs font-medium text-foreground">PRJ-{project?.id}</span>
                              </div>
                              <div className="flex items-center gap-1.5 text-muted-foreground bg-muted/30 px-2.5 py-1 rounded-md border border-border/40">
                                <span className="font-medium text-foreground">{projectMembers.length}</span> Members
                              </div>
                              {project?.heuristicMode && project.heuristicMode !== 'BALANCED' && (
                                <div className="flex items-center gap-1.5 text-primary bg-primary/5 px-2.5 py-1 rounded-md border border-primary/20">
                                  <span className="font-semibold text-xs tracking-wider uppercase">{project.heuristicMode} MODE</span>
                                </div>
                              )}
                              {project?.startDate && (
                                <div className="flex items-center gap-1.5 text-foreground bg-muted/30 px-2.5 py-1 rounded-md border border-border/40">
                                  <span className="text-muted-foreground">Timeline:</span>
                                  <span className="font-medium">{new Date(project.startDate).toLocaleDateString("en-GB")}</span>
                                  <span className="text-muted-foreground mx-0.5">→</span>
                                  <span className="font-medium">{project?.endDate ? new Date(project.endDate).toLocaleDateString("en-GB") : 'Ongoing'}</span>
                                </div>
                              )}
                            </div>
                          </div>
                          {isManager && !isArchived && (
                            <Button variant="outline" size="sm" onClick={() => navigate(`/projects/${currentProjectId}/settings`)}>
                              <Edit2 className="h-3.5 w-3.5 mr-2" /> Edit Project
                            </Button>
                          )}
                        </div>

                        <div className="prose prose-sm dark:prose-invert max-w-none">
                          <h3 className="text-sm font-semibold flex items-center gap-2 mb-3 text-muted-foreground uppercase tracking-wider"><FileText className="h-4 w-4" /> Description</h3>
                          <div className="bg-muted/10 p-5 rounded-lg border border-border/50 min-h-[120px] text-sm text-foreground/90 whitespace-pre-wrap leading-relaxed">
                            {project?.description || <span className="text-muted-foreground italic">No description provided. Add one to help your team understand the project goals.</span>}
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    {/* Current Sprint */}
                    <Card className="shadow-sm border-muted/60">
                      <CardHeader className="pb-3 border-b border-border/40 bg-muted/10">
                        <CardTitle className="text-sm font-semibold flex items-center gap-2"><Clock className="h-4 w-4 text-primary" /> Current Sprint</CardTitle>
                      </CardHeader>
                      <CardContent className="p-6">
                        {boardData?.activeSprint ? (
                          <div className="space-y-4">
                            <div className="flex items-start justify-between">
                              <div>
                                <h4 className="text-lg font-bold text-foreground">{boardData.activeSprint.name}</h4>
                                <div className="flex items-center gap-2 mt-1">
                                  <Badge variant="default" className="bg-primary/20 text-primary hover:bg-primary/30 border-none">{boardData.activeSprint.status}</Badge>
                                  <span className="text-xs text-muted-foreground">
                                    {boardData.activeSprint.startDate ? new Date(boardData.activeSprint.startDate).toLocaleDateString("en-GB") : ""} - {boardData.activeSprint.endDate ? new Date(boardData.activeSprint.endDate).toLocaleDateString("en-GB") : ""}
                                  </span>
                                </div>
                              </div>
                              <Button variant="outline" size="sm" className="gap-2" onClick={() => navigate(`/projects/${currentProjectId}/board`)}>
                                <FolderKanban className="h-3.5 w-3.5" /> Open Board
                              </Button>
                            </div>
                            {boardData.activeSprint.goal && (
                              <div className="bg-primary/5 border border-primary/10 rounded-lg p-4">
                                <p className="text-xs text-primary font-semibold uppercase tracking-wider mb-1">Sprint Goal</p>
                                <p className="text-sm text-foreground/90">{boardData.activeSprint.goal}</p>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-muted-foreground/20 rounded-xl bg-background/50">
                            <CircleDashed className="h-10 w-10 text-muted-foreground mb-3 opacity-40 animate-spin-slow" />
                            <p className="text-base font-medium">No Active Sprint</p>
                            <p className="text-sm text-muted-foreground mt-1 max-w-xs text-center">Start a sprint from the backlog to track progress here.</p>
                            {isManager && (
                              <Button variant="outline" className="mt-4 gap-2" onClick={() => navigate(`/projects/${currentProjectId}/backlog`)}>
                                <ListChecks className="h-4 w-4" /> Go to Backlog
                              </Button>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    {/* Recent Activity Placeholder */}
                    <Card className="shadow-sm border-muted/60">
                      <CardHeader className="pb-3 border-b border-border/40 bg-muted/10">
                        <CardTitle className="text-sm font-semibold flex items-center gap-2"><Activity className="h-4 w-4 text-primary" /> Recent Activity</CardTitle>
                      </CardHeader>
                      <CardContent className="p-6">
                        <div className="space-y-6 relative before:absolute before:inset-0 before:ml-2 before:-translate-x-px before:h-full before:w-0.5 before:bg-gradient-to-b before:from-primary/20 before:via-muted before:to-transparent">
                          <div className="relative flex items-start gap-4">
                            <div className="flex items-center justify-center w-4 h-4 rounded-full border-2 border-background bg-primary shadow shrink-0 mt-1"></div>
                            <div className="bg-muted/20 p-3 rounded-lg border border-border/50 shadow-sm flex-1">
                              <div className="flex items-center justify-between mb-1">
                                <div className="font-medium text-sm">Project Workspace Initialized</div>
                                <time className="text-xs text-muted-foreground font-mono">{project ? new Date(project.createdAt).toLocaleDateString("en-GB") : ""}</time>
                              </div>
                              <div className="text-xs text-muted-foreground">The project environment is ready for collaboration.</div>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  {/* Right Column (Side Info) */}
                  <div className="space-y-6">
                    {/* Progress Snapshot */}
                    <Card className="shadow-sm border-muted/60">
                      <CardHeader className="pb-3 border-b border-border/40 bg-muted/10">
                        <CardTitle className="text-sm font-semibold flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Progress Snapshot</CardTitle>
                      </CardHeader>
                      <CardContent className="p-5 space-y-5">
                        <div className="flex justify-between items-end">
                          <div>
                            <p className="text-xs text-muted-foreground uppercase font-semibold tracking-wider mb-1">Completion</p>
                            <p className="text-3xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">{projectSummary?.completionRate || 0}%</p>
                          </div>
                        </div>
                        <div className="w-full bg-muted/50 rounded-full h-2.5 overflow-hidden">
                          <div className="bg-emerald-500 h-2.5 rounded-full transition-all duration-1000 ease-out" style={{ width: `${projectSummary?.completionRate || 0}%` }} />
                        </div>
                        <div className="grid grid-cols-2 gap-3 pt-2">
                          <div className="bg-muted/30 p-3 rounded-lg border border-border/40 text-center">
                            <p className="text-xs text-muted-foreground uppercase font-medium mb-1">Total</p>
                            <p className="text-xl font-semibold">{projectSummary?.totalTasks || 0}</p>
                          </div>
                          <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 p-3 rounded-lg text-center">
                            <p className="text-xs uppercase font-medium mb-1 opacity-80">Done</p>
                            <p className="text-xl font-semibold">{projectSummary?.doneTasks || 0}</p>
                          </div>
                          <div className="bg-violet-500/10 border border-violet-500/20 text-violet-700 dark:text-violet-400 p-3 rounded-lg text-center">
                            <p className="text-xs uppercase font-medium mb-1 opacity-80">Review</p>
                            <p className="text-xl font-semibold">{projectSummary?.reviewTasks || 0}</p>
                          </div>
                          <div className="bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 p-3 rounded-lg text-center">
                            <p className="text-xs uppercase font-medium mb-1 opacity-80">In Progress</p>
                            <p className="text-xl font-semibold">{projectSummary?.inProgressTasks || 0}</p>
                          </div>
                          <div className="bg-blue-500/10 border border-blue-500/20 text-blue-700 dark:text-blue-400 p-3 rounded-lg text-center">
                            <p className="text-xs uppercase font-medium mb-1 opacity-80">To Do</p>
                            <p className="text-xl font-semibold">{projectSummary?.todoTasks || 0}</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    {/* Team Members */}
                    <Card className="shadow-sm border-muted/60">
                      <CardHeader className="pb-3 border-b border-border/40 bg-muted/10 flex flex-row items-center justify-between">
                        <CardTitle className="text-sm font-semibold flex items-center gap-2"><Users className="h-4 w-4 text-blue-500" /> Team Members ({projectMembers.length})</CardTitle>
                        {isManager && (
                          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => navigate(`/projects/${currentProjectId}/settings`)}>
                            <Settings className="h-4 w-4 text-muted-foreground hover:text-primary" />
                          </Button>
                        )}
                      </CardHeader>
                      <CardContent className="p-0">
                        <div className="divide-y divide-border/40 max-h-[300px] overflow-y-auto">
                          {projectMembers.map(m => {
                            const displayName = m.fullName || `User ${m.userId}`;
                            const initials = m.fullName
                              ? m.fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
                              : `U${m.userId}`;
                            return (
                              <div
                                key={m.userId}
                                className="flex items-center justify-between p-4 hover:bg-muted/30 transition-colors cursor-pointer"
                                onClick={() => openMemberDetail(m)}
                              >
                                <div className="flex items-center gap-3">
                                  <div className="h-9 w-9 rounded-full bg-muted border border-border/80 flex items-center justify-center text-xs font-semibold text-foreground shrink-0">
                                    {initials}
                                  </div>
                                  <div>
                                    <p className="text-sm font-medium leading-none">
                                      {displayName}
                                      {m.userId === myUserId && <span className="text-muted-foreground font-normal ml-1">(You)</span>}
                                    </p>
                                    {m.email && <p className="text-xs text-muted-foreground mt-1">{m.email}</p>}
                                    <Badge variant={m.role === "MANAGER" ? "default" : "secondary"} className="mt-1.5 text-[9px] h-4 px-1.5">{m.role}</Badge>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </CardContent>
                    </Card>

                    {/* Quick Actions Placeholder */}
                    <Card className="shadow-sm border-border/80 bg-card">
                      <CardContent className="p-5">
                        <h3 className="text-sm font-semibold mb-3 text-primary">Quick Actions</h3>
                        <div className="space-y-2">
                          <Button className="w-full justify-start bg-background hover:bg-muted text-foreground border shadow-sm" variant="outline" disabled={isArchived} onClick={() => openCreateTask(null)}>
                            <PlusCircle className="mr-2 h-4 w-4 text-primary" /> Create Task
                          </Button>
                          <Button className="w-full justify-start bg-background hover:bg-muted text-foreground border shadow-sm" variant="outline" onClick={() => navigate(`/projects/${currentProjectId}/board`)}>
                            <FolderKanban className="mr-2 h-4 w-4 text-primary" /> Open Board
                          </Button>
                          {!isManager && (
                            <Button
                              className="w-full justify-start text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 bg-background border shadow-sm"
                              variant="outline"
                              disabled={isLeaving}
                              onClick={handleLeaveProjectInWorkspace}
                            >
                              <LogOut className="mr-2 h-4 w-4 text-red-500" />
                              {t("projects.leave_title", { defaultValue: "Rời dự án" })}
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                </div>
              </div>
            )}

            {visitedTabs.has("timeline") && (
              <div className={`pt-2 bg-transparent ${activeTab === "timeline" ? "block" : "hidden"}`}>
                <Card className="max-w-6xl mx-auto shadow-sm border-muted/60">
                  <CardHeader className="border-b border-border/40 bg-muted/10">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <CardTitle className="flex items-center gap-2 text-xl">
                          <CalendarDays className="h-5 w-5 text-primary" /> Timeline
                        </CardTitle>
                        <CardDescription className="mt-1">
                          Tasks arranged by start date and due date.
                        </CardDescription>
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {formatTimelineRange(timelineData?.project.startDate, timelineData?.project.endDate)}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-2 sm:p-4 space-y-5">
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><span className={`h-2 w-5 rounded ${TASK_TONE_CLASS.legend.active}`} /> Active</span>
                      <span className="inline-flex items-center gap-1"><span className={`h-2 w-5 rounded ${TASK_TONE_CLASS.legend.done}`} /> Done</span>
                      <span className="inline-flex items-center gap-1"><span className={`h-2 w-5 rounded ${TASK_TONE_CLASS.legend.overdue}`} /> Overdue</span>
                    </div>
                    {timelineData?.sprints.map(sprint => {
                      const sprintPosition = getTimelinePosition(sprint.startDate, sprint.endDate);
                      const { scheduled, noDates } = splitTimelineTasks(sprint.tasks);
                      return (
                        <section key={sprint.id} className="rounded-lg border bg-background/70 p-2 sm:p-4">
                          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between border-b pb-2 sm:pb-0 sm:border-b-0">
                            <div className="flex items-center gap-2">
                              <h3 className="font-semibold">{sprint.name}</h3>
                              <Badge variant={sprint.status === "ACTIVE" ? "default" : "secondary"}>{sprint.status}</Badge>
                            </div>
                            <span className="text-xs text-muted-foreground">{formatTimelineRange(sprint.startDate, sprint.endDate)}</span>
                          </div>
                          <div className="mt-4 space-y-2">
                            {renderTimelineScale()}
                            {sprintPosition && (
                              <div className="grid gap-2 px-2 md:grid-cols-[minmax(180px,260px)_1fr] md:items-center">
                                <div className="text-xs font-medium text-muted-foreground">Sprint dates</div>
                                <div className="relative h-7 overflow-hidden rounded-md border border-border/60 bg-muted/20">
                                  {timelineTicks.map((tick) => (
                                    <span key={tick.left} className="absolute inset-y-0 w-px bg-border/70" style={{ left: tick.left }} />
                                  ))}
                                  <span className="absolute top-1/2 h-4 -translate-y-1/2 rounded border border-border bg-foreground/10" style={sprintPosition} />
                                </div>
                              </div>
                            )}
                            {scheduled.map(renderTaskTimelineRow)}
                            {scheduled.length === 0 && (
                              <p className="px-2 py-3 text-sm text-muted-foreground">No tasks with both start and due dates.</p>
                            )}
                          </div>
                          {noDates.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              <span className="text-xs text-muted-foreground">No dates:</span>
                              {noDates.map(task => (
                                <Button key={task.id} size="sm" variant="outline" className="h-7 text-xs" onClick={() => openTaskDetail(task.id)}>
                                  TP-{task.id} {task.title}
                                </Button>
                              ))}
                            </div>
                          )}
                        </section>
                      );
                    })}
                    {timelineData && (() => {
                      const { scheduled, noDates } = splitTimelineTasks(timelineData.unscheduledTasks);
                      return (
                        <section className="rounded-lg border bg-background/70 p-2 sm:p-4">
                          <div className="flex items-center justify-between">
                            <h3 className="font-semibold">Unscheduled / Backlog</h3>
                            <Badge variant="outline">{timelineData.unscheduledTasks.length} tasks</Badge>
                          </div>
                          <div className="mt-3 space-y-2">
                            {scheduled.length > 0 && renderTimelineScale()}
                            {scheduled.map(renderTaskTimelineRow)}
                            {scheduled.length === 0 && <p className="text-sm text-muted-foreground">No scheduled backlog tasks.</p>}
                          </div>
                          {noDates.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              <span className="text-xs text-muted-foreground">No dates:</span>
                              {noDates.map(task => (
                                <Button key={task.id} size="sm" variant="outline" className="h-7 text-xs" onClick={() => openTaskDetail(task.id)}>
                                  TP-{task.id} {task.title}
                                </Button>
                              ))}
                            </div>
                          )}
                        </section>
                      );
                    })()}
                  </CardContent>
                </Card>
              </div>
            )}

            {visitedTabs.has("backlog") && (
              <div className={`pt-2 bg-transparent ${activeTab === "backlog" ? "block" : "hidden"}`}>
                <Card className="max-w-5xl mx-auto shadow-sm border-muted/60">
                  <CardHeader className="pb-4 border-b border-border/40 bg-muted/10 flex flex-row items-center justify-between flex-wrap gap-4">
                    <div>
                      <CardTitle className="text-xl">Backlog</CardTitle>
                      <CardDescription className="mt-1">Plan your sprints and view all tasks.</CardDescription>
                    </div>
                    <div className="flex items-center gap-3">
                      <Select value={sortBy} onValueChange={(value) => setSortBy(value as BacklogSortMode)}>
                        <SelectTrigger className="w-[180px] h-9 bg-background border shadow-sm">
                          <SelectValue placeholder="Sort by" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="position">Custom Order</SelectItem>
                          <SelectItem value="priority">Priority</SelectItem>
                          <SelectItem value="createdAt">Newest First</SelectItem>
                        </SelectContent>
                      </Select>
                      <div className="flex items-center space-x-2 bg-background px-3 py-1.5 h-9 rounded-md border shadow-sm">
                        <Checkbox id="show-subtasks" checked={showSubtasks} onCheckedChange={(c) => setShowSubtasks(c as boolean)} />
                        <Label htmlFor="show-subtasks" className="text-sm cursor-pointer select-none">Show Subtasks</Label>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-2 sm:p-4">
                    <div className="space-y-4">
                      {!backlogData || (backlogData.unscheduledTasks.length === 0 && backlogData.sprints.length === 0) ? (
                        <div className="text-center p-8 text-muted-foreground border-2 border-dashed rounded-lg bg-muted/10">
                          <ListChecks className="mx-auto h-8 w-8 mb-3 opacity-20" />
                          <p>Backlog is empty. Create tasks to start planning.</p>
                        </div>
                      ) : (
                        <>
                          <section
                            className="rounded-lg border bg-background/60"
                            onDragOver={handleDragOver}
                            onDrop={(e) => handleDropToSprint(e, null)}
                          >
                            <div className="flex items-center justify-between border-b px-4 py-3">
                              <div>
                                <h3 className="font-semibold">Backlog / Unscheduled</h3>
                                <p className="text-xs text-muted-foreground">{backlogData.unscheduledTasks.length} tasks</p>
                              </div>
                              <Button size="sm" variant="outline" className="shrink-0" disabled={isArchived} onClick={() => openCreateTask(null)}>
                                <PlusCircle className="mr-2 h-4 w-4" /> Create Task
                              </Button>
                            </div>
                            <div className="p-3">
                              {backlogData.unscheduledTasks.filter(t => t.parentId == null).length === 0 ? (
                                <p className="p-4 text-sm text-muted-foreground">No unscheduled tasks.</p>
                              ) : (
                                backlogData.unscheduledTasks.filter(t => t.parentId == null).sort((a, b) => {
                                  if (sortBy === "priority") return priorityScore[b.priority] - priorityScore[a.priority];
                                  if (sortBy === "createdAt") return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
                                  return a.position - b.position;
                                }).map(task => renderBacklogTask(task, 0))
                              )}
                            </div>
                          </section>

                          {backlogData.sprints.map(section => (
                            <section
                              key={section.sprint.id}
                              className="rounded-lg border bg-background/60"
                              onDragOver={handleDragOver}
                              onDrop={(e) => handleDropToSprint(e, section.sprint.id)}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="font-semibold">{section.sprint.name}</h3>
                                    <Badge variant={section.sprint.status === "ACTIVE" ? "default" : "secondary"}>{section.sprint.status}</Badge>
                                    <Badge variant="outline">{section.tasks.length} tasks</Badge>
                                    {section.sprint.closureSnapshot && (
                                      <Badge variant="outline" className="text-[11px]">
                                        Done retained: {section.sprint.closureSnapshot.doneTasksRetained} · Carried over: {section.sprint.closureSnapshot.carriedOverTotal}
                                      </Badge>
                                    )}
                                  </div>
                                  <p className="text-xs text-muted-foreground">
                                    {section.sprint.startDate || "No start"} &rarr; {section.sprint.endDate || "No end"}
                                    {section.sprint.goal ? ` · ${section.sprint.goal}` : ""}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  {section.sprint.status !== "COMPLETED" && (
                                    <Button size="sm" variant="outline" className="shrink-0" disabled={isArchived} onClick={() => openCreateTask(section.sprint.id)}>
                                      <PlusCircle className="mr-2 h-4 w-4" /> Create Task
                                    </Button>
                                  )}
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button size="icon" variant="ghost" disabled={isArchived || section.sprint.status === "COMPLETED"}>
                                        <MoreHorizontal className="h-4 w-4" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                      <DropdownMenuItem onClick={() => openEditSprint(section.sprint)}>
                                        <Edit2 className="mr-2 h-4 w-4" /> Edit Sprint
                                      </DropdownMenuItem>
                                      {section.sprint.status === "PLANNING" && (
                                        <>
                                          <DropdownMenuItem onClick={() => handleSprintAction("start", section.sprint)}>
                                            <Play className="mr-2 h-4 w-4" /> Start Sprint
                                          </DropdownMenuItem>
                                          <DropdownMenuItem className="text-red-600" onClick={() => handleSprintAction("delete", section.sprint)}>
                                            <Trash2 className="mr-2 h-4 w-4" /> Delete Sprint
                                          </DropdownMenuItem>
                                        </>
                                      )}
                                      {section.sprint.status === "ACTIVE" && (
                                        <DropdownMenuItem onClick={() => handleSprintAction("complete", section.sprint)}>
                                          <SquareCheckBig className="mr-2 h-4 w-4" /> Complete Sprint
                                        </DropdownMenuItem>
                                      )}
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </div>
                              <div className="p-3">
                                {section.tasks.filter(t => t.parentId == null).length === 0 ? (
                                  <p className="p-4 text-sm text-muted-foreground">No tasks in this sprint.</p>
                                ) : (
                                  section.tasks.filter(t => t.parentId == null).sort((a, b) => a.position - b.position).map(task => renderBacklogTask(task, 0))
                                )}
                              </div>
                            </section>
                          ))}
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
            {visitedTabs.has("calendar") && (
              <div className={activeTab === "calendar" ? "block" : "hidden"}>
                <ProjectCalendarTab
                  projectId={currentProjectId}
                  projectTimezoneId={project?.timezoneId}
                  projectMembers={projectMembers}
                  tasks={tasks}
                  currentUserId={myUserId}
                  onOpenTaskDetail={openTaskDetail}
                />
              </div>
            )}
            {visitedTabs.has("knowledge") && (
              <div className={activeTab === "knowledge" ? "block" : "hidden"}>
                <ProjectKnowledgeTab projectId={currentProjectId} isArchived={isArchived} isManager={isManager} />
              </div>
            )}
            {visitedTabs.has("files") && (
              <div className={activeTab === "files" ? "block" : "hidden"}>
                <ProjectFilesTab projectId={currentProjectId} isArchived={isArchived} isManager={isManager} currentUserId={myUserId} />
              </div>
            )}
            {visitedTabs.has("chat") && (
              <div className={activeTab === "chat" ? "block" : "hidden"}>
                <ProjectChatTab projectId={currentProjectId} isArchived={isArchived} currentUserId={myUserId} />
              </div>
            )}
            {visitedTabs.has("meetings") && (
              <div className={activeTab === "meetings" ? "block" : "hidden"}>
                <ProjectMeetingsTab projectId={currentProjectId} isArchived={isArchived} currentUserId={myUserId} initialJoinMeetingId={initialJoinMeetingId} />
              </div>
            )}
            {visitedTabs.has("analytics") && (
              <div className={activeTab === "analytics" ? "block" : "hidden"}>
                <ProjectAnalyticsTab
                  key={currentProjectId}
                  projectId={currentProjectId}
                  sprints={loadedProjectId === currentProjectId ? sprints : []}
                  projectTimezoneId={loadedProjectId === currentProjectId ? project?.timezoneId : undefined}
                />
              </div>
            )}
          </>
        )}
      </div>

      {/* TASK DETAIL SHEET (GitHub Issue / Linear Panel Style) */}
      <TaskDetailSheet
        isOpen={isTaskDetailOpen}
        onOpenChange={setIsTaskDetailOpen}
        taskDetail={selectedTaskDetail}
        projectMembers={projectMembers}
        projectTimezoneId={project?.timezoneId}
        onDeleteTask={isArchived ? () => { } : handleDeleteTask}
        onUpdateTask={isArchived ? async () => { } : onUpdateTask}
        onCreateSubtask={isArchived ? async () => { } : onCreateSubtask}
        onWorkflowChanged={async () => {
          const { originProjectId, originTab, isOriginSession } = captureProjectSession();
          if (selectedTaskDetail) {
            try {
              const fresh = await taskService.getTaskById(selectedTaskDetail.task.id);
              if (!isOriginSession()) return;
              setSelectedTaskDetail(fresh.data);
            } catch {
              // Ignore detail refresh failure if task was moved/changed
            }
          }
          if (!isOriginSession()) return;
          void loadTabData(originProjectId, originTab);
          void loadData(originProjectId);
        }}
        onOpenTaskDetail={openTaskDetail}
        isManager={isManager}
        currentUserId={myUserId}
        isReadOnly={isArchived}
      />

      {boardWorkflowDialog && (
        <TaskWorkflowDialogs
          openKind={boardWorkflowDialog.kind}
          onClose={() => setBoardWorkflowDialog(null)}
          task={boardWorkflowDialog.task}
          workflow={boardWorkflowDialog.workflow}
          onSuccess={async () => {
            await Promise.all([
              loadTabData(currentProjectId, activeTab),
              loadData(currentProjectId),
            ]);
          }}
          onVersionConflict={async () => {
            await loadTabData(currentProjectId, activeTab);
          }}
        />
      )}

      {/* MEMBER DETAIL DIALOG */}
      <Dialog open={!!selectedMemberForDetail} onOpenChange={(open) => !open && setSelectedMemberForDetail(null)}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Member Details</DialogTitle>
          </DialogHeader>
          {selectedMemberForDetail && (
            <div className="space-y-6">
              <div className="flex items-center gap-4">
                <div className="h-16 w-16 rounded-full bg-muted border border-border/80 flex items-center justify-center text-xl font-bold text-foreground shrink-0">
                  {selectedMemberForDetail.fullName
                    ? selectedMemberForDetail.fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
                    : `U${selectedMemberForDetail.userId}`}
                </div>
                <div>
                  <h3 className="text-xl font-semibold">
                    {selectedMemberForDetail.fullName || `User ${selectedMemberForDetail.userId}`}
                    {selectedMemberForDetail.userId === myUserId && <span className="text-muted-foreground font-normal ml-2 text-sm">(You)</span>}
                  </h3>
                  {selectedMemberForDetail.email && <p className="text-sm text-muted-foreground">{selectedMemberForDetail.email}</p>}
                  <Badge variant={selectedMemberForDetail.role === "MANAGER" ? "default" : "secondary"} className="mt-2 text-[10px]">{selectedMemberForDetail.role}</Badge>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-semibold mb-3 flex items-center justify-between">
                  Assigned Tasks
                  <Badge variant="outline" className="text-xs">{memberTasks.length}</Badge>
                </h4>
                {isLoadingMemberTasks ? (
                  <div className="space-y-2 p-1 animate-pulse">
                    <div className="h-12 bg-muted/40 rounded-md" />
                    <div className="h-12 bg-muted/40 rounded-md" />
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                    {memberTasks.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center p-4">No tasks assigned in this project.</p>
                    ) : (
                      memberTasks.map(task => (
                        <div
                          key={task.id}
                          className="p-3 border rounded-md hover:bg-muted/50 cursor-pointer transition-colors"
                          onClick={() => {
                            setSelectedMemberForDetail(null);
                            openTaskDetail(task.id);
                          }}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-mono text-muted-foreground">TSK-{task.id}</span>
                            <div className="flex gap-1.5">
                              <Badge variant="outline" className="text-[10px]">{task.status.replace("_", " ")}</Badge>
                              <Badge variant="outline" className={`text-[10px] ${priorityBadgeClass[task.priority]}`}>{task.priority}</Badge>
                            </div>
                          </div>
                          <p className="text-sm font-medium line-clamp-1">{task.title}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
