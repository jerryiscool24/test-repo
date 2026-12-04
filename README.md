# boilerplate

<!-- example:start -->
The team's starting point for new projects: a pnpm + Turborepo monorepo with a React web app, a Hono API, Postgres, a local Docker stack, CI/CD to AWS and written standards. A small example feature (sign-up and login, notes, file attachments) shows where code goes and how each layer is tested.
<!-- example:end -->
<!-- no-example: A pnpm + Turborepo monorepo with a React web app, a Hono API, Postgres, a local Docker stack, CI/CD to AWS and written standards. Sign-up and login are built in. The notes example was removed from this project; it is still in the template ({{templateUrl}}) as the pattern to copy. -->

<!-- template:start -->
## Start a new project from this template

1. On GitHub, click **Use this template** and create the repository. Clone it.
2. Run the init command with the project name (lowercase letters, digits and hyphens):

   ```sh
   pnpm init:project acme-app                # keep the example feature (notes, attachments)
   pnpm init:project acme-app --no-example   # start from the skeleton with auth only
   ```

   It renames the package scope (`@acme-app/*`), the Docker Compose project, the image and ECR
   names, the CDK stack prefix and this title, prints the one-time setup checklist (remote cache,
   AWS, GitHub Environments), and deletes itself. It runs before any install (Node only), then
   runs `pnpm install` and lets Biome re-sort the imports the new scope moved (`--skip-install`
   leaves both to you). The GitHub repository allowed to deploy comes from the `origin` remote,
   or pass `--repo owner/name`.
3. Commit the result, then follow the quick start below.

<!-- template:end -->

## Quick start

You need Docker, plus Node (the version in `.nvmrc`) and pnpm to join the build cache. The first `docker compose up` downloads images and dependencies, so the very first start depends on your connection; after that it takes seconds.

```sh
# 1. Clone
git clone <repo-url> my-project && cd my-project

# 2. Env file (works as is for local development)
cp .env.example .env

# 3. Join the shared Turborepo remote cache (once per machine and clone)
nvm use                       # or fnm use
pnpm install                  # also installs the git hooks
pnpm exec turbo login         # opens the browser to sign in to Vercel
pnpm exec turbo link          # pick the team's Vercel scope
export TURBO_REMOTE_CACHE_SIGNATURE_KEY="<key from the password manager>"   # add to ~/.zshrc

# 4. Start everything
docker compose up
```

5. Open http://localhost:5173 and log in as `demo@example.com` / `demo-password-123`. Emails (sign-up verification, password reset) land in Mailpit at http://localhost:8025.

