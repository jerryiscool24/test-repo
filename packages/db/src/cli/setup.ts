// `pnpm db:setup`: migrate, then seed if the database was fresh.
// The Compose `db-setup` service runs it before the API starts.
import { setupDatabase } from "../setup.ts";
import { log, runCommand } from "./run-command.ts";

await runCommand("setup", async (db) => {
  await setupDatabase(db, log);
});
