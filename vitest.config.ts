import { defineConfig } from "vitest/config";

// Root-level tooling only. Each workspace has its own vitest config.
export default defineConfig({
  test: {
    include: ["scripts/**/*.test.ts", "infra/deploy/**/*.test.ts"],
    // The deploy tests run real shell scripts (with fake docker/aws), which can be slow.
    testTimeout: 30_000,
  },
});
