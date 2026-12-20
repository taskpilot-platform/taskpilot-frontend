import fs from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const ALLOWED_LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost"]);

function assertAdaptiveUatGuards(): { backendUrl: string } {
  const profile = (process.env.ADAPTIVE_UAT_PROFILE || "").trim();
  if (profile !== "adaptive-uat") {
    throw new Error(
      `[adaptive-uat] BLOCKED: ADAPTIVE_UAT_PROFILE must be 'adaptive-uat' (got '${profile || "<unset>"}').`,
    );
  }

  const backendUrl = (process.env.ADAPTIVE_UAT_BACKEND_URL || "").trim().replace(/\/+$/, "");
  if (!backendUrl) {
    throw new Error("[adaptive-uat] BLOCKED: ADAPTIVE_UAT_BACKEND_URL is required.");
  }

  let parsed: URL;
  try {
    parsed = new URL(backendUrl);
  } catch {
    throw new Error(`[adaptive-uat] BLOCKED: invalid ADAPTIVE_UAT_BACKEND_URL '${backendUrl}'.`);
  }

  if (parsed.protocol !== "http:" || !ALLOWED_LOOPBACK_HOSTS.has(parsed.hostname)) {
    throw new Error(
      `[adaptive-uat] BLOCKED: ADAPTIVE_UAT_BACKEND_URL must target http://127.0.0.1:<port> or http://localhost:<port>, got '${backendUrl}'.`,
    );
  }

  const manifestPath = (process.env.ADAPTIVE_UAT_MANIFEST_PATH || "").trim();
  if (!manifestPath || !fs.existsSync(manifestPath)) {
    throw new Error(
      `[adaptive-uat] BLOCKED: ADAPTIVE_UAT_MANIFEST_PATH must point to an existing seeded manifest file (got '${manifestPath || "<unset>"}').`,
    );
  }

  return { backendUrl };
}

const { backendUrl } = assertAdaptiveUatGuards();

export default defineConfig({
  testDir: "./uat/adaptive",
  timeout: 120000,
  expect: {
    timeout: 15000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5179",
    viewport: { width: 1440, height: 1350 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "chromium-live-uat",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command:
      "npx vite build --mode adaptive-uat --outDir node_modules/.cache/taskpilot-adaptive-uat --emptyOutDir && npm run preview -- --mode adaptive-uat --outDir node_modules/.cache/taskpilot-adaptive-uat --port 5179 --host 127.0.0.1 --strictPort",
    url: "http://127.0.0.1:5179",
    reuseExistingServer: false,
    env: {
      VITE_API_BASE_URL: "/api",
      VITE_API_PROXY_TARGET: backendUrl,
    },
    timeout: 120000,
  },
});

