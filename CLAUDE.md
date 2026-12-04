# boilerplate

pnpm + Turborepo monorepo: React web app (`apps/web`), Hono API (`apps/api`), Postgres through Drizzle (`packages/db`), shared zod contracts (`packages/shared`).
<!-- example:start -->
The notes feature is the reference slice: copy its shape for new features.
<!-- example:end -->
<!-- no-example: The notes example was removed from this project; it is still in the template ({{templateUrl}}) as the pattern to copy. -->
`AGENTS.md` is a symlink to this file.

## Standards

Read the standard before changing code in its area. They hold the rules; this file only points at them.

- API module, errors, auth, env variables: `docs/standards/api.md`
- Web routes, query hooks, forms, UI: `docs/standards/web.md`
- Tables, migrations, expand/contract, seed: `docs/standards/database.md`
- Test seams and the integration harness: `docs/standards/testing.md`
- Branches, hooks, commit messages, releases: `docs/standards/git-workflow.md`
- CI and the remote cache: `docs/standards/ci.md`
- Domain terms (slice, module, seam, ...): `GLOSSARY.md`. Decisions and their reasons: `docs/adr/`.

## Commands

Run from the repo root with the Node in `.nvmrc`.

- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`: the checks CI runs. All four pass before work is done.
<!-- example:start -->
- `pnpm test:integration`: API and db tests against a real Postgres at `DATABASE_URL` (plus MinIO for attachments): `docker compose up -d postgres minio minio-init` first.
<!-- example:end -->
<!-- no-example: - `pnpm test:integration`: API and db tests against a real Postgres at `DATABASE_URL`: `docker compose up -d postgres` first. -->
- `pnpm test:e2e`: Playwright journeys against the running Compose stack (`docker compose up -d`).
- `pnpm db:generate --name <what_it_does>`: write a migration from the schema. `pnpm db:migrate` applies it.
- `pnpm run doctor` diagnoses a broken setup (plain `pnpm doctor` is pnpm's built-in).
- After adding a web route, `pnpm --filter @boilerplate/web build` regenerates `apps/web/src/route-tree.gen.ts`; commit it.

A Claude Code hook formats every file you edit with Biome and shows the lint errors it can't fix: fix them before moving on.

## Commits

Conventional commits, checked by commitlint on every commit and on the PR title (full guide: `docs/standards/git-workflow.md`):

- `type(scope): description`, header at most 100 characters.
- Types: `feat` `fix` `refactor` `perf` `style` `test` `docs` `build` `ops` `chore`.
- Optional scope: `web` `api` `db` `shared` `config` `infra` `docker` `deps`.
- Description: lowercase, imperative ("add", never "added" or "adds"), no trailing period.
- Breaking change: `!` before the colon, plus a `BREAKING CHANGE: ` footer when the header doesn't explain the migration.
- Issue references go in the footer (`Closes #12`), never in the scope.

Lefthook runs Biome on staged files, commitlint on the message and `pnpm typecheck` on push. When a hook fails, fix the cause and commit again.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for jerryiscool24/boilerplate, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
