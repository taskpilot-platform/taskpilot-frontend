import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  MessagesSquare,
  Search,
  FolderKanban,
  Hash,
  Plus,
  Users,
  Video,
  Calendar,
  FileText,
  SquarePen,
  ChevronDown,
  ChevronRight,
  PanelLeft,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProjectChatTab } from "@/components/chat/ProjectChatTab";
import { CustomGroupChatView } from "@/components/chat/CustomGroupChatView";
import { CreateGroupChatModal } from "@/components/chat/CreateGroupChatModal";
import { TeamRoomChatView } from "@/components/chat/TeamRoomChatView";
import { CreateTeamRoomModal } from "@/components/chat/CreateTeamRoomModal";
import { ProjectFilesTab } from "@/components/files/ProjectFilesTab";
import { ProjectMeetingsTab } from "@/components/meetings/ProjectMeetingsTab";
import { formatSidebarTime } from "@/components/chat/messageGrouping";
import { projectService } from "@/services/project.service";
import { profileService } from "@/services/profile.service";
import { teamChatService } from "@/services/team-chat.service";
import { projectStorage } from "@/lib/storage";
import { isCustomChatDemoEnabled } from "@/lib/features";
import { useAuthStore } from "@/stores/auth.store";
import {
  customChatStorage,
  type CustomGroupChat,
} from "@/lib/custom-chat-storage";
import type { TeamChatRoomDto } from "@/types/collab";
import type { MyProject } from "@/types/project";
import type { UserProfile } from "@/types/user";
import type { ProjectMeetingDto } from "@/types/meeting";

type ConversationType = "PROJECT" | "GROUP" | "TEAM_ROOM";
type ChatViewTab = "chat" | "files" | "meetings";
type FilterType = "ALL" | "UNREAD" | "CHANNELS" | "CHATS";

