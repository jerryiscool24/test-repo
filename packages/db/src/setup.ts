import type { Database } from "./client.ts";
import { isFreshDatabase, runMigrations } from "./migrate.ts";
import { seed } from "./seed.ts";

/**
 * Brings a database up to date: applies pending migrations, and seeds demo data only
 * when the database was fresh (no migration applied before). Compose runs this on every
 * `docker compose up`, so the seed happens on the first start only.
 */
export const setupDatabase = async (
  db: Database,
  log: (message: string) => void = () => {},
): Promise<{ seeded: boolean }> => {
  const fresh = await isFreshDatabase(db);
  log("applying migrations");
  await runMigrations(db);
  if (!fresh) {
    log("database already set up, skipping seed");
    return { seeded: false };
  }
  log("fresh database, seeding demo data");
  await seed(db, log);
  return { seeded: true };
};
