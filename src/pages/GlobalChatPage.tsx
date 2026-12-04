import { useEffect, useRef, useState } from "react";
import { useSearchParams, useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  MessagesSquare,
  Search,
  FolderKanban,
  Hash,
  ArrowRight,
  Plus,
  Users,
  Video,
  Calendar,
  FileText,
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

type ConversationType = "PROJECT" | "GROUP" | "TEAM_ROOM";
type ChatViewTab = "chat" | "files" | "meetings";
type FilterType = "ALL" | "CHANNELS" | "GROUPS";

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

  // Filters & Modals
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<FilterType>("ALL");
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
          (projectsRes as any)?.data?.content ||
          (projectsRes as any)?.data ||
          [];

        setProjects(projectList);
        const roomList: TeamChatRoomDto[] = Array.isArray((roomsRes as any)?.data)
          ? (roomsRes as any).data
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

  // Sync selection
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

  // Filtering
  const filteredProjects = projects.filter((p) =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredTeamRooms = teamRooms.filter((r) =>
    r.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredGroups = customChatEnabled
    ? customGroups.filter((g) =>
        g.name.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : [];

  if (isLoading) {
    return (
      <div className="p-3 sm:p-6 md:p-8 max-w-7xl mx-auto w-full flex flex-col flex-1 h-[calc(100vh-56px)] md:h-screen min-h-0" data-testid="global-chat-loading">
        <div className="flex flex-1 rounded-2xl border border-border/80 bg-card/75 backdrop-blur-md shadow-sm overflow-hidden animate-pulse">
          <div className="w-80 border-r border-border p-4 space-y-4 shrink-0">
            <div className="h-9 bg-muted rounded-md" />
            <div className="space-y-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 bg-muted/60 rounded-lg" />
              ))}
            </div>
          </div>
          <div className="flex-1 flex flex-col p-6 space-y-4">
            <div className="h-8 w-48 bg-muted rounded" />
            <div className="flex-1 bg-muted/20 rounded-lg p-4 space-y-3">
              <div className="h-10 w-2/3 bg-muted/40 rounded" />
              <div className="h-10 w-1/2 bg-muted/40 rounded ml-auto" />
              <div className="h-10 w-3/5 bg-muted/40 rounded" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (projects.length === 0 && teamRooms.length === 0 && (!customChatEnabled || customGroups.length === 0)) {
    return (
      <div className="p-3 sm:p-6 md:p-8 max-w-7xl mx-auto w-full flex flex-col flex-1 min-h-[500px]" data-testid="global-chat-empty">
        <div className="flex flex-col flex-1 items-center justify-center p-8 text-center rounded-2xl border border-border/80 bg-card/75 backdrop-blur-md shadow-sm">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-muted border border-border/80 text-muted-foreground">
            <MessagesSquare className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold tracking-tight mb-2">
            {t("chat.no_channels_title", { defaultValue: "Chưa có kênh trò chuyện nào" })}
          </h2>
          <p className="max-w-md text-sm text-muted-foreground mb-6">
            {t("chat.no_channels_desc", {
              defaultValue: "Bạn cần tham gia hoặc tạo một dự án để bắt đầu trò chuyện thời gian thực với đồng nghiệp.",
            })}
          </p>
          <div className="flex items-center gap-3">
            {currentUserId && (
              <Button onClick={() => setIsCreateTeamRoomOpen(true)} className="gap-2" data-testid="btn-open-create-team-room">
                <Plus className="h-4 w-4" />
                <span>{t("chat.new_group_btn", { defaultValue: "Tạo nhóm mới" })}</span>
              </Button>
            )}
            {customChatEnabled && currentUserId && (
              <Button variant="outline" onClick={() => setIsCreateGroupOpen(true)} className="gap-2" data-testid="btn-open-create-group">
                <Plus className="h-4 w-4" />
                <span>Demo Local Group</span>
              </Button>
            )}
            <Button variant="outline" onClick={() => navigate("/projects")} className="gap-2">
              <FolderKanban className="h-4 w-4" />
              <span>{t("chat.go_to_projects", { defaultValue: "Đi đến trang Dự án" })}</span>
            </Button>
          </div>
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
    <div className="p-3 sm:p-6 md:p-8 max-w-7xl mx-auto w-full flex flex-col flex-1 h-[calc(100vh-56px)] md:h-screen min-h-0" data-testid="global-chat-page">
      {/* MS Teams Shell Window Container */}
      <div className="flex flex-col flex-1 min-h-0 w-full rounded-2xl border border-border/80 bg-card/85 backdrop-blur-md shadow-sm overflow-hidden">
        {/* 1. Shell Top Header Bar */}
        <div className="flex items-center justify-between border-b border-border/60 bg-card/95 px-4 py-2.5 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <MessagesSquare className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-foreground">
                  {t("chat.title", { defaultValue: "Kênh Trò Chuyện & Hội Thoại" })}
                </span>
                {activeType === "GROUP" && customChatEnabled ? (
                  <Badge
                    variant="outline"
                    className="hidden sm:inline-flex border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] px-1.5 py-0"
                    data-testid="chat-demo-mode-badge"
                  >
                    {t("chat.demo_badge", { defaultValue: "Demo cục bộ" })}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="hidden sm:inline-flex border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] px-1.5 py-0">
                    {t("chat.badge", { defaultValue: "Real-time STOMP" })}
                  </Badge>
                )}
              </div>
            </div>
          </div>

          {/* Action Header: Create Persistent Group & Optional Demo */}
          <div className="flex items-center gap-2">
            {currentUserId && (
              <Button
                size="sm"
                onClick={() => setIsCreateTeamRoomOpen(true)}
                className="h-8 text-xs gap-1.5 font-medium shadow-xs"
                data-testid="btn-open-create-team-room"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t("chat.new_group_btn", { defaultValue: "Tạo nhóm mới" })}</span>
              </Button>
            )}
            {customChatEnabled && currentUserId && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsCreateGroupOpen(true)}
                className="h-8 text-xs gap-1.5 font-medium"
                data-testid="btn-open-create-group"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Demo Local</span>
              </Button>
            )}

            {/* Mobile drawer toggle */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsMobileChannelListOpen(!isMobileChannelListOpen)}
              className="h-8 text-xs gap-1.5 md:hidden"
              data-testid="toggle-mobile-channel-list-btn"
            >
              <Hash className="h-3.5 w-3.5 text-primary" />
              <span>{projects.length + teamRooms.length + (customChatEnabled ? customGroups.length : 0)}</span>
            </Button>
          </div>
        </div>

        {/* 2. Main Body Split: Left Sidebar & Right Unified Workspace */}
        <div className="flex flex-1 overflow-hidden relative min-h-0">
          {/* Left Sidebar: Conversations & Channels */}
          <div
            className={`absolute inset-y-0 left-0 z-20 w-72 md:w-80 flex flex-col border-r border-border/60 bg-card/95 backdrop-blur-md transition-transform duration-300 md:static md:translate-x-0 ${
              isMobileChannelListOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
            }`}
            data-testid="global-chat-sidebar"
          >
            {/* Search Input */}
            <div className="p-2.5 border-b border-border/60 bg-card/50 space-y-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder={
                    customChatEnabled
                      ? t("chat.search_placeholder", { defaultValue: "Tìm kiếm kênh, nhóm..." })
                      : t("chat.search_channels_placeholder", { defaultValue: "Tìm kiếm kênh dự án..." })
                  }
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 text-xs h-8 bg-background border-border/70"
                  data-testid="project-search-input"
                />
              </div>

              {/* Segmented Filter Buttons (when groups exist or demo enabled) */}
              {(teamRooms.length > 0 || customChatEnabled) && (
                <div className="flex rounded-lg bg-muted/50 p-0.5 text-[11px] font-medium border border-border/40">
                  <button
                    type="button"
                    onClick={() => setFilterType("ALL")}
                    className={`flex-1 py-1 rounded-md transition-colors text-center ${
                      filterType === "ALL"
                        ? "bg-background text-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t("chat.filter_all", { defaultValue: "Tất cả" })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterType("CHANNELS")}
                    className={`flex-1 py-1 rounded-md transition-colors text-center ${
                      filterType === "CHANNELS"
                        ? "bg-background text-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t("chat.filter_channels", { defaultValue: "Kênh" })}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterType("GROUPS")}
                    className={`flex-1 py-1 rounded-md transition-colors text-center ${
                      filterType === "GROUPS"
                        ? "bg-background text-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t("chat.filter_groups", { defaultValue: "Nhóm" })}
                  </button>
                </div>
              )}
            </div>

            {/* Conversation Items List */}
            <div className="flex-1 overflow-y-auto p-2 space-y-3">
              {/* SECTION 1A: NHÓM TRÒ CHUYỆN (PERSISTENT DB + STOMP) */}
              {teamRooms.length > 0 && (filterType === "ALL" || filterType === "GROUPS") && (
                <div className="space-y-1">
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Users className="h-3 w-3 text-primary" />
                      {t("chat.group_chats_title", { defaultValue: "Nhóm trò chuyện" })}
                    </span>
                    <span className="text-[10px] bg-muted px-1.5 py-0.2 rounded-md font-normal">
                      {filteredTeamRooms.length}
                    </span>
                  </div>

                  {filteredTeamRooms.map((room) => {
                    const isSelected = activeType === "TEAM_ROOM" && room.id === selectedTeamRoomId;
                    return (
                      <button
                        key={room.id}
                        type="button"
                        onClick={() => handleSelectTeamRoom(room.id)}
                        className={`w-full text-left flex items-center gap-2.5 p-2 rounded-xl text-xs transition-all ${
                          isSelected
                            ? "bg-primary text-primary-foreground shadow-sm font-medium"
                            : "hover:bg-accent text-foreground"
                        }`}
                        data-testid={`team-room-item-${room.id}`}
                      >
                        <Avatar className="h-7 w-7 shrink-0 border border-current/20">
                          <AvatarFallback
                            className={`text-[10px] font-bold ${
                              isSelected
                                ? "bg-primary-foreground/20 text-primary-foreground"
                                : "bg-primary/10 text-primary"
                            }`}
                          >
                            {room.name.charAt(0).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 truncate">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate font-semibold">{room.name}</span>
                            {room.unreadCount > 0 && !isSelected && (
                              <span className="px-1.5 py-0.2 rounded-full bg-emerald-500 text-white text-[10px] font-bold shrink-0">
                                {room.unreadCount}
                              </span>
                            )}
                          </div>
                          <div
                            className={`text-[10px] truncate ${
                              isSelected ? "text-primary-foreground/80" : "text-muted-foreground"
                            }`}
                          >
                            {room.lastMessage || `${room.members.length} thành viên`}
                          </div>
                        </div>
                        {isSelected && <ArrowRight className="h-3 w-3 shrink-0 opacity-80" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* SECTION 1B: NHÓM TRÒ CHUYỆN (CUSTOM GROUP CHATS - DEMO ONLY) */}
              {customChatEnabled && (filterType === "ALL" || filterType === "GROUPS") && (
                <div className="space-y-1">
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Users className="h-3 w-3 text-primary" />
                      {t("chat.group_chats_title", { defaultValue: "Nhóm trò chuyện" })}
                    </span>
                    <span className="text-[10px] bg-muted px-1.5 py-0.2 rounded-md font-normal">
                      {filteredGroups.length}
                    </span>
                  </div>

                  {filteredGroups.length === 0 && filterType === "GROUPS" && (
                    <div className="py-4 text-center text-xs text-muted-foreground">
                      {t("chat.no_conversations_found", { defaultValue: "Không có nhóm trò chuyện nào" })}
                    </div>
                  )}

                  {filteredGroups.map((grp) => {
                    const isSelected = activeType === "GROUP" && grp.id === selectedGroupId;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => handleSelectGroup(grp.id)}
                        className={`w-full text-left flex items-center gap-2.5 p-2 rounded-xl text-xs transition-all ${
                          isSelected
                            ? "bg-primary text-primary-foreground shadow-sm font-medium"
                            : "hover:bg-accent text-foreground"
                        }`}
                        data-testid={`group-item-${grp.id}`}
                      >
                        <Avatar className="h-7 w-7 shrink-0 border border-current/20">
                          <AvatarImage src={grp.avatarUrl} />
                          <AvatarFallback
                            className={`text-[10px] font-bold ${
                              isSelected
                                ? "bg-primary-foreground/20 text-primary-foreground"
                                : "bg-primary/10 text-primary"
                            }`}
                          >
                            {grp.name.charAt(0).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 truncate">
                          <div className="truncate font-semibold">{grp.name}</div>
                          <div
                            className={`text-[10px] truncate ${
                              isSelected ? "text-primary-foreground/80" : "text-muted-foreground"
                            }`}
                          >
                            {grp.lastMessage || `${grp.members.length} thành viên`}
                          </div>
                        </div>
                        {isSelected && <ArrowRight className="h-3 w-3 shrink-0 opacity-80" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* SECTION 2: KÊNH DỰ ÁN (PROJECT CHANNELS) */}
              {((teamRooms.length === 0 && !customChatEnabled) || filterType === "ALL" || filterType === "CHANNELS") && (
                <div className="space-y-1">
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Hash className="h-3 w-3 text-emerald-500" />
                      {t("chat.project_channels_title", { defaultValue: "Kênh dự án" })}
                    </span>
                    <span className="text-[10px] bg-muted px-1.5 py-0.2 rounded-md font-normal">
                      {filteredProjects.length}
                    </span>
                  </div>

                  {filteredProjects.length === 0 && filterType === "CHANNELS" && (
                    <div className="py-4 text-center text-xs text-muted-foreground">
                      {t("chat.no_projects_found", { defaultValue: "Không tìm thấy dự án phù hợp" })}
                    </div>
                  )}

                  {filteredProjects.map((p) => {
                    const isSelected = activeType === "PROJECT" && p.id === selectedProjectId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectProject(p.id)}
                        className={`w-full text-left flex items-center gap-2.5 p-2 rounded-xl text-xs transition-all ${
                          isSelected
                            ? "bg-primary text-primary-foreground shadow-sm font-medium"
                            : "hover:bg-accent text-foreground"
                        }`}
                        data-testid={`channel-item-${p.id}`}
                      >
                        <div
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                            isSelected
                              ? "bg-primary-foreground/20 text-primary-foreground"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          <Hash className="h-3.5 w-3.5" />
                        </div>
                        <div className="flex-1 truncate">
                          <div className="truncate font-semibold">{p.name}</div>
                          <div
                            className={`text-[10px] truncate ${
                              isSelected ? "text-primary-foreground/80" : "text-muted-foreground"
                            }`}
                          >
                            #{p.id} • {p.myRole === "MANAGER" ? t("projects.role_manager", { defaultValue: "Quản lý" }) : t("projects.role_member", { defaultValue: "Thành viên" })}
                          </div>
                        </div>
                        {isSelected && <ArrowRight className="h-3 w-3 shrink-0 opacity-80" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Mobile Backdrop */}
          {isMobileChannelListOpen && (
            <div
              className="fixed inset-0 z-10 bg-black/40 backdrop-blur-xs md:hidden"
              onClick={() => setIsMobileChannelListOpen(false)}
            />
          )}

          {/* Right Main Content: MS Teams Unified Active Workspace */}
          <div className="flex-1 flex flex-col overflow-hidden bg-background/50 min-h-0" data-testid="global-chat-content">
            {selectedProject || selectedTeamRoom || selectedGroup ? (
              <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden">
                {/* 1. MS Teams Single Clean Header Bar (Zero Russian-Doll Nesting!) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b border-border/60 bg-card/60 shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar className="h-9 w-9 rounded-xl border border-border/60 shrink-0">
                      <AvatarFallback className="rounded-xl text-xs font-bold bg-primary/10 text-primary">
                        {activeType === "PROJECT"
                          ? selectedProject?.name.charAt(0).toUpperCase()
                          : activeType === "TEAM_ROOM"
                          ? selectedTeamRoom?.name.charAt(0).toUpperCase()
                          : selectedGroup?.name.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0 truncate">
                      <div className="flex items-center gap-2">
                        <h2
                          className="text-sm sm:text-base font-bold text-foreground truncate"
                          data-testid="active-channel-name"
                        >
                          {activeType === "PROJECT"
                            ? selectedProject?.name
                            : activeType === "TEAM_ROOM"
                            ? selectedTeamRoom?.name
                            : selectedGroup?.name}
                        </h2>
                        {activeType === "PROJECT" && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-normal">
                            #{selectedProject?.id}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground truncate">
                        <span>
                          {activeType === "PROJECT"
                            ? selectedProject?.myRole === "MANAGER"
                              ? t("projects.role_manager", { defaultValue: "Quản lý" })
                              : t("projects.role_member", { defaultValue: "Thành viên" })
                            : activeType === "TEAM_ROOM"
                            ? t("chat.members_count", {
                                count: selectedTeamRoom?.members.length || 0,
                                defaultValue: `${selectedTeamRoom?.members.length || 0} thành viên`,
                              })
                            : t("chat.members_count", {
                                count: selectedGroup?.members.length || 0,
                                defaultValue: `${selectedGroup?.members.length || 0} thành viên`,
                              })}
                        </span>
                        <span>•</span>
                        {activeType === "GROUP" && customChatEnabled ? (
                          <span className="flex items-center gap-1 text-amber-700 dark:text-amber-300 font-medium">
                            {t("chat.demo_badge", { defaultValue: "Demo cục bộ" })}
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            {t("chat.badge", { defaultValue: "Real-time STOMP" })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* MS Teams Top Action Buttons */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Meet Now Button */}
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
                      className="h-8 text-xs gap-1.5 border-border/70 hover:bg-primary/5 hover:text-primary"
                      data-testid="btn-meet-now"
                    >
                      <Video className="h-3.5 w-3.5 text-primary" />
                      <span>{t("chat.meet_now", { defaultValue: "Họp ngay" })}</span>
                    </Button>

                    {/* Schedule Button */}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (activeType === "PROJECT" && selectedProject) {
                          navigate(`/calendar?project=${selectedProject.id}`);
                        } else {
                          navigate("/calendar");
                        }
                      }}
                      className="h-8 text-xs gap-1.5 border-border/70 hidden sm:inline-flex"
                    >
                      <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{t("chat.schedule_meeting", { defaultValue: "Lên lịch" })}</span>
                    </Button>

                    {/* View Members Button */}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setIsMembersModalOpen(true)}
                      className="h-8 text-xs gap-1.5 px-2.5 text-muted-foreground hover:text-foreground"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">
                        {activeType === "GROUP"
                          ? selectedGroup?.members.length
                          : activeType === "TEAM_ROOM"
                          ? selectedTeamRoom?.members.length
                          : t("chat.members_drawer", { defaultValue: "Thành viên" })}
                      </span>
                    </Button>
                  </div>
                </div>

                {/* 2. MS Teams 3 Pillars Tabs Header */}
                <div className="flex items-center gap-2 px-4 border-b border-border/60 bg-muted/20 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab("chat")}
                    className={`py-2 px-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                      activeTab === "chat"
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                    data-testid="tab-chat-btn"
                  >
                    <MessagesSquare className="h-3.5 w-3.5" />
                    <span>{t("chat.tab_chat", { defaultValue: "Trò chuyện" })}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("files")}
                    className={`py-2 px-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                      activeTab === "files"
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                    data-testid="tab-files-btn"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>{t("chat.tab_files", { defaultValue: "Tài liệu" })}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("meetings")}
                    className={`py-2 px-3 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                      activeTab === "meetings"
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                    data-testid="tab-meetings-btn"
                  >
                    <Video className="h-3.5 w-3.5" />
                    <span>{t("chat.tab_meetings", { defaultValue: "Cuộc họp & Bản ghi" })}</span>
                  </button>
                </div>

                {/* 3. Tab Body Container */}
                <div className="flex-1 flex flex-col overflow-hidden min-h-0">
                  {/* TAB 1: TRÒ CHUYỆN (CHAT) */}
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
                        />
                      )}
                      {activeType === "TEAM_ROOM" && selectedTeamRoom && (
                        <TeamRoomChatView
                          key={`team-room-${selectedTeamRoom.id}`}
                          room={selectedTeamRoom}
                          currentUserId={currentUserId}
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

                  {/* TAB 2: TÀI LIỆU (FILES) */}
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
                            {t("chat.no_files_shared", { defaultValue: "Chưa có tài liệu nào được gửi trong nhóm này." })}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                            {t("chat.files_tab_hint", { defaultValue: "Tất cả file đính kèm trong tin nhắn sẽ tự động xuất hiện tại đây." })}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: CUỘC HỌP & BẢN GHI (MEETINGS) */}
                  {activeTab === "meetings" && (
                    <div className="flex-1 p-4 overflow-y-auto">
                      {activeType === "PROJECT" && selectedProject ? (
                        <ProjectMeetingsTab
                          key={`project-meetings-${selectedProject.id}`}
                          projectId={selectedProject.id}
                          isArchived={selectedProject.status === "ARCHIVED"}
                          currentUserId={currentUserId}
                          hideHeader={true}
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
                          <Video className="h-10 w-10 text-muted-foreground/30 mb-3" />
                          <p className="text-sm font-medium">
                            {t("chat.no_group_meetings", { defaultValue: "Chưa có cuộc họp nào được tổ chức trong nhóm này." })}
                          </p>
                          <Button
                            onClick={() => navigate("/meetings")}
                            size="sm"
                            className="mt-4 gap-1.5 text-xs"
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
              <div className="flex flex-1 items-center justify-center p-8 text-center text-muted-foreground">
                {t("chat.select_channel_prompt", {
                  defaultValue: "Chọn một kênh từ danh sách bên trái để bắt đầu trò chuyện.",
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3A. Modal Tạo Nhóm Chat Persistent (DB + STOMP) */}
      <CreateTeamRoomModal
        isOpen={isCreateTeamRoomOpen}
        onClose={() => setIsCreateTeamRoomOpen(false)}
        onCreated={handleTeamRoomCreated}
        currentUserId={currentUserId}
      />

      {/* 3B. Modal Tạo Nhóm Chat Mới (Demo-Only Custom Group Chat) */}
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

      {/* 4. Modal Danh Sách Thành Viên (Members Drawer / Dialog) */}
      <Dialog open={isMembersModalOpen} onOpenChange={setIsMembersModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl bg-card border-border/80 p-0 overflow-hidden shadow-xl">
          <DialogHeader className="p-4 border-b border-border/60 bg-muted/20">
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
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
                ? t("chat.project_members_desc", { defaultValue: "Thành viên dự án được phân quyền quản lý tự động." })
                : activeType === "TEAM_ROOM"
                ? `${selectedTeamRoom?.members.length || 0} ${t("chat.members_count", { count: selectedTeamRoom?.members.length || 0 })}`
                : `${selectedGroup?.members.length} ${t("chat.members_count", { count: selectedGroup?.members.length || 0 })}`}
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 max-h-72 overflow-y-auto divide-y divide-border/40">
            {activeType === "TEAM_ROOM" && selectedTeamRoom ? (
              selectedTeamRoom.members.map((m) => (
                <div key={m.userId} className="flex items-center justify-between py-2.5 text-xs">
                  <div className="flex items-center gap-2.5">
                    <Avatar className="h-7 w-7 border border-border/60">
                      <AvatarImage src={m.avatarUrl || undefined} />
                      <AvatarFallback className="text-[10px] bg-primary/10 text-primary font-semibold">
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
                      <AvatarFallback className="text-[10px] bg-primary/10 text-primary font-semibold">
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
