import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { closeDb, createDb, type Database } from "../client.ts";
import { runMigrations } from "../migrate.ts";

/**
 * Per-test database isolation for integration tests.
 *
 * Once per run, `createTemplateDatabase` creates a database and migrates it. Each test
 * then gets its own copy via `createTestDatabase` (`CREATE DATABASE ... TEMPLATE`, a fast
 * file copy) and drops it afterwards. Tests never share rows, and code under test can
 * open its own transactions freely, which transaction-rollback isolation can't offer.
 *
 * Needs a role allowed to create databases (the Compose and CI Postgres superuser is).
 */

const TEST_DB_PREFIX = "test_";

const quoteIdent = (name: string) => `"${name.replaceAll('"', '""')}"`;

const withDatabase = (url: string, database: string) => {
  const next = new URL(url);
  next.pathname = `/${database}`;
  return next.toString();
};

const withAdminClient = async <T>(adminUrl: string, run: (client: Client) => Promise<T>) => {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
};

const uniqueName = (kind: string) =>
  `${TEST_DB_PREFIX}${kind}_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;

export type TemplateDatabase = { name: string; drop: () => Promise<void> };

/** Creates and migrates the template every test database is copied from. */
export const createTemplateDatabase = async (adminUrl: string): Promise<TemplateDatabase> => {
  const name = uniqueName("template");
  await withAdminClient(adminUrl, (client) => client.query(`create database ${quoteIdent(name)}`));

  const db = createDb({ url: withDatabase(adminUrl, name), max: 1 });
  try {
    await runMigrations(db);
  } finally {
    await closeDb(db);
  }

  return {
    name,
    drop: () => dropDatabase(adminUrl, name),
  };
};

export type TestDatabase = {
  /** Connection string of this test's own database. */
  url: string;
  /** Drizzle client connected to it. Closed by `destroy`. */
  db: Database;
  /** Closes the client and drops the database. */
  destroy: () => Promise<void>;
};

/**
 * Copies the template into a new database for one test. Pass `templateName: null` for
 * an empty, unmigrated database (Postgres' default template).
 */
export const createTestDatabase = async (
  adminUrl: string,
  templateName: string | null,
): Promise<TestDatabase> => {
  const name = uniqueName("db");
  const template = templateName === null ? "" : ` template ${quoteIdent(templateName)}`;
  await withAdminClient(adminUrl, (client) =>
    client.query(`create database ${quoteIdent(name)}${template}`),
  );

  const url = withDatabase(adminUrl, name);
  const db = createDb({ url, max: 5 });
  return {
    url,
    db,
    destroy: async () => {
      await closeDb(db);
      await dropDatabase(adminUrl, name);
    },
  };
};

const dropDatabase = (adminUrl: string, name: string) =>
  withAdminClient(adminUrl, async (client) => {
    await client.query(`drop database if exists ${quoteIdent(name)} with (force)`);
  });
