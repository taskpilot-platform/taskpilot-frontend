import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { AdaptiveRollbackTarget } from "@/types/admin";
import { formatDateTime, formatShare } from "./adaptiveFormat";

const BASELINE = "";

interface UndoDialogProps {
  manager: string;
  targets: AdaptiveRollbackTarget[];
  busy: boolean;
  onCancel: () => void;
  /** null goes back to the baseline weights. */
  onConfirm: (targetProposalId: string | null, reason: string) => void;
}

export function UndoDialog({ manager, targets, busy, onCancel, onConfirm }: UndoDialogProps) {
  const { t, i18n } = useTranslation();
  const [target, setTarget] = useState(BASELINE);
  const [reason, setReason] = useState(t("admin.adaptive.undo_reason_default"));

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("admin.adaptive.undo_title", { manager })}</DialogTitle>
          <DialogDescription>{t("admin.adaptive.undo_desc", { manager })}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {targets.length > 0 && (
            <label className="block space-y-1.5 text-sm font-medium">
              {t("admin.adaptive.undo_target")}
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="h-9 w-full rounded-md border bg-background px-2 font-normal"
              >
                <option value={BASELINE}>{t("admin.adaptive.baseline")}</option>
                {targets.map((option) => (
                  <option key={option.proposalId} value={option.proposalId}>
                    {t("admin.adaptive.undo_version", {
                      date: option.activatedAt ? formatDateTime(option.activatedAt, i18n.language) : "",
                      fit: formatShare(option.candidateWeights.fitWeight, i18n.language),
                      load: formatShare(option.candidateWeights.loadWeight, i18n.language),
                    })}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block space-y-1.5 text-sm font-medium">
            {t("admin.adaptive.reason")}
            <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} className="font-normal" />
          </label>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            {t("admin.adaptive.cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busy || !reason.trim()}
            onClick={() => onConfirm(target === BASELINE ? null : target, reason.trim())}
          >
            {t("admin.adaptive.undo")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
