---
name: add-migration
description: Generate and review a database migration. Use when a change to packages/db/src/schema needs a migration, or when adding, renaming, dropping or retyping a table, column or index.
---

# Add a migration

A migration is safe when the API version **running in production** keeps working after it applies, because deploys migrate before the new API starts and a rollback runs an older image against the newer schema. The rules are in `docs/standards/database.md` ("Migration policy" and "Expand, then contract"); read both sections before step 1.

## 1. Change the schema

Edit the table file in `packages/db/src/schema/` (conventions: `docs/standards/database.md`, "Table conventions"). A new table file is also spread into `schema` in `packages/db/src/schema.ts`. The auth tables are generated: change `packages/db/src/auth-options.ts` and run `pnpm --filter @boilerplate/db generate:auth` instead of editing `schema/auth.ts`.

Done when `pnpm --filter @boilerplate/db typecheck` passes.

## 2. Generate

```sh
pnpm db:generate --name <what_it_does>    # snake_case verb phrase: add_note_tags, drop_notes_legacy_title
```

Done when exactly one new `packages/db/migrations/NNNN_<what_it_does>.sql` exists, plus its snapshot and journal entry in `migrations/meta/`, and no older migration file changed (`git status packages/db/migrations`). If drizzle-kit asks whether a column was renamed or created, the schema change is a rename: stop and split it into expand and contract steps (step 4) instead of answering.

## 3. Review the SQL

Read every statement in the new file and write down, per statement, what it locks and whether it rewrites or scans the whole table:

- `CREATE TABLE`, and indexes or foreign keys on a table created in the same migration, nullable `ADD COLUMN`, `ADD COLUMN ... DEFAULT <constant>`: metadata only, fast.
- `CREATE INDEX` on an existing large table: blocks writes while it builds (the migrator runs in a transaction, so `CONCURRENTLY` is unavailable). Flag it for a quiet deploy.
- `SET NOT NULL`, `ADD CONSTRAINT ... FOREIGN KEY` / `CHECK` on an existing table, narrowing `ALTER COLUMN ... TYPE`: scan or rewrite the table under a lock, and fail if existing rows break the rule.
- Data changes (`UPDATE`, `DELETE`): run inside the deploy; keep them small or move them to a later step.

Done when every statement has a note and the SQL matches the schema change you intended (no unrelated drift from another branch).

## 4. Check compatibility with the running version

The running version is the code on the last deployed commit, not your branch. Find it:

```sh
gh run list --workflow main.yml --branch main --status success --limit 1 --json headSha
```

If it returns nothing or fails (no deploy has run yet), use `origin/main`. Run `git fetch origin`, then search that commit's code for every table and column the migration touches:

```sh
git grep -n "<columnInCamelCase>\|<column_in_snake_case>" <sha> -- apps packages
```

Classify the migration against the table in `database.md`:

- **Expand** (only adds tables, nullable or defaulted columns, indexes, or widens a type): compatible. Old code ignores what it doesn't know.
- **Anything that removes, renames, retypes or tightens** something the running code reads or writes (drop, rename, `NOT NULL` without a default, narrower type): incompatible. Ship only the current step of the expand, migrate, contract sequence in this PR, and list the remaining steps in the PR description so each one deploys before the next merges.

Done when you can name the running commit, every grep hit is accounted for, and the migration is classified as expand or as one step of a sequence.

## 5. Prove it applies

```sh
pnpm db:migrate                                  # local database, from the root .env
pnpm --filter @boilerplate/db test:integration   # migrations apply to a fresh database
```

Then run `pnpm lint`, `pnpm typecheck` and `pnpm test`. Done when all of them pass. Commit the schema, the SQL and `migrations/meta/` together, for example `feat(db): add tags to notes`.

When the migration must merge after another branch's migration, regenerate it: `docs/standards/database.md`, "Parallel branches".