Step 3 is what makes builds, tests and typechecks that already ran in CI or on a teammate's machine replay instead of running again. It doesn't affect `docker compose up`, so you can do it later. Setting up the cache for a brand-new project (Vercel team, OIDC policy, `TURBO_TEAM` variable, signature key): [docs/ci.md](docs/ci.md#one-time-setup-for-a-new-project).

If something doesn't work, run `pnpm run doctor`. It checks your Node and pnpm versions, whether Docker is running and whether `.env` exists, prints a fix for each problem, and warns when the repo isn't linked to the remote cache or the signature key is missing. (Plain `pnpm doctor` runs pnpm's own diagnostics instead.)

### What runs

| Service    | URL / port                                         | Notes                                    |
| ---------- | -------------------------------------------------- | ---------------------------------------- |
| web        | http://localhost:5173                              | Vite HMR; proxies `/api` to the api      |
| api        | http://localhost:3000/api/health                   | `tsx watch` hot reload                   |
| Postgres   | `localhost:5432`                                   | credentials in `.env`; migrated and seeded on first start |
| MinIO      | S3 API `localhost:9000`, console `:9001`           | bucket `S3_BUCKET` created on start      |
| Mailpit    | SMTP `localhost:1025`, inbox http://localhost:8025 | catches all outgoing mail                |

The repo is bind-mounted into the api and web containers, so source edits apply without a restart. Container `node_modules` live in Docker volumes and are synced with the lockfile each time a container starts. Every host port can be moved in `.env` (`API_PORT`, `WEB_PORT`, `POSTGRES_PORT`, ...) if something else holds it. The `db-setup` service applies migrations on every start and seeds demo data only into a fresh database.

### Running the apps on the host

For faster feedback, keep the infrastructure in Docker and run the apps natively:

```sh
docker compose up -d postgres minio minio-init mailpit
# or, with the full stack running: docker compose stop api web
pnpm db:setup          # migrate, and seed a fresh database
pnpm dev               # api on :3000, web on :5173 (proxies /api to the api)
```

pnpm is pinned through `packageManager` and switches itself to that version (Node 25+ has no Corepack).

## Commands

| Command                 | What it does                                                    |
| ----------------------- | --------------------------------------------------------------- |
| `pnpm dev`              | Run every app in watch mode                                     |
| `pnpm build`            | Build every app                                                 |
| `pnpm lint`             | Biome lint and format check                                     |
| `pnpm format`           | Apply Biome fixes and formatting                                |
| `pnpm typecheck`        | TypeScript across all workspaces                                |
| `pnpm test`             | Unit tests across all workspaces                                |
| `pnpm test:integration` | API and database integration tests (needs Postgres and MinIO)   |
| `pnpm test:e2e`         | Playwright end-to-end tests against the running Compose stack   |
| `pnpm db:generate`      | Generate a SQL migration from schema changes                    |
| `pnpm db:migrate`       | Apply pending migrations                                        |
| `pnpm db:seed`          | Insert demo data                                                |
| `pnpm db:setup`         | Migrate, then seed a fresh database                             |
| `pnpm prod:up`          | Run the production images and Nginx locally (http://localhost:8080); `pnpm prod:down` stops them |
| `pnpm run doctor`       | Diagnose local setup problems                                   |

## Layout

| Path | What lives there |
| ---- | ---------------- |
| `apps/api` | Hono API with Better Auth. `src/app.ts` builds the app and exports `AppType`; features live in `src/modules/<name>/` (routes, service, repo) |
| `apps/web` | React, Vite, Tailwind, TanStack Router and Query. Thin `src/routes/`, feature code in `src/features/<name>/`, owned shadcn/ui components in `src/components/ui/` |
| `packages/db` | Drizzle schema for every table, SQL migrations, seed, database client and test database helpers |
| `packages/shared` | zod request and response schemas, error format and pagination, used by both apps |
| `packages/config` | Shared TypeScript bases, Biome and commitlint config, Tailwind preset |
| `e2e` | Playwright end-to-end tests against the Compose stack (`pnpm test:e2e`; see [testing.md](docs/standards/testing.md#2-browser-end-to-end)) |
| `infra/cdk` | AWS CDK app: shared, staging and production stacks |
| `infra/nginx`, `infra/compose.production.yaml`, `infra/deploy` | The production edge, stack and deploy scripts |
| `docker/` | Dockerfiles: `dev.Dockerfile` for local development, `api.Dockerfile` and `web.Dockerfile` for production |
| `scripts/` | Repo tooling such as the doctor command |
| `.github/` | Workflows, the shared setup action, PR and issue templates, CODEOWNERS |

## Commits

Messages follow `<type>(<optional scope>): <lowercase imperative description>`, for example `feat(api): let users attach files to notes`. Types: `feat fix refactor perf style test docs build ops chore`. Scopes: `web api db shared config infra docker deps`. A Lefthook hook checks every message, and CI checks every PR title (PRs are squash-merged). Full guide: [docs/standards/git-workflow.md](docs/standards/git-workflow.md).

## Documentation

**Standards** (how we write code here):

- [API](docs/standards/api.md): modules, error format, auth, storage, configuration, logging
- [Web](docs/standards/web.md): routes, query hooks, UI components, browser env, code style
- [Database](docs/standards/database.md): table conventions and the migration policy (expand, then contract)
- [Testing](docs/standards/testing.md): the seams and what makes a good test
- [Git workflow](docs/standards/git-workflow.md): branches, PRs, the full commit guide, releases
- [CI](docs/standards/ci.md): rules for workflows and turbo tasks, including never printing secrets

**Decisions and vocabulary:**

- [Architecture decision records](docs/adr/): why things are the way they are. Read the relevant ones before changing an area.
- [Glossary](GLOSSARY.md): module, service, repo, slice, environment and the other terms we use.

**AI agents:**

- [CLAUDE.md](CLAUDE.md) (and `AGENTS.md`, a symlink to it): the short instructions every agent reads, pointing at the standards above.
- `.claude/settings.json`: shared Claude Code permissions (pnpm, docker compose, gh) and a hook that formats each edited file with Biome. Personal overrides go in `.claude/settings.local.json` (gitignored).
- Project skills in `.claude/skills/`: `add-api-resource` builds a new resource through every layer like the notes example; `add-migration` generates a migration and checks it against the running version.

**Operations:**

- [CI and the remote cache](docs/ci.md): what runs on a PR, setting up the Vercel Remote Cache, joining it as a developer
- [Deploys, rollbacks and releases](docs/deploy.md): the pipeline, production promotion, rolling back to a previous image tag
- [Infrastructure](infra/README.md): the CDK stacks, first deploy, the production stack and running it locally
- [Upgrade paths](docs/upgrade-paths.md): separate AWS accounts, load balancer with ACM, CloudFront, a self-hosted remote cache
