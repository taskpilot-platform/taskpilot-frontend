import type { ProjectMeetingDto } from "@/types/meeting";
import type { MyProject } from "@/types/project";
import type { TaskDto } from "@/types/task";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import GlobalCalendarPage from "@/pages/GlobalCalendarPage";
import { ProjectCalendarTab } from "@/components/calendar/ProjectCalendarTab";
import { ScheduleMeetingDialog } from "@/components/calendar/ScheduleMeetingDialog";
import { projectService } from "@/services/project.service";
import { meetingService } from "@/services/meeting.service";
import ProjectWorkspacePage from "@/pages/ProjectWorkspacePage";
import { Routes, Route } from "react-router-dom";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";
import { isSupportedProjectTimezone } from "@/lib/projectTaskDate";

// Mocks
globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock("@/services/project.service", () => ({
  projectService: {
    getMyProjects: vi.fn(),
    getProjectMembers: vi.fn().mockResolvedValue({ data: [] }),
    getProjectDetail: vi.fn().mockResolvedValue({
      data: {
        id: 100,
        name: "Web App Core",
        description: "Core project",
        isArchived: false,
        myRole: "MANAGER",
      },
    }),
    getProjectSummary: vi.fn().mockResolvedValue({
      data: {
        totalTasks: 10,
        doneTasks: 5,
        reviewTasks: 0,
        inProgressTasks: 3,
        todoTasks: 2,
      },
    }),
  },
}));

vi.mock("@/services/task.service", () => ({
  taskService: {
    getTasksByProject: vi.fn().mockResolvedValue({ data: [] }),
  },
}));

vi.mock("@/services/sprint.service", () => ({
  sprintService: {
    listSprints: vi.fn().mockResolvedValue({ data: [] }),
    getBoard: vi.fn().mockResolvedValue({ data: { tasks: [], workflowMode: "KANBAN" } }),
    getBacklog: vi.fn().mockResolvedValue({ data: { unscheduledTasks: [], sprints: [] } }),
    getTimeline: vi.fn().mockResolvedValue({ data: { tasks: [] } }),
  },
}));

vi.mock("@/services/profile.service", () => ({
  profileService: {
    getMe: vi.fn().mockResolvedValue({
      data: { id: 1, email: "test@example.com", fullName: "Test User" },
    }),
  },
}));

vi.mock("@/services/meeting.service", () => ({
  meetingService: {
    getMeetings: vi.fn(),
    createMeeting: vi.fn(),
  },
}));

function resolveRuntimeProjectTimezone(): string {
  const runtimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return isSupportedProjectTimezone(runtimeZone) ? runtimeZone : "UTC";
}

const TEST_PROJECT_TIMEZONE = resolveRuntimeProjectTimezone();

function todayAtLocalTime(hour: number, minute = 0): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute).toISOString();
}

const mockMeetings: ProjectMeetingDto[] = [
  {
    id: 1,
    title: "Sprint Planning & Outlook Sync",
    description: "Discuss upcoming sprint",
    status: "SCHEDULED",
    hostId: 1,
    hostName: "Alice Lead",
    activeParticipantsCount: 3,
    projectId: 100,
    roomName: "fixture-room",
    totalParticipantsCount: 4,
    recordingEnabled: false,
    startedAt: "",
    scheduledStartTime: todayAtLocalTime(10),
    scheduledEndTime: todayAtLocalTime(11),
    isHost: false,
  },
  {
    id: 2,
    title: "Daily Standup",
    description: "Daily standup meeting",
    status: "ACTIVE",
    hostId: 1,
    hostName: "Alice Lead",
    activeParticipantsCount: 4,
    projectId: 100,
    roomName: "fixture-room",
    totalParticipantsCount: 4,
    recordingEnabled: false,
    startedAt: new Date().toISOString(),
    scheduledStartTime: todayAtLocalTime(9),
    scheduledEndTime: todayAtLocalTime(9, 30),
    isHost: false,
  },
];

const mockTasks: TaskDto[] = [
  {
    id: 101,
    title: "Integrate Teams Calendar API",
    status: "IN_PROGRESS",
    priority: "HIGH",
    dueDate: todayAtLocalTime(18),
    projectTimezoneId: TEST_PROJECT_TIMEZONE,
    assigneeId: 1,
    position: 1,
    projectId: 100,
    difficultyLevel: 3,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    version: 1,
  },
];

