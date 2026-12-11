import { vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import "@/lib/i18n";

// A developer's .env.local may define a OneSignal app id; the real SDK would then try to
// load its CDN script during auth tests and stall them until the 5s test timeout. Mock the
// SDK for every test file (tests that call vi.unstubAllEnvs() would undo an env stub).
vi.mock("react-onesignal", () => ({
  default: {
    init: vi.fn(() => Promise.resolve()),
    login: vi.fn(() => Promise.resolve()),
    logout: vi.fn(() => Promise.resolve()),
    Slidedown: { promptPush: vi.fn() },
  },
}));
