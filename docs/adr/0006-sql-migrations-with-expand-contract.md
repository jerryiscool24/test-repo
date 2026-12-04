# Committed SQL migrations, expand then contract

Schema changes start in the Drizzle schema (`packages/db/src/schema/`). `drizzle-kit generate` (`pnpm db:generate`) turns them into SQL files, which are reviewed and committed under `packages/db/migrations/`, so every database change shows up in a PR as plain SQL. `drizzle-kit push` is never used against a shared database. A deploy applies pending migrations in a one-off `migrate` container before the new API starts. If a migration fails, the deploy stops and the old containers keep running.

Every migration must work with the version of the app that is already running (expand, then contract). There are two reasons. The old API keeps serving traffic while the migration runs. And migrations are never rolled back, so a rollback runs an older image against the newer schema.

## Considered options

- **`drizzle-kit push`** (sync the database to the schema): leaves nothing to review, and can drop columns without warning. Rejected for anything except a throwaway local database.
- **Down migrations**: rarely tested, and they can't bring back dropped data. Rolling back by redeploying an older image only works if the schema stays compatible, which expand/contract guarantees. Mistakes are fixed forward with a new migration.

## Consequences

- Renames and type changes take several deploys: add the new column, backfill it and write to both, switch reads, then drop the old one. See [docs/standards/database.md](../standards/database.md).
- When two branches both generate migrations, they conflict in `migrations/meta/`. The one merged later regenerates its migration after merging.
