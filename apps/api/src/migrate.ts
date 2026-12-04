// Production migrate command: `node dist/migrate.mjs` in the API image (the one-off
// migrate container). Loads config like the server (SSM when SSM_PARAMETER_PATH is set),
// applies pending migrations and exits: 0 on success, 1 on any failure, so the deploy
// stops before the new API version starts.
//
// The migrations folder resolves relative to this file once bundled: /app/dist/migrate.mjs
// reads /app/migrations, which the Dockerfile copies from packages/db/migrations.
import { closeDb, createDb } from "@boilerplate/db/client";
import { loadDbEnv } from "@boilerplate/db/env";
import { runMigrations } from "@boilerplate/db/migrate";
import { loadEnvOrExit } from "@/config/load-env-or-exit";

const env = await loadEnvOrExit(loadDbEnv);
const db = createDb({ url: env.DATABASE_URL, max: 1 });

try {
  await runMigrations(db);
  console.log("[migrate] migrations applied");
} catch (error) {
  console.error("[migrate] migrate failed:", error);
  process.exitCode = 1;
} finally {
  await closeDb(db);
}
