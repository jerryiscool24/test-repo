import { EnvValidationError } from "@boilerplate/shared/env";
import { closeDb, createDb, type Database } from "../client.ts";
import { loadDbEnv } from "../env.ts";

/**
 * Runs a db command against DATABASE_URL and exits: 0 on success, 1 on failure with a
 * readable message (so Compose and deploy scripts can stop on a failed migration).
 */
export const runCommand = async (name: string, command: (db: Database) => Promise<void>) => {
  let env: ReturnType<typeof loadDbEnv>;
  try {
    env = loadDbEnv();
  } catch (error) {
    if (error instanceof EnvValidationError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }

  const db = createDb({ url: env.DATABASE_URL, max: 1 });
  try {
    await command(db);
    console.log(`[db] ${name}: done`);
  } catch (error) {
    console.error(`[db] ${name} failed:`, error);
    process.exitCode = 1;
  } finally {
    await closeDb(db);
  }
};

export const log = (message: string) => console.log(`[db] ${message}`);
