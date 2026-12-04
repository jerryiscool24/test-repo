import { afterEach, beforeEach, inject } from "vitest";
import type { Database } from "../client.ts";
import type {} from "./provided-context.ts";
import { createTestDatabase, type TestDatabase } from "./test-database.ts";

export type TestDatabaseHandle = {
  /** Drizzle client for the current test's own database. */
  readonly db: Database;
  /** Connection string of the current test's own database. */
  readonly url: string;
};

/**
 * Gives every test in the file its own freshly migrated database, dropped after the
 * test. Call once at the top of a test file (or describe block) and read `.db` inside
 * tests. Requires the `integrationTestConfig` project from `@boilerplate/db/testing/vitest`.
 *
 * `{ migrated: false }` gives an empty database instead, for testing migrations themselves.
 */
export const useTestDatabase = ({ migrated = true } = {}): TestDatabaseHandle => {
  let current: TestDatabase | undefined;

  beforeEach(async () => {
    const { adminUrl, templateName } = inject("testDatabase");
    current = await createTestDatabase(adminUrl, migrated ? templateName : null);
  });

  afterEach(async () => {
    await current?.destroy();
    current = undefined;
  });

  const require = () => {
    if (!current) throw new Error("useTestDatabase: only available inside a running test");
    return current;
  };

  return {
    get db() {
      return require().db;
    },
    get url() {
      return require().url;
    },
  };
};