export default function GlobalChatPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const navigate = useNavigate();
  const customChatEnabled = isCustomChatDemoEnabled();

  const accessToken = useAuthStore((state) => state.accessToken);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const authUserId = useAuthStore((state) => state.user?.id ?? null);
  const hadAuthSessionRef = useRef(
    Boolean(accessToken || isAuthenticated || authUserId),
  );
  const loadSeqRef = useRef(0);

  // User state
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);

  // Projects, Persistent DB Team Rooms & optional local Custom Groups state
  const [projects, setProjects] = useState<MyProject[]>([]);
  const [teamRooms, setTeamRooms] = useState<TeamChatRoomDto[]>([]);
  const [customGroups, setCustomGroups] = useState<CustomGroupChat[]>([]);

  // Active Selection State
  const [activeType, setActiveType] = useState<ConversationType>("PROJECT");
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [selectedTeamRoomId, setSelectedTeamRoomId] = useState<number | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ChatViewTab>("chat");

  // Filters, Sections, In-chat Search & Modals
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<FilterType>("ALL");
  const [chatsExpanded, setChatsExpanded] = useState(true);
  const [channelsExpanded, setChannelsExpanded] = useState(true);
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatSearchQuery, setInChatSearchQuery] = useState("");
  const [activeProjectMeeting, setActiveProjectMeeting] = useState<ProjectMeetingDto | null>(null);
  const [pendingJoinMeetingId, setPendingJoinMeetingId] = useState<number | null>(null);
  const inChatSearchInputRef = useRef<HTMLInputElement>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isMobileChannelListOpen, setIsMobileChannelListOpen] = useState(false);
  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
  const [isCreateTeamRoomOpen, setIsCreateTeamRoomOpen] = useState(false);
  const [isMembersModalOpen, setIsMembersModalOpen] = useState(false);

  const sessionKey = authUserId
    ? `u:${authUserId}`
    : accessToken
      ? "tok"
      : "anon";

  // Clear in-chat search and active meeting state whenever switching conversations
  useEffect(() => {
    setInChatSearchOpen(false);
    setInChatSearchQuery("");
    setActiveProjectMeeting(null);
    setPendingJoinMeetingId(null);
  }, [activeType, selectedProjectId, selectedTeamRoomId, selectedGroupId]);

  useEffect(() => {
    if (inChatSearchOpen) {
      setTimeout(() => inChatSearchInputRef.current?.focus(), 0);
    }
  }, [inChatSearchOpen]);

  // Clear transient state immediately on logout/session termination
  useEffect(() => {
    if (accessToken || isAuthenticated || authUserId) {
      hadAuthSessionRef.current = true;
      return;
    }
    if (hadAuthSessionRef.current) {
      hadAuthSessionRef.current = false;
      loadSeqRef.current += 1;
      setProfile(null);
      setCurrentUserId(null);
      setProjects([]);
      setTeamRooms([]);
      setCustomGroups([]);
      setActiveType("PROJECT");
      setSelectedProjectId(null);
      setSelectedTeamRoomId(null);
      setSelectedGroupId(null);
      setSearchQuery("");
      setInChatSearchOpen(false);
      setInChatSearchQuery("");
      setIsCreateGroupOpen(false);
      setIsCreateTeamRoomOpen(false);
      setIsMembersModalOpen(false);
      setIsMobileChannelListOpen(false);
      setIsLoading(false);
    }
  }, [accessToken, isAuthenticated, authUserId]);

  // 1. Fetch User Profile, Projects & (only if demo enabled) scoped Custom Groups
  useEffect(() => {
    let isMounted = true;
    const seq = ++loadSeqRef.current;

    async function loadData() {
      setIsLoading(true);
      if (seq > 1) {
        setProfile(null);
        setCurrentUserId(null);
        setProjects([]);
        setTeamRooms([]);
        setCustomGroups([]);
        setSelectedProjectId(null);
        setSelectedTeamRoomId(null);
        setSelectedGroupId(null);
        setIsCreateGroupOpen(false);
        setIsCreateTeamRoomOpen(false);
        setIsMembersModalOpen(false);
      }

      try {
        const listRoomsFn =
          typeof teamChatService?.listRooms === "function"
            ? teamChatService.listRooms().catch(() => ({ data: [] }))
            : Promise.resolve({ data: [] });
        const [profileRes, projectsRes, roomsRes] = await Promise.all([
          profileService.getMe().catch(() => null),
          projectService.getMyProjects(0, 50).catch(() => ({ data: { content: [] } })),
          listRoomsFn,
        ]);

        if (!isMounted || seq !== loadSeqRef.current) return;

        let uId: number | null = null;
        if (profileRes?.data?.id) {
          uId = profileRes.data.id;
          setCurrentUserId(uId);
          setProfile(profileRes.data);
        } else {
          setCurrentUserId(null);
          setProfile(null);
        }

        const projectList: MyProject[] =
          (Array.isArray(projectsRes?.data) ? projectsRes.data : projectsRes?.data?.content) ?? [];

        setProjects(projectList);
        const roomList: TeamChatRoomDto[] = Array.isArray(roomsRes?.data)
          ? roomsRes.data
          : [];
        setTeamRooms(roomList);

        if (customChatEnabled && uId) {
          setCustomGroups(customChatStorage.getGroups(uId));
        } else {
          setCustomGroups([]);
        }
      } finally {
        if (isMounted && seq === loadSeqRef.current) {
          setIsLoading(false);
        }
      }
    }

    void loadData();

    return () => {
      isMounted = false;
    };
  }, [customChatEnabled, sessionKey]);

  // 2. Synchronize selection from route params & query params on the mounted page
  useEffect(() => {
    if (isLoading) return;

    const queryRoom = searchParams.get("room");
    const parsedRoomId = queryRoom ? Number.parseInt(queryRoom, 10) : NaN;
    if (Number.isFinite(parsedRoomId) && teamRooms.some((r) => r.id === parsedRoomId)) {
      setActiveType("TEAM_ROOM");
      setSelectedTeamRoomId(parsedRoomId);
      setSelectedProjectId(null);
      setSelectedGroupId(null);
      setIsMobileChannelListOpen(false);
      return;
    }

    const queryGroup = customChatEnabled ? searchParams.get("group") : null;
    if (
      customChatEnabled &&
      queryGroup &&
      customGroups.some((g) => g.id === queryGroup)
    ) {
      setActiveType("GROUP");
      setSelectedGroupId(queryGroup);
      setSelectedProjectId(null);
      setSelectedTeamRoomId(null);
      setIsMobileChannelListOpen(false);
      return;
    }

    const queryProject = routeProjectId || searchParams.get("project");
    const parsedQueryId = queryProject ? Number.parseInt(queryProject, 10) : NaN;

    if (
      Number.isFinite(parsedQueryId) &&
      projects.some((p) => p.id === parsedQueryId)
    ) {
      setActiveType("PROJECT");
      setSelectedProjectId(parsedQueryId);
      setSelectedGroupId(null);
      setSelectedTeamRoomId(null);
      projectStorage.setLastProjectId(parsedQueryId);
      setIsMobileChannelListOpen(false);
      return;
    }

    const storedId = projectStorage.getLastProjectId();
    if (storedId && projects.some((p) => p.id === storedId)) {
      setActiveType("PROJECT");
      setSelectedProjectId(storedId);
      setSelectedGroupId(null);
      setSelectedTeamRoomId(null);
      return;
    }

    if (projects.length > 0) {
      setActiveType("PROJECT");
      setSelectedProjectId(projects[0].id);
      setSelectedGroupId(null);
      setSelectedTeamRoomId(null);
      return;
    }

    if (teamRooms.length > 0) {
      setActiveType("TEAM_ROOM");
      setSelectedTeamRoomId(teamRooms[0].id);
      setSelectedProjectId(null);
      setSelectedGroupId(null);
      return;
    }

    if (customChatEnabled && customGroups.length > 0) {
      setActiveType("GROUP");
      setSelectedGroupId(customGroups[0].id);
      setSelectedProjectId(null);
      setSelectedTeamRoomId(null);
      return;
    }

    setActiveType("PROJECT");
    setSelectedProjectId(null);
    setSelectedTeamRoomId(null);
    setSelectedGroupId(null);
  }, [
    isLoading,
    routeProjectId,
    searchParams,
    projects,
    teamRooms,
    customGroups,
    customChatEnabled,
  ]);

  // Selection handlers
  const handleSelectProject = (id: number) => {
    setActiveType("PROJECT");
    setSelectedProjectId(id);
    setSelectedTeamRoomId(null);
    setSelectedGroupId(null);
    projectStorage.setLastProjectId(id);
    setIsMobileChannelListOpen(false);
    if (routeProjectId) {
      navigate(`/chat/${id}`);
    } else {
      setSearchParams({ project: String(id) });
    }
  };

  const handleSelectTeamRoom = (roomId: number) => {
    setActiveType("TEAM_ROOM");
    setSelectedTeamRoomId(roomId);
    setSelectedProjectId(null);
    setSelectedGroupId(null);
    setActiveTab("chat");
    setTeamRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, unreadCount: 0 } : r)));
    setIsMobileChannelListOpen(false);
    if (routeProjectId) {
      navigate(`/chat?room=${roomId}`);
    } else {
      setSearchParams({ room: String(roomId) });
    }
  };

  const handleTeamRoomCreated = (newRoom: TeamChatRoomDto) => {
    setTeamRooms((prev) => [newRoom, ...prev.filter((r) => r.id !== newRoom.id)]);
    handleSelectTeamRoom(newRoom.id);
  };

  const handleSelectGroup = (id: string) => {
    if (!customChatEnabled) return;
    setActiveType("GROUP");
    setSelectedGroupId(id);
    setSelectedProjectId(null);
    setSelectedTeamRoomId(null);
    setIsMobileChannelListOpen(false);
    if (routeProjectId) {
      navigate(`/chat?group=${encodeURIComponent(id)}`);
    } else {
      setSearchParams({ group: id });
    }
  };

  const handleGroupCreated = (newGroup: CustomGroupChat) => {
    if (!customChatEnabled) return;
    setCustomGroups((prev) => [newGroup, ...prev]);
    setActiveType("GROUP");
    setSelectedGroupId(newGroup.id);
    setSelectedProjectId(null);
    setSelectedTeamRoomId(null);
    if (routeProjectId) {
      navigate(`/chat?group=${encodeURIComponent(newGroup.id)}`);
    } else {
      setSearchParams({ group: newGroup.id });
    }
  };

  // Selected entities
  const selectedProject =
    activeType === "PROJECT"
      ? projects.find((p) => p.id === selectedProjectId) || null
      : null;

  const selectedTeamRoom =
    activeType === "TEAM_ROOM"
      ? teamRooms.find((r) => r.id === selectedTeamRoomId) || null
      : null;

  const selectedGroup =
    customChatEnabled && activeType === "GROUP"
      ? customGroups.find((g) => g.id === selectedGroupId) || null
      : null;

  // Filtering & sorting
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const isSearching = normalizedSearch.length > 0;

  const sortedTeamRooms = useMemo(() => {
    return teamRooms.slice().sort((a, b) => {
      const aMs = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const bMs = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      if (Number.isFinite(bMs) && Number.isFinite(aMs) && bMs !== aMs) {
        return bMs - aMs;
      }
      return 0;
    });
  }, [teamRooms]);

  const filteredTeamRooms = sortedTeamRooms.filter((r) => {
    if (isSearching && !r.name.toLowerCase().includes(normalizedSearch)) {
      return false;
    }
    if (filterType === "UNREAD") {
      const isActiveRoom = activeType === "TEAM_ROOM" && selectedTeamRoomId === r.id;
      return (r.unreadCount ?? 0) > 0 || isActiveRoom;
    }
    return true;
  });

  const filteredGroups = customChatEnabled
    ? customGroups.filter((g) => {
        if (filterType === "UNREAD") return false;
        return !isSearching || g.name.toLowerCase().includes(normalizedSearch);
      })
    : [];

  const filteredProjects = projects.filter((p) => {
    if (filterType === "UNREAD") return false;
    return !isSearching || p.name.toLowerCase().includes(normalizedSearch);
  });

  const showChatsSection =
    (filterType === "ALL" || filterType === "CHATS" || filterType === "UNREAD") &&
    (teamRooms.length > 0 || customChatEnabled || filterType === "CHATS" || filterType === "UNREAD");

  const showChannelsSection =
    filterType === "ALL" || filterType === "CHANNELS";

  const isChatsOpen = isSearching || chatsExpanded;
  const isChannelsOpen = isSearching || channelsExpanded;

  const activeTitle =
    activeType === "PROJECT"
      ? selectedProject?.name
      : activeType === "TEAM_ROOM"
        ? selectedTeamRoom?.name
        : selectedGroup?.name;

  if (isLoading) {
    return (
      <div
        className="h-[calc(100vh-56px)] md:h-screen w-full flex overflow-hidden bg-background animate-pulse"
        data-testid="global-chat-loading"
      >
        <div className="hidden md:flex md:w-[300px] lg:w-[320px] flex-col border-r border-border/60 bg-[#F5F5F5] dark:bg-[#1F1F1F] p-4 space-y-4 shrink-0">
          <div className="h-6 w-20 bg-muted rounded" />
          <div className="h-8 bg-muted rounded-md" />
          <div className="flex gap-1.5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-6 w-14 bg-muted rounded-full" />
            ))}
          </div>
          <div className="space-y-2 pt-2">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 bg-muted/70 rounded-md" />
            ))}
          </div>
        </div>
        <div className="flex-1 flex flex-col">
          <div className="h-[52px] border-b border-border/60 px-4 flex items-center gap-3">
            <div className="h-8 w-8 rounded-full bg-muted" />
            <div className="h-5 w-48 bg-muted rounded" />
          </div>
          <div className="flex-1 mx-auto w-full max-w-[920px] p-6 space-y-4">
            <div className="h-12 w-2/3 bg-muted/50 rounded-lg" />
            <div className="h-12 w-1/2 bg-muted/50 rounded-lg ml-auto" />
            <div className="h-12 w-3/5 bg-muted/50 rounded-lg" />
          </div>
        </div>
      </div>
    );
  }

  if (
    projects.length === 0 &&
    teamRooms.length === 0 &&
    (!customChatEnabled || customGroups.length === 0)
  ) {
    return (
      <div
        className="h-[calc(100vh-56px)] md:h-screen w-full flex flex-col items-center justify-center p-8 text-center bg-background"
        data-testid="global-chat-empty"
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#E8EBFA] dark:bg-[#3D3E66] text-[#5B5FC7] dark:text-[#C5C8FF]">
          <MessagesSquare className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-bold tracking-tight mb-2 text-foreground">
          {t("chat.no_channels_title", { defaultValue: "Chưa có kênh trò chuyện nào" })}
        </h2>
        <p className="max-w-md text-sm text-muted-foreground mb-6">
          {t("chat.no_channels_desc", {
            defaultValue:
              "Bạn cần tham gia hoặc tạo một dự án để bắt đầu trò chuyện thời gian thực với đồng nghiệp.",
          })}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {currentUserId && (
            <Button
              onClick={() => setIsCreateTeamRoomOpen(true)}
              className="gap-2 bg-[#5B5FC7] hover:bg-[#4F52B2] text-white dark:bg-[#7F85F5] dark:hover:bg-[#6E74E6] dark:text-[#1F1F1F]"
              data-testid="btn-open-create-team-room"
            >
              <Plus className="h-4 w-4" />
              <span>{t("chat.new_group_btn", { defaultValue: "Tạo nhóm mới" })}</span>
            </Button>
          )}
          {customChatEnabled && currentUserId && (
            <Button
              variant="outline"
              onClick={() => setIsCreateGroupOpen(true)}
              className="gap-2"
              data-testid="btn-open-create-group"
            >
              <Plus className="h-4 w-4" />
              <span>Demo Local Group</span>
            </Button>
          )}
          <Button variant="outline" onClick={() => navigate("/projects")} className="gap-2">
            <FolderKanban className="h-4 w-4" />
            <span>{t("chat.go_to_projects", { defaultValue: "Đi đến trang Dự án" })}</span>
          </Button>
        </div>

        <CreateTeamRoomModal
          isOpen={isCreateTeamRoomOpen}
          onClose={() => setIsCreateTeamRoomOpen(false)}
          onCreated={handleTeamRoomCreated}
          currentUserId={currentUserId}
        />

        {customChatEnabled && (
          <CreateGroupChatModal
            isOpen={isCreateGroupOpen}
            onClose={() => setIsCreateGroupOpen(false)}
            onCreated={handleGroupCreated}
            currentUserId={currentUserId}
            currentUserName={profile?.fullName || "Tôi"}
            currentUserEmail={profile?.email || ""}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className="h-[calc(100vh-56px)] md:h-screen w-full flex overflow-hidden bg-background relative"
      data-testid="global-chat-page"
    >
      {/* Left Sidebar: MS Teams 2.0 Rail */}
      <aside
        className={`absolute inset-y-0 left-0 z-30 w-72 md:w-[300px] lg:w-[320px] shrink-0 flex flex-col bg-[#F5F5F5] dark:bg-[#1F1F1F] border-r border-border/60 transition-transform duration-200 md:static md:translate-x-0 ${
          isMobileChannelListOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
        }`}
        data-testid="global-chat-sidebar"
      >
        {/* Sidebar Header Row */}
        <div className="h-[52px] px-4 flex items-center justify-between border-b border-border/40 shrink-0">
          <h1 className="text-[18px] font-bold tracking-tight text-foreground">
            {t("chat.tab_chat", { defaultValue: "Chat" })}
          </h1>

          <div className="flex items-center gap-1">
            {customChatEnabled && currentUserId && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsCreateGroupOpen(true)}
                className="h-7 px-2 text-[11px] gap-1"
                data-testid="btn-open-create-group"
                title="Demo Local Group"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Demo</span>
              </Button>
            )}
            {currentUserId && (
              <button
                type="button"
                onClick={() => setIsCreateTeamRoomOpen(true)}
                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                title={t("chat.new_group_btn", { defaultValue: "Tạo nhóm mới" })}
                aria-label={t("chat.new_group_btn", { defaultValue: "Tạo nhóm mới" })}
                data-testid="btn-open-create-team-room"
              >
                <SquarePen className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsMobileChannelListOpen(false)}
              className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 md:hidden"
              aria-label="Đóng danh sách"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Always-Mounted Search Input */}
        <div className="px-3 pt-2.5 pb-2 shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <Input
              placeholder={
                customChatEnabled
                  ? t("chat.search_placeholder", { defaultValue: "Tìm kiếm kênh, nhóm..." })
                  : t("chat.search_channels_placeholder", { defaultValue: "Tìm kiếm kênh dự án..." })
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 h-8 text-xs bg-white dark:bg-[#292929] border-border/60 rounded-md focus-visible:ring-1 focus-visible:ring-[#5B5FC7] dark:focus-visible:ring-[#7F85F5]"
              data-testid="project-search-input"
            />
          </div>
        </div>

        {/* 4 MS Teams Pill Filters */}
        <div className="px-3 pb-2 flex items-center gap-1.5 flex-wrap shrink-0">
          {(
            [
              { id: "ALL", label: t("chat.filter_all", { defaultValue: "All" }) },
              { id: "UNREAD", label: t("chat.filter_unread", { defaultValue: "Unread" }) },
              { id: "CHANNELS", label: t("chat.filter_channels", { defaultValue: "Channels" }) },
              { id: "CHATS", label: t("chat.filter_chats", { defaultValue: "Chats" }) },
            ] as const
          ).map((pill) => {
            const isActive = filterType === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilterType(pill.id)}
                className={`px-2.5 py-1 rounded-full text-[11.5px] border transition-colors ${
                  isActive
                    ? "bg-[#E8EBFA] text-[#5B5FC7] border-[#5B5FC7]/40 dark:bg-[#3D3E66] dark:text-[#C5C8FF] dark:border-[#7F85F5]/50 font-medium"
                    : "bg-background/80 text-muted-foreground border-border/70 hover:bg-background hover:text-foreground"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        {/* Collapsible Sections */}
        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-2 min-h-0">
          {/* SECTION 1: Chats (Team Rooms + optional Custom Groups) */}
          {showChatsSection && (
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => setChatsExpanded((prev) => !prev)}
                className="w-full px-2 py-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
              >
                {isChatsOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {t("chat.chats_section", { defaultValue: "Chats" })}
                </span>
              </button>

              {isChatsOpen && (
                <div className="space-y-0.5">
                  {filteredTeamRooms.length === 0 && filteredGroups.length === 0 && (
                    <div className="px-3 py-2 text-xs text-muted-foreground">
                      {t("chat.no_conversations_found", {
                        defaultValue: "Không tìm thấy cuộc trò chuyện phù hợp",
                      })}
                    </div>
                  )}

                  {filteredTeamRooms.map((room) => {
                    const isSelected = activeType === "TEAM_ROOM" && room.id === selectedTeamRoomId;
                    const hasUnread = (room.unreadCount ?? 0) > 0 && !isSelected;
                    const timeLabel = formatSidebarTime(room.lastMessageAt);
                    return (
                      <button
                        key={room.id}
                        type="button"
                        onClick={() => handleSelectTeamRoom(room.id)}
                        className={`w-full text-left flex items-center gap-2.5 px-2 py-2 rounded-md transition-colors border-l-[3px] ${
                          isSelected
                            ? "bg-white dark:bg-[#2D2D2D] shadow-sm border-l-[#5B5FC7] dark:border-l-[#7F85F5]"
                            : "border-l-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                        }`}
                        data-testid={`team-room-item-${room.id}`}
                      >
                        <Avatar className="h-8 w-8 shrink-0">
                          <AvatarFallback
                            className={`text-xs font-semibold ${
                              isSelected
                                ? "bg-[#E8EBFA] text-[#5B5FC7] dark:bg-[#3D3E66] dark:text-[#C5C8FF]"
                                : "bg-[#5B5FC7]/12 text-[#5B5FC7] dark:bg-[#7F85F5]/20 dark:text-[#C5C8FF]"
                            }`}
                          >
                            {room.name.charAt(0).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`truncate text-[13.5px] leading-tight text-foreground ${
                                hasUnread || isSelected ? "font-semibold" : "font-medium"
                              }`}
                            >
                              {room.name}
                            </span>
                            {timeLabel && (
                              <span
                                className={`text-[11px] shrink-0 ${
                                  hasUnread
                                    ? "text-[#5B5FC7] dark:text-[#7F85F5] font-semibold"
                                    : "text-muted-foreground"
                                }`}
                              >
                                {timeLabel}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <span className="truncate text-[12px] text-muted-foreground">
                              {room.lastMessage ||
                                t("chat.members_count", {
                                  count: room.members.length,
                                  defaultValue: `${room.members.length} thành viên`,
                                })}
                            </span>
                            {hasUnread && (
                              <span className="px-1.5 min-w-[18px] h-[18px] inline-flex items-center justify-center rounded-full bg-[#5B5FC7] dark:bg-[#7F85F5] text-white dark:text-[#1F1F1F] text-[10px] font-bold shrink-0">
                                {room.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {customChatEnabled &&
                    filteredGroups.map((grp) => {
                      const isSelected = activeType === "GROUP" && grp.id === selectedGroupId;
                      return (
                        <button
                          key={grp.id}
                          type="button"
                          onClick={() => handleSelectGroup(grp.id)}
                          className={`w-full text-left flex items-center gap-2.5 px-2 py-2 rounded-md transition-colors border-l-[3px] ${
                            isSelected
                              ? "bg-white dark:bg-[#2D2D2D] shadow-sm border-l-[#5B5FC7] dark:border-l-[#7F85F5]"
                              : "border-l-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                          }`}
                          data-testid={`group-item-${grp.id}`}
                        >
                          <Avatar className="h-8 w-8 shrink-0">
                            <AvatarImage src={grp.avatarUrl} />
                            <AvatarFallback
                              className={`text-xs font-semibold ${
                                isSelected
                                  ? "bg-[#E8EBFA] text-[#5B5FC7] dark:bg-[#3D3E66] dark:text-[#C5C8FF]"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              }`}
                            >
                              {grp.name.charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <div
                              className={`truncate text-[13.5px] leading-tight text-foreground ${
                                isSelected ? "font-semibold" : "font-medium"
                              }`}
                            >
                              {grp.name}
                            </div>
                            <div className="truncate text-[12px] text-muted-foreground mt-0.5">
                              {grp.lastMessage ||
                                t("chat.members_count", {
                                  count: grp.members.length,
                                  defaultValue: `${grp.members.length} thành viên`,
                                })}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* SECTION 2: Teams and channels (Project Channels — NO chat preview!) */}
          {showChannelsSection && (
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => setChannelsExpanded((prev) => !prev)}
                className="w-full px-2 py-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
              >
                {isChannelsOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {t("chat.teams_and_channels", { defaultValue: "Teams and channels" })}
                </span>
              </button>

              {isChannelsOpen && (
                <div className="space-y-0.5">
                  {filteredProjects.length === 0 && (
                    <div className="px-3 py-2 text-xs text-muted-foreground">
                      {t("chat.no_projects_found", {
                        defaultValue: "Không tìm thấy dự án phù hợp",
                      })}
                    </div>
                  )}

                  {filteredProjects.map((p) => {
                    const isSelected = activeType === "PROJECT" && p.id === selectedProjectId;
                    const roleLabel =
                      p.myRole === "MANAGER"
                        ? t("projects.role_manager", { defaultValue: "Quản lý" })
                        : t("projects.role_member", { defaultValue: "Thành viên" });
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectProject(p.id)}
                        className={`w-full text-left flex items-center gap-2.5 px-2 py-2 rounded-md transition-colors border-l-[3px] ${
                          isSelected
                            ? "bg-white dark:bg-[#2D2D2D] shadow-sm border-l-[#5B5FC7] dark:border-l-[#7F85F5]"
                            : "border-l-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                        }`}
                        data-testid={`channel-item-${p.id}`}
                      >
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
                            isSelected
                              ? "bg-[#E8EBFA] text-[#5B5FC7] dark:bg-[#3D3E66] dark:text-[#C5C8FF]"
                              : "bg-black/[0.05] dark:bg-white/[0.07] text-muted-foreground"
                          }`}
                        >
                          <Hash className="h-4 w-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div
                            className={`truncate text-[13.5px] leading-tight text-foreground ${
                              isSelected ? "font-semibold" : "font-medium"
                            }`}
                          >
                            {p.name}
                          </div>
                          <div className="truncate text-[11.5px] text-muted-foreground mt-0.5">
                            #{p.id} • {roleLabel}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Backdrop */}
      {isMobileChannelListOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/40 backdrop-blur-sm md:hidden"
          onClick={() => setIsMobileChannelListOpen(false)}
        />
      )}

      {/* Right Main Content: MS Teams 2.0 Unified Workspace */}
      <main
        className="flex-1 flex flex-col overflow-hidden bg-background min-w-0 min-h-0"
        data-testid="global-chat-content"
      >
        {selectedProject || selectedTeamRoom || selectedGroup ? (
          <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden">
            {/* Single-Row Teams Header */}
            <header className="h-[52px] px-3 sm:px-4 border-b border-border/60 bg-background flex items-center justify-between gap-2 shrink-0">
              {/* Left cluster: mobile toggle, avatar, title, inline underline tabs */}
              <div className="flex items-center gap-2 sm:gap-3 min-w-0 h-full">
                <button
                  type="button"
                  onClick={() => setIsMobileChannelListOpen((prev) => !prev)}
                  className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted md:hidden shrink-0"
                  aria-label="Mở danh sách kênh"
                  data-testid="toggle-mobile-channel-list-btn"
                >
                  <PanelLeft className="h-4 w-4" />
                </button>

                <Avatar className="hidden sm:flex h-8 w-8 shrink-0">
                  <AvatarFallback className="text-xs font-semibold bg-[#E8EBFA] text-[#5B5FC7] dark:bg-[#3D3E66] dark:text-[#C5C8FF]">
                    {activeType === "PROJECT" ? (
                      <Hash className="h-4 w-4" />
                    ) : (
                      activeTitle?.charAt(0).toUpperCase()
                    )}
                  </AvatarFallback>
                </Avatar>

                <h2
                  className="text-[15px] font-bold text-foreground truncate max-w-[140px] sm:max-w-[220px] lg:max-w-[300px]"
                  data-testid="active-channel-name"
                >
                  {activeTitle}
                </h2>

                {activeType === "GROUP" && customChatEnabled && (
                  <Badge
                    variant="outline"
                    className="hidden sm:inline-flex border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] px-1.5 py-0 shrink-0"
                    data-testid="chat-demo-mode-badge"
                  >
                    {t("chat.demo_badge", { defaultValue: "Demo cục bộ" })}
                  </Badge>
                )}

                {/* Inline Underline Tabs */}
                <nav className="flex items-center h-full gap-1 sm:gap-2 ml-1 shrink-0" aria-label="Chat sections">
                  <button
                    type="button"
                    onClick={() => setActiveTab("chat")}
                    className={`h-full inline-flex items-center gap-1.5 px-2 text-[13px] border-b-[2.5px] transition-colors ${
                      activeTab === "chat"
                        ? "border-[#5B5FC7] dark:border-[#7F85F5] text-foreground font-semibold"
                        : "border-transparent text-muted-foreground font-medium hover:text-foreground"
                    }`}
                    aria-label={t("chat.tab_chat", { defaultValue: "Chat" })}
                    data-testid="tab-chat-btn"
                  >
                    <MessagesSquare className="h-3.5 w-3.5 sm:hidden" />
                    <span className="hidden sm:inline">
                      {t("chat.tab_chat", { defaultValue: "Chat" })}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("files")}
                    className={`h-full inline-flex items-center gap-1.5 px-2 text-[13px] border-b-[2.5px] transition-colors ${
                      activeTab === "files"
                        ? "border-[#5B5FC7] dark:border-[#7F85F5] text-foreground font-semibold"
                        : "border-transparent text-muted-foreground font-medium hover:text-foreground"
                    }`}
                    aria-label={t("chat.tab_shared", { defaultValue: "Shared" })}
                    data-testid="tab-files-btn"
                  >
                    <FileText className="h-3.5 w-3.5 sm:hidden" />
                    <span className="hidden sm:inline">
                      {t("chat.tab_shared", { defaultValue: "Shared" })}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("meetings")}
                    className={`h-full inline-flex items-center gap-1.5 px-2 text-[13px] border-b-[2.5px] transition-colors ${
                      activeTab === "meetings"
                        ? "border-[#5B5FC7] dark:border-[#7F85F5] text-foreground font-semibold"
                        : "border-transparent text-muted-foreground font-medium hover:text-foreground"
                    }`}
                    aria-label={t("chat.tab_meetings", { defaultValue: "Meetings" })}
                    data-testid="tab-meetings-btn"
                  >
                    <Video className="h-3.5 w-3.5 sm:hidden" />
                    <span className="hidden sm:inline">
                      {t("chat.tab_meetings", { defaultValue: "Meetings" })}
                    </span>
                  </button>
                </nav>
              </div>

              {/* Right cluster: Join Active Meeting, Meet now, Schedule, Members, Find in chat */}
              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                {activeType === "PROJECT" && activeProjectMeeting && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setPendingJoinMeetingId(activeProjectMeeting.id);
                      setActiveTab("meetings");
                    }}
                    className="h-8 px-3 text-xs gap-1.5 bg-[#5B5FC7] hover:bg-[#4F52B2] text-white"
                    data-testid="btn-join-active-meeting"
                  >
                    <Video className="h-3.5 w-3.5" />
                    <span>{t("chat.join_meeting", { defaultValue: "Tham gia" })}</span>
                  </Button>
                )}

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (activeType === "PROJECT" && selectedProject) {
                      navigate(`/meetings?project=${selectedProject.id}`);
                    } else {
                      navigate("/meetings");
                    }
                  }}
                  className="h-8 px-2.5 text-xs gap-1.5 border-border/70 hover:bg-[#E8EBFA]/60 dark:hover:bg-[#3D3E66]/60 hover:text-[#5B5FC7] dark:hover:text-[#C5C8FF]"
                  aria-label={t("chat.meet_now", { defaultValue: "Meet now" })}
                  data-testid="btn-meet-now"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {t("chat.meet_now", { defaultValue: "Meet now" })}
                  </span>
                </Button>

                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (activeType === "PROJECT" && selectedProject) {
                      navigate(`/calendar?project=${selectedProject.id}`);
                    } else {
                      navigate("/calendar");
                    }
                  }}
                  className="hidden sm:inline-flex h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                  title={t("chat.schedule_meeting", { defaultValue: "Schedule" })}
                  aria-label={t("chat.schedule_meeting", { defaultValue: "Schedule" })}
                >
                  <Calendar className="h-4 w-4" />
                </Button>

                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setIsMembersModalOpen(true)}
                  className="h-8 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                  title={t("chat.members_drawer", { defaultValue: "Members" })}
                  aria-label={t("chat.members_drawer", { defaultValue: "Members" })}
                >
                  <Users className="h-4 w-4" />
                  {activeType === "GROUP" && selectedGroup && (
                    <span className="hidden sm:inline text-[12px]">
                      {selectedGroup.members.length}
                    </span>
                  )}
                  {activeType === "TEAM_ROOM" && selectedTeamRoom && (
                    <span className="hidden sm:inline text-[12px]">
                      {selectedTeamRoom.members.length}
                    </span>
                  )}
                </Button>

                {activeTab === "chat" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setInChatSearchOpen((prev) => {
                        if (prev) setInChatSearchQuery("");
                        return !prev;
                      });
                    }}
                    className={`h-8 w-8 p-0 ${
                      inChatSearchOpen
                        ? "bg-[#E8EBFA] text-[#5B5FC7] dark:bg-[#3D3E66] dark:text-[#C5C8FF]"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    title={t("chat.search_in_chat_placeholder", { defaultValue: "Find in chat..." })}
                    aria-label={t("chat.search_in_chat_placeholder", { defaultValue: "Find in chat..." })}
                  >
                    <Search className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </header>

            {/* Collapsible Find-in-Chat Bar */}
            {inChatSearchOpen && activeTab === "chat" && (
              <div className="px-4 py-1.5 border-b border-border/60 bg-[#FAFAFA] dark:bg-[#242424] flex items-center gap-2 shrink-0">
                <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <Input
                  ref={inChatSearchInputRef}
                  value={inChatSearchQuery}
                  onChange={(e) => setInChatSearchQuery(e.target.value)}
                  placeholder={t("chat.search_in_chat_placeholder", {
                    defaultValue: "Tìm trong cuộc trò chuyện...",
                  })}
                  className="h-7 text-xs bg-background border-border/60 flex-1 max-w-md focus-visible:ring-1 focus-visible:ring-[#5B5FC7] dark:focus-visible:ring-[#7F85F5]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setInChatSearchQuery("");
                    setInChatSearchOpen(false);
                  }}
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted shrink-0"
                  aria-label="Đóng tìm kiếm"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Tab Body Container */}
            <div className="flex-1 flex flex-col overflow-hidden min-h-0">
              {activeTab === "chat" && (
                <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden">
                  {activeType === "PROJECT" && selectedProject && (
                    <ProjectChatTab
                      key={`project-chat-${selectedProject.id}`}
                      projectId={selectedProject.id}
                      isArchived={selectedProject.status === "ARCHIVED"}
                      currentUserId={currentUserId}
                      hideHeader={true}
                      embedded={true}
                      searchQuery={inChatSearchOpen ? inChatSearchQuery : ""}
                      onActiveMeetingChange={setActiveProjectMeeting}
                      onJoinMeeting={(meetingId) => {
                        setPendingJoinMeetingId(meetingId);
                        setActiveTab("meetings");
                      }}
                    />
                  )}
                  {activeType === "TEAM_ROOM" && selectedTeamRoom && (
                    <TeamRoomChatView
                      key={`team-room-${selectedTeamRoom.id}`}
                      room={selectedTeamRoom}
                      currentUserId={currentUserId}
                      searchQuery={inChatSearchOpen ? inChatSearchQuery : ""}
                      onRoomActivity={(rId, lastMessage, lastMessageAt) => {
                        setTeamRooms((prev) =>
                          prev.map((r) =>
                            r.id === rId ? { ...r, lastMessage, lastMessageAt } : r
                          )
                        );
                      }}
                    />
                  )}
                  {customChatEnabled && activeType === "GROUP" && selectedGroup && (
                    <CustomGroupChatView
                      group={selectedGroup}
                      currentUserId={currentUserId}
                      currentUserName={profile?.fullName || "Tôi"}
                    />
                  )}
                </div>
              )}

              {activeTab === "files" && (
                <div className="flex-1 p-4 overflow-y-auto">
                  {activeType === "PROJECT" && selectedProject ? (
                    <ProjectFilesTab
                      key={`project-files-${selectedProject.id}`}
                      projectId={selectedProject.id}
                      isManager={selectedProject.myRole === "MANAGER"}
                      currentUserId={currentUserId}
                      isArchived={selectedProject.status === "ARCHIVED"}
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
                      <FileText className="h-10 w-10 text-muted-foreground/30 mb-3" />
                      <p className="text-sm font-medium">
                        {t("chat.no_files_shared", {
                          defaultValue: "Chưa có tài liệu nào được gửi trong nhóm này.",
                        })}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                        {t("chat.files_tab_hint", {
                          defaultValue: "Tất cả file đính kèm trong tin nhắn sẽ tự động xuất hiện tại đây.",
                        })}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {activeTab === "meetings" && (
                <div className="flex-1 p-4 overflow-y-auto">
                  {activeType === "PROJECT" && selectedProject ? (
                    <ProjectMeetingsTab
                      key={`project-meetings-${selectedProject.id}-${pendingJoinMeetingId ?? "list"}`}
                      projectId={selectedProject.id}
                      isArchived={selectedProject.status === "ARCHIVED"}
                      currentUserId={currentUserId}
                      initialJoinMeetingId={pendingJoinMeetingId}
                      hideHeader={true}
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
                      <Video className="h-10 w-10 text-muted-foreground/30 mb-3" />
                      <p className="text-sm font-medium">
                        {t("chat.no_group_meetings", {
                          defaultValue: "Chưa có cuộc họp nào được tổ chức trong nhóm này.",
                        })}
                      </p>
                      <Button
                        onClick={() => navigate("/meetings")}
                        size="sm"
                        className="mt-4 gap-1.5 text-xs bg-[#5B5FC7] hover:bg-[#4F52B2] text-white"
                      >
                        <Video className="h-3.5 w-3.5" />
                        <span>{t("chat.meet_now", { defaultValue: "Bắt đầu họp ngay" })}</span>
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col">
            <div className="h-[52px] px-3 border-b border-border/60 flex items-center md:hidden">
              <button
                type="button"
                onClick={() => setIsMobileChannelListOpen(true)}
                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted"
                aria-label="Mở danh sách kênh"
                data-testid="toggle-mobile-channel-list-btn"
              >
                <PanelLeft className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 items-center justify-center p-8 text-center text-muted-foreground text-sm">
              {t("chat.select_channel_prompt", {
                defaultValue: "Chọn một kênh từ danh sách bên trái để bắt đầu trò chuyện.",
              })}
            </div>
          </div>
        )}
      </main>

      {/* Modals */}
      <CreateTeamRoomModal
        isOpen={isCreateTeamRoomOpen}
        onClose={() => setIsCreateTeamRoomOpen(false)}
        onCreated={handleTeamRoomCreated}
        currentUserId={currentUserId}
      />

      {customChatEnabled && (
        <CreateGroupChatModal
          isOpen={isCreateGroupOpen}
          onClose={() => setIsCreateGroupOpen(false)}
          onCreated={handleGroupCreated}
          currentUserId={currentUserId}
          currentUserName={profile?.fullName || "Tôi"}
          currentUserEmail={profile?.email || ""}
        />
      )}

      <Dialog open={isMembersModalOpen} onOpenChange={setIsMembersModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl bg-card border-border/80 p-0 overflow-hidden shadow-xl">
          <DialogHeader className="p-4 border-b border-border/60 bg-muted/20">
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Users className="h-4 w-4 text-[#5B5FC7] dark:text-[#7F85F5]" />
              <span>
                {activeType === "PROJECT"
                  ? `${t("chat.channels_title", { defaultValue: "Kênh dự án" })}: ${selectedProject?.name}`
                  : activeType === "TEAM_ROOM"
                    ? `${t("chat.group_chats_title", { defaultValue: "Nhóm" })}: ${selectedTeamRoom?.name}`
                    : `${t("chat.group_chats_title", { defaultValue: "Nhóm" })}: ${selectedGroup?.name}`}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {activeType === "PROJECT"
                ? t("chat.project_members_desc", {
                    defaultValue: "Thành viên dự án được phân quyền quản lý tự động.",
                  })
                : activeType === "TEAM_ROOM"
                  ? t("chat.members_count", {
                      count: selectedTeamRoom?.members.length || 0,
                      defaultValue: `${selectedTeamRoom?.members.length || 0} thành viên`,
                    })
                  : t("chat.members_count", {
                      count: selectedGroup?.members.length || 0,
                      defaultValue: `${selectedGroup?.members.length || 0} thành viên`,
                    })}
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 max-h-72 overflow-y-auto divide-y divide-border/40">
            {activeType === "TEAM_ROOM" && selectedTeamRoom ? (
              selectedTeamRoom.members.map((m) => (
                <div key={m.userId} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="flex items-center gap-2.5">
                    <Avatar className="h-7 w-7 border border-border/60">
                      <AvatarImage src={m.avatarUrl || undefined} />
                      <AvatarFallback className="text-[10px] bg-[#E8EBFA] text-[#5B5FC7] dark:bg-[#3D3E66] dark:text-[#C5C8FF] font-semibold">
                        {m.fullName.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="font-medium text-foreground">{m.fullName}</div>
                      {m.email && <div className="text-[10px] text-muted-foreground">{m.email}</div>}
                    </div>
                  </div>
                  <Badge variant={m.role === "OWNER" ? "default" : "secondary"} className="text-[10px]">
                    {m.role === "OWNER" ? "Trưởng nhóm" : "Thành viên"}
                  </Badge>
                </div>
              ))
            ) : activeType === "GROUP" && selectedGroup ? (
              selectedGroup.members.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="flex items-center gap-2.5">
                    <Avatar className="h-7 w-7 border border-border/60">
                      <AvatarImage src={m.avatarUrl} />
                      <AvatarFallback className="text-[10px] bg-[#E8EBFA] text-[#5B5FC7] dark:bg-[#3D3E66] dark:text-[#C5C8FF] font-semibold">
                        {m.name.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="font-medium text-foreground">{m.name}</div>
                      <div className="text-[10px] text-muted-foreground">{m.email}</div>
                    </div>
                  </div>
                  <Badge variant={m.role === "OWNER" ? "default" : "secondary"} className="text-[10px]">
                    {m.role === "OWNER" ? "Trưởng nhóm" : "Thành viên"}
                  </Badge>
                </div>
              ))
            ) : (
              <div className="py-4 text-center text-xs text-muted-foreground">
                {t("chat.project_managed_members", {
                  defaultValue: "Thành viên tham gia theo bảng phân quyền dự án.",
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
