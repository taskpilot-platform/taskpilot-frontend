import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "@/lib/i18n";
import enLocale from "@/locales/en.json";
import viLocale from "@/locales/vi.json";
import { RecommendationCard } from "@/components/ai/RecommendationCard";
import { formatFriendlyToolPayload } from "@/components/ai/aiChatHelpers";
import type { RecommendationView } from "@/components/ai/aiChatTypes";
import { extractAdaptiveApiError } from "@/services/admin.service";

describe("P9 Adaptive Batch Learning FE components and contracts", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    vi.restoreAllMocks();
  });

  it("maintains strict vi/en locale key parity for all admin.adaptive and copilot.recommendation keys", () => {
    const flattenKeys = (obj: Record<string, unknown>, prefix = ""): string[] =>
      Object.entries(obj).flatMap(([k, v]) => {
        const path = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === "object" && !Array.isArray(v)) {
          return flattenKeys(v as Record<string, unknown>, path);
        }
        return [path];
      });

    const enAdaptive = flattenKeys(enLocale.admin.adaptive as Record<string, unknown>).sort();
    const viAdaptive = flattenKeys(viLocale.admin.adaptive as Record<string, unknown>).sort();
    expect(viAdaptive).toEqual(enAdaptive);

    const enRec = flattenKeys(enLocale.copilot.recommendation as Record<string, unknown>).sort();
    const viRec = flattenKeys(viLocale.copilot.recommendation as Record<string, unknown>).sort();
    expect(viRec).toEqual(enRec);
  });

  it("extracts structured data.errorCode and data.params from P9 error responses with fallback for legacy errors", () => {
    const p9Err = {
      response: {
        status: 409,
        data: {
          status: 409,
          message: "Stale version",
          data: {
            errorCode: "STALE_PROPOSAL_VERSION",
            params: { expectedVersion: 1, actualVersion: 2 },
          },
        },
      },
    };
    const parsed = extractAdaptiveApiError(p9Err);
    expect(parsed.errorCode).toBe("STALE_PROPOSAL_VERSION");
    expect(parsed.params).toEqual({ expectedVersion: 1, actualVersion: 2 });

    const legacyErr = { response: { status: 400, data: { status: 400, message: "Legacy failure", data: null } } };
    const parsedLegacy = extractAdaptiveApiError(legacyErr);
    expect(parsedLegacy.errorCode).toBeNull();
    expect(parsedLegacy.fallbackMessage).toBe("Legacy failure");
  });

  it("renders additive weightSource and short weightVersion on RecommendationCard and SSE formatter without leaking weights or formula", () => {
    const view: RecommendationView = {
      projectId: 12,
      heuristicMode: "BALANCED",
      presentationContractVersion: "allowlisted-view-v3",
      scoringModelVersion: "normalize-v2",
      weightSource: "ADAPTIVE",
      weightVersion: "adaptive:11111111-2222-3333-4444-555555555555",
      candidates: [
        {
          rank: 1,
          candidateId: 101,
          displayName: "Nguyen Van A",
          fitStatus: "MEASURED",
          presentationFitValue: 0.9,
          workloadStatus: "MEASURED",
          storedWorkloadValue: 2,
          workloadUnit: "ACTIVE_TASK_COUNT",
          performanceStatus: "MEASURED",
          performanceSampleCount: 5,
          observedQualityMean: 0.85,
          evidenceWeight: 0.5,
        },
      ],
    };

    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <RecommendationCard view={view} />
      </I18nextProvider>,
    );

    expect(screen.getByTestId("weight-source-badge")).toHaveTextContent("Adaptive · adaptive:11111111");
    expect(container.textContent).not.toContain("0.64");
    expect(container.textContent).not.toContain("wFit");

    fireEvent.click(screen.getByTestId("technical-details-toggle"));
    expect(screen.getByTestId("technical-weight-version")).toHaveTextContent(
      "adaptive:11111111-2222-3333-4444-555555555555",
    );

    const sseFormatted = formatFriendlyToolPayload(JSON.stringify(view));
    expect(sseFormatted).toContain("Adaptive (adaptive:11111111)");
  });
});

