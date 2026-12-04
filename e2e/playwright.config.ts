import { defineConfig, devices } from "@playwright/test";
import { stack } from "./src/stack.ts";

// End-to-end tests against the local Compose stack. Start it first (`docker compose up -d`
// from the repo root), then `pnpm test:e2e`. See e2e/src/stack.ts for the ports used.

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  // A failure must be a real failure: the suite has to pass without retries.
  retries: 0,
  forbidOnly: isCI,
  // The scenarios share one stack; running them one at a time keeps them independent of
  // each other's load (and of Better Auth's per-IP rate limits).
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: isCI
    ? [["github"], ["list"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: stack.appUrl,
    // Kept only for failed tests: open with `pnpm --filter @boilerplate/e2e exec playwright show-trace`.
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    { name: "stack", testMatch: "**/*.setup.ts" },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["stack"],
    },
  ],
});
