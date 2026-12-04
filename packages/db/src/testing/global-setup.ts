import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { TestProject } from "vitest/node";
import { loadDbEnv } from "../env.ts";
import type {} from "./provided-context.ts";
import { createTemplateDatabase } from "./test-database.ts";

const rootEnvFile = fileURLToPath(new URL("../../../../.env", import.meta.url));

/**
 * Vitest global setup for integration tests: migrates a template database once per run
 * and drops it at the end. DATABASE_URL comes from the environment (CI) or the root .env.
 */
export const setup = async (project: TestProject) => {
  if (process.env.DATABASE_URL === undefined && existsSync(rootEnvFile)) {
    process.loadEnvFile(rootEnvFile);
  }
  const { DATABASE_URL } = loadDbEnv();

  const template = await createTemplateDatabase(DATABASE_URL);
  project.provide("testDatabase", { adminUrl: DATABASE_URL, templateName: template.name });

  return template.drop;
};
