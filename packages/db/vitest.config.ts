import { defineConfig } from "vitest/config";
import { integrationTestConfig } from "./src/testing/vitest.ts";

export default defineConfig({
  test: integrationTestConfig,
});
