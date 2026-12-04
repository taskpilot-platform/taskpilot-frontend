import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Users, Search, Check, X, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "react-toastify";
import { teamChatService, type TeamChatColleagueCandidate } from "@/services/team-chat.service";
import { getApiErrorMessage } from "@/lib/http";
import type { TeamChatRoomDto } from "@/types/collab";

interface CreateTeamRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (room: TeamChatRoomDto) => void;
  currentUserId: number | null;
}

export const CreateTeamRoomModal: React.FC<CreateTeamRoomModalProps> = ({
  isOpen,
  onClose,
  onCreated,
  currentUserId,
}) => {
  const { t } = useTranslation();
  const [groupName, setGroupName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [candidates, setCandidates] = useState<TeamChatColleagueCandidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !currentUserId) return;
    let active = true;
    setIsLoading(true);
    const timer = setTimeout(() => {
      void teamChatService
        .searchColleagues(searchQuery.trim())
        .then((res) => {
          if (active) setCandidates(res.data || []);
        })
        .catch(() => {
          if (active) setCandidates([]);
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isOpen, currentUserId, searchQuery]);

  const toggleUser = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = groupName.trim();
    if (!trimmed) {
      toast.warning(t("chat.group_name_required", { defaultValue: "Vui lòng nhập tên nhóm trò chuyện!" }));
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await teamChatService.createRoom({
        name: trimmed,
        memberIds: selectedIds,
        isPrivate: true,
      });
      if (res.data) {
        toast.success(t("chat.group_created_success", { defaultValue: "Đã tạo nhóm trò chuyện thành công!" }));
        onCreated(res.data);
        setGroupName("");
        setSearchQuery("");
        setSelectedIds([]);
        onClose();
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err) || "Không thể tạo nhóm trò chuyện");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[500px] rounded-2xl bg-card border-border/80 shadow-xl" data-testid="create-team-room-modal">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <Users className="h-5 w-5 text-primary" />
            {t("chat.create_group_title", { defaultValue: "Tạo Nhóm Trò Chuyện Mới" })}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {t("chat.create_team_room_desc", {
              defaultValue: "Tạo phòng chat nhóm lưu trên máy chủ với đồng bộ STOMP thời gian thực, Reactions & Reply trích dẫn.",
            })}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              {t("chat.group_name_label", { defaultValue: "Tên nhóm trò chuyện *" })}
            </label>
            <Input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder={t("chat.group_name_placeholder", { defaultValue: "Ví dụ: Team Kỹ Thuật Core, War Room..." })}
              maxLength={100}
              data-testid="team-room-name-input"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">
                {t("chat.choose_members", { defaultValue: "Mời đồng nghiệp tham gia" })}
              </span>
              <span className="text-muted-foreground">{selectedIds.length} đã chọn</span>
            </div>

            {selectedIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedIds.map((uid) => {
                  const person = candidates.find((c) => c.id === uid);
                  return (
                    <Badge key={uid} variant="secondary" className="gap-1 text-xs">
                      <span>{person?.fullName || `User #${uid}`}</span>
                      <button type="button" onClick={() => toggleUser(uid)}>
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  );
                })}
              </div>
            )}

            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("chat.search_members_placeholder", { defaultValue: "Tìm theo tên đồng nghiệp..." })}
                className="pl-8 text-xs h-8"
              />
            </div>

            <div className="max-h-44 overflow-y-auto border rounded-xl divide-y divide-border/50 bg-background/60">
              {isLoading ? (
                <div className="py-6 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang tìm đồng nghiệp...
                </div>
              ) : candidates.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  {t("chat.no_members_found", { defaultValue: "Không tìm thấy đồng nghiệp phù hợp" })}
                </div>
              ) : (
                candidates.map((c) => {
                  const selected = selectedIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleUser(c.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 text-xs text-left hover:bg-accent/50 transition-colors ${
                        selected ? "bg-primary/5" : ""
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar className="h-7 w-7 border">
                          <AvatarImage src={c.avatarUrl || undefined} />
                          <AvatarFallback className="text-[10px] font-bold bg-primary/10 text-primary">
                            {c.fullName.charAt(0).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium truncate">{c.fullName}</span>
                      </div>
                      <span
                        className={`h-5 w-5 rounded-full flex items-center justify-center border ${
                          selected ? "bg-primary border-primary text-primary-foreground" : "border-border"
                        }`}
                      >
                        {selected && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              {t("common.cancel", { defaultValue: "Hủy" })}
            </Button>
            <Button type="submit" disabled={isSubmitting || !groupName.trim()} data-testid="submit-create-team-room-btn">
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
              {t("chat.create_group_submit", { defaultValue: "Tạo nhóm trò chuyện" })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
