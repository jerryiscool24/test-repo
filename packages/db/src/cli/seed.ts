// `pnpm db:seed`: inserts demo data (idempotent). Runs automatically on the first
// `docker compose up` through the setup command.
import { seed } from "../seed.ts";
import { log, runCommand } from "./run-command.ts";

await runCommand("seed", (db) => seed(db, log));
