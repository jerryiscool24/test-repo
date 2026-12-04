// `pnpm db:migrate`: applies pending SQL migrations from packages/db/migrations.
import { runMigrations } from "../migrate.ts";
import { runCommand } from "./run-command.ts";

await runCommand("migrate", (db) => runMigrations(db));
