import { test, expect } from "./helpers/isolated-test";

function makeJwt(sub: string, expOffsetSec: number, roleClaim?: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({
      sub,
      ...(roleClaim ? { role: roleClaim } : {}),
      exp: Math.floor(Date.now() / 1000) + expOffsetSec,
    }),
  ).toString("base64url");
  return `${header}.${body}.mock_sig`;
}

const BACKEND_CATALOG = {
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
  retiredPatterns: ["llama-3.3", "gpt-4o", "deepseek-r1"],
  supportedProviders: ["GEMINI", "GROQ", "OPENROUTER"],
  defaultChain: ["GROQ:openai/gpt-oss-120b", "GEMINI:gemini-3.5-flash"],
};

const DIRTY_DB_SETTING = {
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

test.describe("Admin Model Catalog & Production Route Guards", () => {
  test("admin settings loads live backend catalog, blocks invalid save, removes invalid entries, reorders via button, and saves clean list", async ({
    page,
  }) => {
    const adminToken = makeJwt("99", 900, "ADMIN");
    let savedPayload: unknown = null;

    await page.addInitScript(
      ({ access }) => {
        localStorage.setItem("i18nextLng", "en");
        localStorage.setItem("taskpilot_access_token", access);
        localStorage.setItem("taskpilot_refresh_token", "99999999-9999-4999-8999-999999999999");
        localStorage.setItem("userRole", "ADMIN");
        localStorage.setItem("navContext", "ADMIN_SYSTEM");
      },
      { access: adminToken },
    );

    await page.route("**/api/v1/**", async (route) => {
      const request = route.request();
      const url = request.url();

      if (url.endsWith("/api/v1/users/me")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            status: 200,
            message: "OK",
            data: {
              id: 99,
              email: "admin@taskpilot.local",
              fullName: "Admin User",
              avatarUrl: null,
              role: "ADMIN",
              status: "AVAILABLE",
              currentWorkload: 0,
              createdAt: "2026-01-01T00:00:00Z",
              updatedAt: "2026-01-01T00:00:00Z",
            },
          }),
        });
        return;
      }
      if (url.includes("/api/v1/notifications/my/stream")) {
        await route.fulfill({
          status: 200,
          headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
          body: "event: notification.unread-count\ndata: 0\n\n",
        });
        return;
      }
      if (url.includes("/api/v1/notifications/my/unread-count")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: 200, message: "OK", data: 0 }),
        });
        return;
      }
      if (url.includes("/api/v1/admin/ai/models")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: 200, message: "OK", data: BACKEND_CATALOG }),
        });
        return;
      }
      if (url.includes("/api/v1/admin/settings") && request.method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: 200, message: "OK", data: [DIRTY_DB_SETTING] }),
        });
        return;
      }
      if (url.includes("/api/v1/admin/settings") && request.method() === "PUT") {
        savedPayload = JSON.parse(request.postData() || "{}");
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ status: 200, message: "OK", data: savedPayload }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: 200, message: "OK", data: [] }),
      });
    });

    await page.goto("/admin/settings");
    await page.getByTestId("edit-model-priority-btn").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await expect(dialog.getByText("UNVERIFIED")).toBeVisible();
    await expect(dialog.getByText("BLOCKED")).toBeVisible();
    await expect(dialog.getByText("RETIRED")).toBeVisible();
    await expect(dialog.getByTestId("save-model-priority-btn")).toBeDisabled();

    await dialog.getByTestId("remove-invalid-models-btn").click();
    await expect(dialog.getByTestId("save-model-priority-btn")).toBeEnabled();

    await dialog.getByTestId("move-up-model-1").click();
    await dialog.getByTestId("save-model-priority-btn").click();

    await expect.poll(() => savedPayload).toEqual({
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

  test("excludes /demo-recommendation mock page from production isolated-e2e build", async ({
    page,
  }) => {
    const userToken = makeJwt("2", 900, "USER");
    await page.addInitScript(
      ({ access }) => {
        localStorage.setItem("i18nextLng", "en");
        localStorage.setItem("taskpilot_access_token", access);
        localStorage.setItem("taskpilot_refresh_token", "22222222-2222-4222-8222-222222222222");
      },
      { access: userToken },
    );
    await page.route("**/api/v1/**", async (route) => {
      const url = route.request().url();
      if (url.endsWith("/api/v1/users/me")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            status: 200,
            message: "OK",
            data: {
              id: 2,
              email: "user@taskpilot.local",
              fullName: "Regular User",
              avatarUrl: null,
              role: "USER",
              status: "AVAILABLE",
              currentWorkload: 0,
              createdAt: "2026-01-01T00:00:00Z",
              updatedAt: "2026-01-01T00:00:00Z",
            },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ status: 200, message: "OK", data: [] }),
      });
    });

    await page.goto("/demo-recommendation");
    await expect(page.getByText(/Alice|Sarah/)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "404 Not Found" })).toBeVisible();
  });
});
