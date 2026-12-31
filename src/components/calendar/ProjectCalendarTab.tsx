import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { meetingService } from "@/services/meeting.service";
import { localDayKey, parseLocalDayKey } from "@/lib/calendarDay";
import {
  addDaysToKey,
  formatUtcDateRangeLabel,
  getIsoWeekNumber,
  getMonthTitleFromKey,
  getWeekDays,
} from "@/lib/calendarGrid";
import { formatInstantToProjectDateInput } from "@/lib/projectTaskDate";
import { useIsMobile } from "@/hooks/useIsMobile";
import { usePreferencesStore } from "@/stores/preferences.store";
import { getApiErrorMessage } from "@/lib/http";
import { ScheduleMeetingDialog } from "./ScheduleMeetingDialog";
import { CalendarToolbar } from "./CalendarToolbar";
import { CalendarMiniMonth } from "./CalendarMiniMonth";
import { CalendarTimeGridView } from "./CalendarTimeGridView";
import { CalendarMonthView } from "./CalendarMonthView";
import { CalendarAgendaView } from "./CalendarAgendaView";
import { MobileCalendarHeader } from "./MobileCalendarHeader";
import { LiveMeetingRoom } from "@/components/meetings/LiveMeetingRoom";
import type { ProjectMeetingDto } from "@/types/meeting";
import type { TaskDto } from "@/types/task";
import type { ProjectMember } from "@/types/project";
import type { CalendarDefaultView, CalendarTimeScale } from "@/types/preferences";

interface ProjectCalendarTabProps {
  projectId: number;
  projectTimezoneId?: string;
  projectMembers?: ProjectMember[];
  tasks?: TaskDto[];
  currentUserId?: number | null;
  onOpenTaskDetail?: (taskId: number) => void;
  hideTitle?: boolean;
}

