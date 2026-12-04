import { fileURLToPath } from "node:url";

/**
 * Vitest settings for a workspace's integration test project. Spread into a project:
 *
 *   test: { projects: [{ extends: true, test: { name: "integration", ...integrationTestConfig } }] }
 *
 * Then call `useTestDatabase()` (or the API's `useTestApp()`) in each test file.
 */
export const integrationTestConfig = {
  include: ["src/**/*.integration.test.ts"],
  globalSetup: [fileURLToPath(new URL("./global-setup.ts", import.meta.url))],
  // Creating a database per test is fast locally but can be slow on a busy CI runner.
  hookTimeout: 30_000,
};