describe("Calendar & Teams/Outlook Scheduling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const projects: MyProject[] = [
      { id: 100, name: "Web App Core", description: "Core web app" },
      { id: 200, name: "Mobile App Flutter", description: "Mobile client" },
    ].map((row) => ({ ...row, status: "ACTIVE", myRole: "MANAGER", timezoneId: "UTC",
      startDate: null, endDate: null, joinedAt: "2026-10-01T00:00:00Z" }));
    vi.mocked(projectService.getMyProjects).mockResolvedValue({
      status: 200, message: "OK", data: { content: projects, totalPages: 1,
        totalElements: 2, number: 0, size: 10, first: true, last: true },
    });
    vi.mocked(meetingService.getMeetings).mockResolvedValue(mockMeetings);
  });

  describe("GlobalCalendarPage", () => {
    it("renders page header and project dropdown", async () => {
      render(
        <MemoryRouter initialEntries={["/calendar?project=100"]}>
          <GlobalCalendarPage />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId("global-calendar-page")).toBeInTheDocument();
      });

      expect(screen.getByTestId("global-calendar-project-select")).toBeInTheDocument();
      expect(screen.getByTestId("project-calendar-tab")).toBeInTheDocument();
    });
  });

  describe("ProjectCalendarTab", () => {
    it("renders Agenda view with both meetings and tasks due today", async () => {
      render(
        <ProjectCalendarTab
          projectId={100}
          projectTimezoneId={TEST_PROJECT_TIMEZONE}
          tasks={mockTasks}
          currentUserId={1}
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId("project-calendar-tab")).toBeInTheDocument();
      });

      // Meeting check
      expect(await screen.findByText("Sprint Planning & Outlook Sync")).toBeInTheDocument();
      // Task check
      expect(screen.getByText("Integrate Teams Calendar API")).toBeInTheDocument();

      // Switch to Month view
      const monthBtn = screen.getByTestId("calendar-month-view-btn");
      fireEvent.click(monthBtn);
      expect(screen.getByTestId("calendar-month-view-btn")).toHaveClass("font-semibold");
    });
  });

  describe("ScheduleMeetingDialog", () => {
    it("allows scheduling a future meeting with date/time", async () => {
      vi.mocked(meetingService.createMeeting).mockResolvedValue({
        id: 3,
        title: "Sprint Review",
        description: "Review sprint deliverables",
        status: "SCHEDULED",
        hostId: 1,
            hostName: "Alice Lead",
        activeParticipantsCount: 1,
        projectId: 100,
    roomName: "fixture-room",
    totalParticipantsCount: 4,
        recordingEnabled: false,
        startedAt: "",
        scheduledStartTime: "2026-10-10T10:00:00Z",
        scheduledEndTime: "2026-10-10T11:00:00Z",
            isHost: true,
      });

      const onCreated = vi.fn();
      const onOpenChange = vi.fn();

      render(
        <ScheduleMeetingDialog
          projectId={100}
          isOpen={true}
          onOpenChange={onOpenChange}
          onMeetingCreated={onCreated}
        />
      );

      expect(screen.getByTestId("schedule-meeting-title-input")).toBeInTheDocument();
      expect(screen.getByTestId("submit-schedule-meeting-btn")).toBeInTheDocument();

      // Enter title
      fireEvent.change(screen.getByTestId("schedule-meeting-title-input"), {
        target: { value: "Sprint Review" },
      });

      fireEvent.click(screen.getByTestId("submit-schedule-meeting-btn"));

      await waitFor(() => {
        expect(meetingService.createMeeting).toHaveBeenCalledWith(
          100,
          expect.objectContaining({
            title: "Sprint Review",
          })
        );
      });
    });
  });

  describe("ProjectWorkspacePage Tab Keep-Alive & Calendar", () => {
    it("renders workspace tabs, switches to Calendar, and preserves visited tabs", async () => {
      render(
        <ConfirmProvider>
          <MemoryRouter initialEntries={["/projects/100/overview"]}>
            <Routes>
              <Route path="/projects/:projectId" element={<ProjectWorkspacePage />} />
              <Route path="/projects/:projectId/:tabId" element={<ProjectWorkspacePage />} />
            </Routes>
          </MemoryRouter>
        </ConfirmProvider>
      );

      // Verify workspace loaded
      await waitFor(() => {
        expect(screen.getAllByText("Web App Core")[0]).toBeInTheDocument();
      });

      // Verify Calendar tab button exists
      const calendarTabBtn = screen.getByTestId("tab-calendar");
      expect(calendarTabBtn).toBeInTheDocument();

      // Click Calendar tab
      fireEvent.click(calendarTabBtn);

      await waitFor(() => {
        expect(screen.getByTestId("project-calendar-tab")).toBeInTheDocument();
      });

      // Switch to Meetings tab
      const meetingsTabBtn = screen.getByTestId("tab-meetings");
      fireEvent.click(meetingsTabBtn);

      await waitFor(() => {
        expect(screen.getByTestId("project-meetings-tab")).toBeInTheDocument();
      });

      // Verify Calendar tab was not unmounted (Keep-Alive), it is kept in DOM
      expect(screen.getByTestId("project-calendar-tab")).toBeInTheDocument();
    });
  });
});
