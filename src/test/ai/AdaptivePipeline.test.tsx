import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "@/lib/i18n";
import { RecommendationCard } from "@/components/ai/RecommendationCard";
import type { RecommendationView } from "@/components/ai/aiChatTypes";
import { aiService } from "@/services/ai.service";

describe("P8 Adaptive frontend components", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    vi.restoreAllMocks();
  });

  it("preserves baseline RecommendationCard when snapshotId/taskId are absent", () => {
    const view: RecommendationView = {
      heuristicMode: "BALANCED",
      candidates: [
        {
          rank: 1,
          candidateId: 101,
          displayName: "Nguyen Van A",
          memberStatus: "ACTIVE",
          fitStatus: "MEASURED",
          workloadStatus: "MEASURED",
          performanceStatus: "MEASURED",
          presentationFitValue: 88,
          storedWorkloadValue: 2,
          workloadUnit: "ACTIVE_TASK_COUNT",
          performanceSampleCount: 5,
          evidenceWeight: 0.7,
          observedQualityMean: 0.9,
        },
      ],
    };

    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <RecommendationCard view={view} />
      </I18nextProvider>,
    );

    expect(screen.queryByTestId("recommendation-decision-bar")).not.toBeInTheDocument();
    expect(screen.queryByTestId("decision-action-1")).not.toBeInTheDocument();
    expect(container.textContent).not.toContain("101");
  });

  it.each([
    { rank: 1, candidateId: 101, requestType: "ACCEPT", responseType: "ACCEPTED", banner: /accepted recommendation/i },
    { rank: 2, candidateId: 202, requestType: "OVERRIDE", responseType: "OVERRIDDEN", banner: /assigned selected candidate/i },
  ] as const)("commits a versioned $requestType decision without displaying raw IDs", async ({
    rank, candidateId, requestType, responseType, banner,
  }) => {
    const spy = vi.spyOn(aiService, "recordRecommendationDecision").mockResolvedValue({
      decisionId: "dec-1",
      snapshotId: "snap-abc",
      projectId: 10,
      taskId: 55,
      decisionType: responseType,
      selectedCandidateId: candidateId,
      recommendedCandidateId: 101,
      taskVersion: 2,
      assignmentVersion: 1,
      createdAt: "2026-11-19T00:00:00Z",
    });

    const boundView: RecommendationView = {
      snapshotId: "snap-abc",
      taskId: 55,
      taskVersion: 0,
      projectId: 10,
      heuristicMode: "BALANCED",
      candidates: [
        {
          rank: 1,
          candidateId: 101,
          displayName: "Nguyen Van A",
          fitStatus: "MEASURED",
          workloadStatus: "MEASURED",
          performanceStatus: "MEASURED",
        },
        {
          rank: 2,
          candidateId: 202,
          displayName: "Tran Thi B",
          fitStatus: "MEASURED",
          workloadStatus: "MEASURED",
          performanceStatus: "MEASURED",
        },
      ],
    };

    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <RecommendationCard view={boundView} />
      </I18nextProvider>,
    );

    expect(container.textContent).not.toContain("snap-abc");
    expect(container.textContent).not.toContain("101");
    expect(container.textContent).not.toContain("202");

    fireEvent.click(screen.getByTestId(`decision-action-${rank}`));

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith("snap-abc", {
        decisionType: requestType,
        selectedCandidateId: candidateId,
        taskId: 55,
        expectedTaskVersion: 0,
      });
      expect(screen.getByTestId("decision-recorded-banner")).toHaveTextContent(banner);
    });
  });

  it("submits REJECT without selectedCandidateId", async () => {
    const spy = vi.spyOn(aiService, "recordRecommendationDecision").mockResolvedValue({
      decisionId: "dec-2",
      snapshotId: "snap-xyz",
      projectId: 10,
      taskId: 77,
      decisionType: "REJECTED",
      selectedCandidateId: null,
      recommendedCandidateId: 101,
      taskVersion: 1,
      assignmentVersion: 0,
      createdAt: "2026-11-19T00:00:00Z",
    });

    const boundView: RecommendationView = {
      snapshotId: "snap-xyz",
      taskId: 77,
      taskVersion: 1,
      candidates: [
        {
          rank: 1,
          candidateId: 101,
          displayName: "Nguyen Van A",
          fitStatus: "MEASURED",
          workloadStatus: "MEASURED",
          performanceStatus: "MEASURED",
        },
      ],
    };

    render(
      <I18nextProvider i18n={i18n}>
        <RecommendationCard view={boundView} />
      </I18nextProvider>,
    );

    fireEvent.click(screen.getByTestId("decision-reject-btn"));

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith("snap-xyz", {
        decisionType: "REJECT",
        selectedCandidateId: undefined,
        taskId: 77,
        expectedTaskVersion: 1,
      });
      expect(screen.getByTestId("decision-recorded-banner")).toHaveTextContent(/rejected without assignment/i);
    });
  });
});
