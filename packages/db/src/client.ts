import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { schema } from "./schema.ts";

export type Database = NodePgDatabase<typeof schema> & { $client: Pool };

/** The `tx` handed to `db.transaction(async (tx) => ...)`. */
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Either the client or an open transaction: what repo functions should accept. */
export type DbOrTx = Database | Transaction;

export type CreateDbOptions = {
  /** Postgres connection string, e.g. postgres://user:pass@localhost:5432/app */
  url: string;
  /** Pool size. Defaults to 10 (pg's default). */
  max?: number;
  /** Called when an idle pooled connection fails (e.g. Postgres restarts). Defaults to console.error. */
  onPoolError?: (error: Error) => void;
};

/**
 * Creates the Drizzle client over a pg connection pool. Tables use snake_case in
 * Postgres and camelCase in TypeScript: `createdAt` maps to `created_at`.
 */
export const createDb = ({ url, max = 10, onPoolError }: CreateDbOptions): Database => {
  const pool = new Pool({ connectionString: url, max, connectionTimeoutMillis: 5_000 });
  // Without a listener an idle-connection error would crash the process.
  pool.on("error", onPoolError ?? ((error) => console.error("postgres pool error", error)));
  return drizzle({ client: pool, schema, casing: "snake_case" });
};

/** Closes every pooled connection. Call on shutdown and at the end of scripts. */
export const closeDb = (db: Database): Promise<void> => db.$client.end();

/** Resolves when Postgres answers a trivial query; rejects when it is unreachable. */
export const pingDb = async (db: Database): Promise<void> => {
  await db.execute(sql`select 1`);
};
