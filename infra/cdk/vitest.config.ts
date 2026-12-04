import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // Synthesizing CloudFormation templates takes a few seconds per stack.
    testTimeout: 60_000,
  },
});
