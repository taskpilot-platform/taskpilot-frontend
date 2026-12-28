import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import AdminSettingsPage from "@/pages/AdminSettingsPage";
import { adminSettingsService } from "@/services/admin.service";
import type { AiModelCatalogDto, SystemSettingResponse } from "@/types/admin";

vi.mock("react-toastify", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

const BACKEND_CATALOG: AiModelCatalogDto = {
  verifiedModels: [
    {
      provider: "GROQ",
      model: "openai/gpt-oss-120b",
      tools: true,
      eligibleForTools: true,
      eligibleForText: true,
      status: "VERIFIED",
      reason: null,
      providerAvailable: true,
      verifiedBy: "copilot-model-probe",
    },
    {
      provider: "GEMINI",
      model: "gemini-3.5-flash",
      tools: true,
      eligibleForTools: true,
      eligibleForText: true,
      status: "VERIFIED",
      reason: null,
      providerAvailable: true,
      verifiedBy: "copilot-model-probe",
    },
    {
      provider: "GEMINI",
      model: "gemini-3.5-flash-lite",
      tools: true,
      eligibleForTools: true,
      eligibleForText: true,
      status: "VERIFIED",
      reason: null,
      providerAvailable: true,
      verifiedBy: "copilot-model-probe",
    },
    {
      provider: "OPENROUTER",
      model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
      tools: true,
      eligibleForTools: true,
      eligibleForText: true,
      status: "VERIFIED",
      reason: null,
      providerAvailable: true,
      verifiedBy: "copilot-model-probe",
    },
  ],
  blockedModels: [
    {
      provider: "OPENROUTER",
      model: "openai/gpt-oss-120b:free",
      tools: false,
      eligibleForTools: false,
      eligibleForText: false,
      status: "BLOCKED",
      reason: "uat-404-not-in-catalog",
      providerAvailable: true,
      verifiedBy: null,
    },
  ],
  retiredPatterns: [
    "llama-3.3",
    "llama-3.1-8b",
    "llama-4-scout",
    "gemini-2.0-flash",
    "gpt-4o",
    "deepseek-r1",
  ],
  supportedProviders: ["GEMINI", "GROQ", "OPENROUTER"],
  defaultChain: [
    "GROQ:openai/gpt-oss-120b",
    "GEMINI:gemini-3.5-flash",
    "GEMINI:gemini-3.5-flash-lite",
    "OPENROUTER:nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
  ],
};

const DIRTY_DB_SETTING: SystemSettingResponse = {
  keyName: "ai.model_priority",
  valueJson: {
    models: [
      { provider: "GROQ", model: "openai/gpt-oss-20b" },
      { provider: "OPENROUTER", model: "openai/gpt-oss-120b:free" },
      { provider: "GROQ", model: "llama-3.3-70b-versatile" },
      { provider: "GROQ", model: "openai/gpt-oss-120b" },
      { provider: "GEMINI", model: "gemini-3.5-flash" },
    ],
  },
  description: "Model priority waterfall",
};

describe("ModelCatalogContract & AdminSettingsPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.setItem("i18nextLng", "en");
  });

  it("does not hardcode ALL_SUPPORTED_MODELS in AdminSettingsPage", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/pages/AdminSettingsPage.tsx"),
      "utf8",
    );
    expect(src).not.toContain("ALL_SUPPORTED_MODELS");
    expect(src).not.toContain("gpt-4o");
    expect(src).not.toContain("DeepSeek-R1");
    expect(src).not.toContain("llama-3.3-70b-versatile");
  });

  it("loads catalog from backend, flags legacy invalid entries without silently adding dead models, supports keyboard/mobile reorder, and saves clean list", async () => {
    vi.spyOn(adminSettingsService, "getAllSettings").mockResolvedValue({
      status: 200,
      message: "OK",
      data: [DIRTY_DB_SETTING],
      timestamp: "2026-12-28T00:00:00Z",
    });
    const catalogSpy = vi.spyOn(adminSettingsService, "getModelCatalog").mockResolvedValue({
      status: 200,
      message: "OK",
      data: BACKEND_CATALOG,
      timestamp: "2026-12-28T00:00:00Z",
    });
    const updateSpy = vi.spyOn(adminSettingsService, "updateSetting").mockResolvedValue({
      status: 200,
      message: "OK",
      data: DIRTY_DB_SETTING,
      timestamp: "2026-12-28T00:00:00Z",
    });

    render(<AdminSettingsPage />);

    const editBtn = await screen.findByTestId("edit-model-priority-btn");
    fireEvent.click(editBtn);

    await waitFor(() => expect(catalogSpy).toHaveBeenCalledTimes(1));

    const dialog = await screen.findByRole("dialog");
    // Dead hardcoded models from the old static array must NOT be injected.
    expect(within(dialog).queryByText("DeepSeek-R1")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("gpt-4o")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("poolside/laguna-m.1:free")).not.toBeInTheDocument();

    // Legacy invalid entries from DB must be visibly flagged.
    expect(within(dialog).getByText("UNVERIFIED")).toBeInTheDocument();
    expect(within(dialog).getByText("BLOCKED")).toBeInTheDocument();
    expect(within(dialog).getByText("RETIRED")).toBeInTheDocument();

    // Save is blocked while invalid entries exist.
    const saveBtn = within(dialog).getByTestId("save-model-priority-btn");
    expect(saveBtn).toBeDisabled();

    // Remove all invalid entries -> preserves exact valid order.
    fireEvent.click(within(dialog).getByTestId("remove-invalid-models-btn"));
    expect(saveBtn).toBeEnabled();

    // Move GEMINI:gemini-3.5-flash (index 1) up to index 0 using accessible button (mobile/keyboard).
    fireEvent.click(within(dialog).getByTestId("move-up-model-1"));

    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({
        keyName: "ai.model_priority",
        valueJson: {
          models: [
            { provider: "GEMINI", model: "gemini-3.5-flash" },
            { provider: "GROQ", model: "openai/gpt-oss-120b" },
          ],
        },
        description: DIRTY_DB_SETTING.description,
      });
    });
  });

  it("resets ai.model_priority to empty list ({ models: [] }) via Reset button", async () => {
    vi.spyOn(adminSettingsService, "getAllSettings").mockResolvedValue({
      status: 200,
      message: "OK",
      data: [DIRTY_DB_SETTING],
      timestamp: "2026-12-28T00:00:00Z",
    });
    vi.spyOn(adminSettingsService, "getModelCatalog").mockResolvedValue({
      status: 200,
      message: "OK",
      data: BACKEND_CATALOG,
      timestamp: "2026-12-28T00:00:00Z",
    });
    const updateSpy = vi.spyOn(adminSettingsService, "updateSetting").mockResolvedValue({
      status: 200,
      message: "OK",
      data: { ...DIRTY_DB_SETTING, valueJson: { models: [] } },
      timestamp: "2026-12-28T00:00:00Z",
    });

    render(<AdminSettingsPage />);
    fireEvent.click(await screen.findByTestId("edit-model-priority-btn"));
    const dialog = await screen.findByRole("dialog");

    fireEvent.click(within(dialog).getByTestId("reset-model-priority-btn"));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({
        keyName: "ai.model_priority",
        valueJson: { models: [] },
        description: DIRTY_DB_SETTING.description,
      });
    });
  });

  it("shows explicit error and blocks saving when backend model catalog fails to load", async () => {
    vi.spyOn(adminSettingsService, "getAllSettings").mockResolvedValue({
      status: 200,
      message: "OK",
      data: [DIRTY_DB_SETTING],
      timestamp: "2026-12-28T00:00:00Z",
    });
    vi.spyOn(adminSettingsService, "getModelCatalog").mockRejectedValue(
      new Error("Catalog endpoint unavailable"),
    );

    render(<AdminSettingsPage />);
    fireEvent.click(await screen.findByTestId("edit-model-priority-btn"));
    const dialog = await screen.findByRole("dialog");

    expect(await within(dialog).findByTestId("model-catalog-error")).toBeInTheDocument();
    expect(within(dialog).getByTestId("save-model-priority-btn")).toBeDisabled();
  });

  it("ignores late failure from a superseded catalog request (Case A1)", async () => {
    let rejectA!: (err: Error) => void;
    let resolveB!: (value: { status: number; message: string; data: AiModelCatalogDto; timestamp: string }) => void;

    const reqA = new Promise<{ status: number; message: string; data: AiModelCatalogDto; timestamp: string }>((_, rej) => {
      rejectA = rej;
    });
    const reqB = new Promise<{ status: number; message: string; data: AiModelCatalogDto; timestamp: string }>((res) => {
      resolveB = res;
    });

    const cleanSetting: SystemSettingResponse = {
      keyName: "ai.model_priority",
      valueJson: { models: [{ provider: "GROQ", model: "openai/gpt-oss-120b" }] },
      description: "clean",
    };

    vi.spyOn(adminSettingsService, "getAllSettings").mockResolvedValue({
      status: 200,
      message: "OK",
      data: [cleanSetting],
      timestamp: "2026-12-28T00:00:00Z",
    });
    const catalogSpy = vi.spyOn(adminSettingsService, "getModelCatalog")
      .mockReturnValueOnce(reqA)
      .mockReturnValueOnce(reqB);

    render(<AdminSettingsPage />);
    // Open 1 -> starts A
    fireEvent.click(await screen.findByTestId("edit-model-priority-btn"));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Close" }));
    // Open 2 -> starts B
    fireEvent.click(screen.getByTestId("edit-model-priority-btn"));
    expect(catalogSpy).toHaveBeenCalledTimes(2);

    // B succeeds first
    resolveB({ status: 200, message: "OK", data: BACKEND_CATALOG, timestamp: "2026-12-28T00:00:01Z" });
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByTestId("save-model-priority-btn")).toBeEnabled());

    // A fails late -> must NOT overwrite B or show error or disable Save
    rejectA(new Error("Request A timed out"));
    await new Promise((r) => setTimeout(r, 20));

    expect(within(dialog).queryByTestId("model-catalog-error")).not.toBeInTheDocument();
    expect(within(dialog).getByTestId("save-model-priority-btn")).toBeEnabled();
  });

  it("ignores late success from a superseded catalog request and blocks stale remove-invalid during refresh (Case A2 & B)", async () => {
    const staleCatalogA: AiModelCatalogDto = {
      ...BACKEND_CATALOG,
      verifiedModels: [BACKEND_CATALOG.verifiedModels[0]], // only gpt-oss-120b; gemini-3.5-flash appears UNVERIFIED
    };
    const freshCatalogB: AiModelCatalogDto = BACKEND_CATALOG; // both verified

    let resolveFirstB!: (value: { status: number; message: string; data: AiModelCatalogDto; timestamp: string }) => void;
    let resolveLateA!: (value: { status: number; message: string; data: AiModelCatalogDto; timestamp: string }) => void;
    let resolveFreshB!: (value: { status: number; message: string; data: AiModelCatalogDto; timestamp: string }) => void;

    const settingWithGemini: SystemSettingResponse = {
      keyName: "ai.model_priority",
      valueJson: {
        models: [
          { provider: "GROQ", model: "openai/gpt-oss-120b" },
          { provider: "GEMINI", model: "gemini-3.5-flash" },
        ],
      },
      description: "both",
    };

    vi.spyOn(adminSettingsService, "getAllSettings").mockResolvedValue({
      status: 200,
      message: "OK",
      data: [settingWithGemini],
      timestamp: "2026-12-28T00:00:00Z",
    });
    vi.spyOn(adminSettingsService, "getModelCatalog")
      .mockResolvedValueOnce({ status: 200, message: "OK", data: staleCatalogA, timestamp: "2026-12-28T00:00:00Z" })
      .mockImplementationOnce(() => new Promise((res) => { resolveFirstB = res; }))
      .mockImplementationOnce(() => new Promise((res) => { resolveLateA = res; }))
      .mockImplementationOnce(() => new Promise((res) => { resolveFreshB = res; }));

    render(<AdminSettingsPage />);
    // Open 1: resolves staleCatalogA immediately (gemini-3.5-flash looks UNVERIFIED)
    fireEvent.click(await screen.findByTestId("edit-model-priority-btn"));
    const dialog1 = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog1).getByTestId("remove-invalid-models-btn")).toBeInTheDocument());
    fireEvent.click(within(dialog1).getByRole("button", { name: "Close" }));

    // Open 2 (Case B): fresh fetch is pending -> stale catalog MUST NOT expose remove-invalid
    fireEvent.click(screen.getByTestId("edit-model-priority-btn"));
    const dialog2 = await screen.findByRole("dialog");
    expect(within(dialog2).queryByTestId("remove-invalid-models-btn")).not.toBeInTheDocument();
    expect(within(dialog2).getByTestId("save-model-priority-btn")).toBeDisabled();
    resolveFirstB({ status: 200, message: "OK", data: freshCatalogB, timestamp: "2026-12-28T00:00:01Z" });
    await waitFor(() => expect(within(dialog2).getByTestId("save-model-priority-btn")).toBeEnabled());
    fireEvent.click(within(dialog2).getByRole("button", { name: "Close" }));

    // Open 3 (lateA pending) -> close -> Open 4 (freshB resolves first) -> lateA resolves last
    fireEvent.click(screen.getByTestId("edit-model-priority-btn"));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByTestId("edit-model-priority-btn"));
    const dialog4 = await screen.findByRole("dialog");
    resolveFreshB({ status: 200, message: "OK", data: freshCatalogB, timestamp: "2026-12-28T00:00:02Z" });
    await waitFor(() => expect(within(dialog4).getByTestId("save-model-priority-btn")).toBeEnabled());

    resolveLateA({ status: 200, message: "OK", data: staleCatalogA, timestamp: "2026-12-28T00:00:03Z" });
    await new Promise((r) => setTimeout(r, 20));

    // Must keep freshCatalogB (both models VERIFIED, Save enabled, no remove-invalid button).
    expect(within(dialog4).queryByTestId("remove-invalid-models-btn")).not.toBeInTheDocument();
    expect(within(dialog4).getByTestId("save-model-priority-btn")).toBeEnabled();
  });
});
