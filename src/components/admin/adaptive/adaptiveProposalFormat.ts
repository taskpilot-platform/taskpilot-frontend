import type { AdaptiveBatchProposalStatus, AdaptiveWeightVector } from "@/types/admin";

export function formatWeightTriplet(w: AdaptiveWeightVector): string {
  return `${Math.round(w.fitWeight * 100)}% / ${Math.round(w.loadWeight * 100)}% / ${Math.round(w.performanceWeight * 100)}%`;
}

export function proposalStatusVariant(
  status: AdaptiveBatchProposalStatus,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "ACTIVE":
    case "APPROVED":
      return "default";
    case "INVALIDATED":
      return "destructive";
    case "REVIEWABLE":
      return "secondary";
    default:
      return "outline";
  }
}