export function ProjectCalendarTab({
  projectId,
  projectTimezoneId,
  projectMembers = [],
  tasks = [],
  currentUserId,
  onOpenTaskDetail,
}: ProjectCalendarTabProps) {
  const { t, i18n } = useTranslation();
  const isMobile = useIsMobile();

  // Read saved defaults strictly from Zustand store (never fetch directly so unit tests remain isolated).
  const preferredView = usePreferencesStore((s) => s.preferences.calendarDefaultView);
  const preferredScale = usePreferencesStore((s) => s.preferences.calendarTimeScale);

  const [meetingsState, setMeetingsState] = useState<{
    projectId: number;
    items: ProjectMeetingDto[];
  }>({ projectId, items: [] });
  const [userSelectedView, setUserSelectedView] = useState<CalendarDefaultView | null>(null);
  const [userTimeScale, setUserTimeScale] = useState<CalendarTimeScale | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [isMeetingNow, setIsMeetingNow] = useState(false);
  const [joinedMeetingState, setJoinedMeetingState] = useState<{
    projectId: number;
    meetingId: number;
  } | null>(null);
  const meetingsRequestSeqRef = useRef(0);
  const activeProjectIdRef = useRef(projectId);

  const rawViewMode: CalendarDefaultView = userSelectedView ?? preferredView ?? "AGENDA";
  const effectiveView: CalendarDefaultView =
    isMobile && (rawViewMode === "WEEK" || rawViewMode === "WORK_WEEK" || rawViewMode === "MONTH")
      ? "DAY"
      : rawViewMode;
  const timeScale: CalendarTimeScale = userTimeScale ?? preferredScale ?? 60;

  const meetings = useMemo(
    () => (meetingsState.projectId === projectId ? meetingsState.items : []),
    [meetingsState, projectId],
  );
  const joinedMeetingId =
    joinedMeetingState?.projectId === projectId ? joinedMeetingState.meetingId : null;

  useEffect(() => {
    activeProjectIdRef.current = projectId;
  }, [projectId]);

  const [showMeetings, setShowMeetings] = useState(true);
  const [showTasks, setShowTasks] = useState(true);

  const fetchProjectMeetings = useCallback(
    async (targetProjectId: number, isCancelled?: () => boolean) => {
      const seq = ++meetingsRequestSeqRef.current;
      try {
        const data = await meetingService.getMeetings(targetProjectId);
        if (
          isCancelled?.() ||
          activeProjectIdRef.current !== targetProjectId ||
          meetingsRequestSeqRef.current !== seq
        ) {
          return;
        }
        setMeetingsState({
          projectId: targetProjectId,
          items: Array.isArray(data) ? data : [],
        });
      } catch (err) {
        if (
          isCancelled?.() ||
          activeProjectIdRef.current !== targetProjectId ||
          meetingsRequestSeqRef.current !== seq
        ) {
          return;
        }
        console.warn("Failed to load meetings for calendar", err);
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    async function run() {
      await fetchProjectMeetings(projectId, () => cancelled);
    }
    void run();
    return () => {
      cancelled = true;
      meetingsRequestSeqRef.current += 1;
    };
  }, [projectId, fetchProjectMeetings]);

  const todayStr = localDayKey(new Date());
  const selectedDateStr = useMemo(() => localDayKey(selectedDate), [selectedDate]);

  const meetingsByDay = useMemo(() => {
    const grouped = new Map<string, ProjectMeetingDto[]>();
    for (const meeting of meetings) {
      const key = localDayKey(meeting.scheduledStartTime || meeting.startedAt);
      if (!key) continue;
      const bucket = grouped.get(key);
      if (bucket) bucket.push(meeting);
      else grouped.set(key, [meeting]);
    }
    return grouped;
  }, [meetings]);

  const { tasksByDay, taskTimezoneError } = useMemo(() => {
    const grouped = new Map<string, TaskDto[]>();
    let firstZoneError: string | null = null;
    for (const task of tasks) {
      if (!task.dueDate) continue;
      let key = "";
      try {
        key = formatInstantToProjectDateInput(task.dueDate, task.projectTimezoneId || projectTimezoneId);
      } catch (err) {
        if (!firstZoneError) {
          firstZoneError = err instanceof Error ? err.message : "Unsupported project timezone";
        }
        continue;
      }
      if (!key) continue;
      const bucket = grouped.get(key);
      if (bucket) bucket.push(task);
      else grouped.set(key, [task]);
    }
    return { tasksByDay: grouped, taskTimezoneError: firstZoneError };
  }, [tasks, projectTimezoneId]);

  const tasksWithDueDateCount = useMemo(
    () => tasks.filter((task) => Boolean(task.dueDate)).length,
    [tasks],
  );

  const visibleWeekKeys = useMemo(() => {
    if (effectiveView === "WORK_WEEK") return getWeekDays(selectedDateStr, true);
    if (effectiveView === "WEEK") return getWeekDays(selectedDateStr, false);
    return [selectedDateStr];
  }, [effectiveView, selectedDateStr]);

  const periodLabel = useMemo(() => {
    if (effectiveView === "MONTH" || effectiveView === "AGENDA") {
      return getMonthTitleFromKey(selectedDateStr, i18n.language);
    }
    if (effectiveView === "WEEK" || effectiveView === "WORK_WEEK") {
      const range = formatUtcDateRangeLabel(visibleWeekKeys, i18n.language);
      const weekNum = getIsoWeekNumber(selectedDateStr);
      return `${range} (${t("calendar.week_label", { num: weekNum, defaultValue: `Tuần ${weekNum}` })})`;
    }
    return formatUtcDateRangeLabel([selectedDateStr], i18n.language);
  }, [effectiveView, selectedDateStr, visibleWeekKeys, i18n.language, t]);

  const selectDayKey = (dayKey: string, switchToAgenda = false) => {
    const parsed = parseLocalDayKey(dayKey);
    if (!parsed) return;
    setSelectedDate(parsed);
    if (switchToAgenda) {
      setUserSelectedView("AGENDA");
    }
  };

  const handlePrevPeriod = () => {
    if (effectiveView === "MONTH" || effectiveView === "AGENDA") {
      setSelectedDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
    } else if (effectiveView === "WEEK" || effectiveView === "WORK_WEEK") {
      selectDayKey(addDaysToKey(selectedDateStr, -7));
    } else {
      selectDayKey(addDaysToKey(selectedDateStr, -1));
    }
  };

  const handleNextPeriod = () => {
    if (effectiveView === "MONTH" || effectiveView === "AGENDA") {
      setSelectedDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
    } else if (effectiveView === "WEEK" || effectiveView === "WORK_WEEK") {
      selectDayKey(addDaysToKey(selectedDateStr, 7));
    } else {
      selectDayKey(addDaysToKey(selectedDateStr, 1));
    }
  };

  const handleMeetingCreated = (newMeeting: ProjectMeetingDto, autoJoin?: boolean) => {
    setMeetingsState((prev) => ({
      projectId,
      items: [newMeeting, ...(prev.projectId === projectId ? prev.items : [])],
    }));
    if (autoJoin) {
      setJoinedMeetingState({ projectId, meetingId: newMeeting.id });
    }
  };

  const handleMeetNow = async (title: string) => {
    if (isMeetingNow) return;
    setIsMeetingNow(true);
    try {
      const created = await meetingService.createMeeting(projectId, {
        title,
        recordingEnabled: false,
      });
      handleMeetingCreated(created, true);
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setIsMeetingNow(false);
    }
  };

  if (joinedMeetingId) {
    return (
      <LiveMeetingRoom
        projectId={projectId}
        meetingId={joinedMeetingId}
        currentUserId={currentUserId ?? 0}
        onLeave={() => {
          setJoinedMeetingState(null);
          void fetchProjectMeetings(projectId);
        }}
        onEndMeeting={() => {
          setJoinedMeetingState(null);
          void fetchProjectMeetings(projectId);
        }}
      />
    );
  }

  const isTodaySelected = selectedDateStr === todayStr;

  const renderMainView = () => {
    if (effectiveView === "MONTH") {
      return (
        <CalendarMonthView
          selectedDateStr={selectedDateStr}
          todayStr={todayStr}
          meetingsByDay={meetingsByDay}
          tasksByDay={tasksByDay}
          showMeetings={showMeetings}
          showTasks={showTasks}
          onSelectDay={(dk) => selectDayKey(dk, true)}
        />
      );
    }
    if (effectiveView === "WEEK" || effectiveView === "WORK_WEEK" || effectiveView === "DAY") {
      return (
        <CalendarTimeGridView
          dayKeys={effectiveView === "DAY" ? [selectedDateStr] : visibleWeekKeys}
          todayStr={todayStr}
          timeScale={timeScale}
          meetingsByDay={meetingsByDay}
          tasksByDay={tasksByDay}
          showMeetings={showMeetings}
          showTasks={showTasks}
          isMobile={isMobile}
          onJoinMeeting={(id) => setJoinedMeetingState({ projectId, meetingId: id })}
          onOpenTaskDetail={onOpenTaskDetail}
        />
      );
    }
    return (
      <CalendarAgendaView
        selectedDateStr={selectedDateStr}
        todayStr={todayStr}
        projectTimezoneId={projectTimezoneId}
        meetingsByDay={meetingsByDay}
        tasksByDay={tasksByDay}
        showMeetings={showMeetings}
        showTasks={showTasks}
        isMobile={isMobile}
        onJoinMeeting={(id) => setJoinedMeetingState({ projectId, meetingId: id })}
        onOpenTaskDetail={onOpenTaskDetail}
        onOpenSchedule={() => setIsScheduleOpen(true)}
      />
    );
  };

  return (
    <div
      className="flex flex-col rounded-xl border border-border/70 bg-card dark:bg-[#141414] overflow-hidden shadow-xs min-h-[560px]"
      data-testid="project-calendar-tab"
    >
      {taskTimezoneError && (
        <div
          role="alert"
          className="rounded-none border-b border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {taskTimezoneError}
        </div>
      )}

      {/* Render ONE layout only (desktop OR mobile) to keep DOM and testids unambiguous */}
      {isMobile ? (
        <div className="flex flex-col flex-1 min-h-0">
          <MobileCalendarHeader
            selectedDateStr={selectedDateStr}
            todayStr={todayStr}
            effectiveView={effectiveView === "DAY" ? "DAY" : "AGENDA"}
            meetingsByDay={meetingsByDay}
            tasksByDay={tasksByDay}
            onSelectView={(v) => setUserSelectedView(v)}
            onSelectDay={(dk) => selectDayKey(dk)}
            onPrevWeek={() => selectDayKey(addDaysToKey(selectedDateStr, -7))}
            onNextWeek={() => selectDayKey(addDaysToKey(selectedDateStr, 7))}
            onOpenSchedule={() => setIsScheduleOpen(true)}
          />
          {renderMainView()}
        </div>
      ) : (
        <div className="flex flex-1 min-h-0">
          {isSidebarOpen && (
            <CalendarMiniMonth
              selectedDateStr={selectedDateStr}
              todayStr={todayStr}
              viewMode={effectiveView}
              meetingsByDay={meetingsByDay}
              tasksByDay={tasksByDay}
              showMeetings={showMeetings}
              showTasks={showTasks}
              meetingsCount={meetings.length}
              tasksCount={tasksWithDueDateCount}
              onToggleMeetings={setShowMeetings}
              onToggleTasks={setShowTasks}
              onSelectDay={(dk) => selectDayKey(dk)}
              onPrevMonth={() =>
                setSelectedDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
              }
              onNextMonth={() =>
                setSelectedDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
              }
              onCollapseSidebar={() => setIsSidebarOpen(false)}
            />
          )}

          <div className="flex flex-col flex-1 min-w-0">
            <CalendarToolbar
              viewMode={effectiveView}
              timeScale={timeScale}
              periodLabel={periodLabel}
              isTodaySelected={isTodaySelected}
              isSidebarOpen={isSidebarOpen}
              onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
              onToday={() => setSelectedDate(new Date())}
              onPrev={handlePrevPeriod}
              onNext={handleNextPeriod}
              onSelectView={(v) => setUserSelectedView(v)}
              onSelectTimeScale={(s) => setUserTimeScale(s)}
              onOpenSchedule={() => setIsScheduleOpen(true)}
              onMeetNow={handleMeetNow}
              isMeetingNow={isMeetingNow}
            />
            {renderMainView()}
          </div>
        </div>
      )}

      <ScheduleMeetingDialog
        isOpen={isScheduleOpen}
        onOpenChange={setIsScheduleOpen}
        projectId={projectId}
        projectMembers={projectMembers}
        onMeetingCreated={handleMeetingCreated}
        defaultDate={selectedDateStr}
      />
    </div>
  );
}
