# CI and the Turborepo remote cache

## What runs on a pull request

| Workflow                       | Job                          | What it does                                                                                     |
| ------------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------ |
| `.github/workflows/ci.yml`       | Lint, typecheck, test, build | Install (pnpm store cached), then Biome, typecheck, unit tests, integration tests (Postgres service container, MinIO container), build and CDK synth (snapshot tests run with the unit tests), each a `turbo run ... --affected` step |
| `.github/workflows/ci.yml`       | Dependency audit             | `pnpm audit --audit-level high`: lists every advisory, fails only on high or critical             |
| `.github/workflows/pr-title.yml` | Conventional PR title        | Runs the PR title through the same commitlint config as local commits (squash merges use the title) |
| `.github/workflows/e2e.yml`      | End-to-end tests             | Only when the PR touches `apps/`, `packages/`, `e2e/`, `docker/`, `compose.yaml` or dependencies: starts the Compose stack, runs Playwright (`pnpm test:e2e`, no retries), uploads the report, traces and screenshots as the `playwright-report` artifact on failure |

<!-- template:start -->
The template repository also runs `.github/workflows/template.yml` on every PR: it runs the init
command on a copy of the repository, with and without the example feature, then installs,
lints, typechecks, tests and builds each result and its Docker images. The init command deletes
that workflow from new projects.

<!-- template:end -->
On `main`, `.github/workflows/main.yml` reuses `ci.yml` (all workspaces, not only affected
ones) and `e2e.yml` (always, no path filter) before building images and deploying. See [`docs/deploy.md`](deploy.md).

Shared setup (pnpm, Node from `.nvmrc`, remote cache sign-in, `.env` from `.env.example`,
`pnpm install --frozen-lockfile`) lives in the composite action `.github/actions/setup`. Use it
in new workflows, right after `actions/checkout` and before any `turbo` command.

- **Affected only.** `--affected` compares the PR's base commit (`TURBO_SCM_BASE`) with the merge
  commit, so only changed workspaces and the workspaces that depend on them run. A change to a
  global input (`turbo.json`, `.env.example`) runs everything; a lockfile change runs the
  workspaces whose dependencies changed. The
  root tasks (`//#lint:root`, `//#typecheck:root`, `//#test:root`) always run; they are small and
  cached. Checkout uses `fetch-depth: 0` with `filter: blob:none` because `--affected` needs the
  history between base and head (too shallow a clone makes every workspace "affected").
- **Cache.** Tasks whose inputs didn't change replay from the Vercel Remote Cache, which
  developers share too. A re-run with no changes shows `cache hit, replaying logs` for every task
  and `FULL TURBO`.
- **Fork PRs** get no secrets and no OIDC token, so the setup action skips the remote cache and
  turbo runs every affected task locally. The checks are the same; only slower.
- The remote cache only makes runs faster and never decides whether they pass: the sign-in step
  has `continue-on-error`, and the cache is switched off (with a warning annotation) when the
  signature key secret is missing or too short, since turbo would otherwise fail the run.

## One-time setup for a new project

You need a Vercel account (Remote Cache is free on all plans and doesn't require hosting on
Vercel) and admin access to the GitHub repository.

1. **Vercel team.** Create a team for the project, or use an existing one, at
   https://vercel.com/teams. Note its slug (or ID, `team_...`) from the team's
   **Settings > General** page.
2. **OIDC policy.** In the team, open **Settings > Build and Deployment > OIDC Policies for CLI
   Access**, click **Add** next to **Turborepo CLI Policies**, name it (e.g. `github-ci`) and pick
   the GitHub account and repository. Leave the audience at its default. You can restrict it to a
   workflow or branch, but PR workflows run on many branches, so restrict by repository only. If
   the team ends up with more than one policy matching this repo, pass its ID as the action's
   `policy` input in `.github/actions/setup/action.yml`.
3. **`TURBO_TEAM` repository variable** (a variable, not a secret, so logs aren't masked):

   ```sh
   gh variable set TURBO_TEAM --body "your-team-slug"
   ```

4. **`TURBO_REMOTE_CACHE_SIGNATURE_KEY` secret.** Artifacts are signed with an HMAC key
   (`remoteCache.signature` in `turbo.json`); artifacts that fail verification count as cache
   misses. The key must be at least 32 bytes (`futureFlags.longerSignatureKey`). Generate one and
   store it as a repository secret, then share it with the team through your password manager:

   ```sh
   openssl rand -hex 32 | tee /dev/stderr | gh secret set TURBO_REMOTE_CACHE_SIGNATURE_KEY
   ```

   Everyone who writes to the cache must use the same key, or their artifacts won't verify.
5. **Check it.** Open a PR. The "Lint, typecheck, test, build" log should show `Remote caching
   enabled`. Re-run the job: every task should be a cache hit. If the setup step printed a
   "Turborepo remote cache off" warning, fix the variable or secret it names.

No long-lived Turborepo token is stored anywhere: each job exchanges its GitHub OIDC token
(`permissions: id-token: write`) for a short-lived token via
`vercel/setup-turborepo-remote-cache-action`, which revokes it when the job ends.

## Developers: join the shared cache

Once per machine and clone:

```sh
pnpm exec turbo login        # opens the browser to sign in to Vercel
pnpm exec turbo link         # pick the project's team; writes .turbo/config.json (git-ignored)
```

Then export the signature key in your shell profile (`~/.zshrc`, `~/.bashrc`). Turbo reads it
from the environment, not from `.env`:

```sh
export TURBO_REMOTE_CACHE_SIGNATURE_KEY="<key from the password manager>"
```

`pnpm run doctor` warns when the repo isn't linked or the key is missing or too short. Without
them, turbo just uses the local cache.

Local hashes include `.env` (a turbo global dependency). CI uses an unchanged copy of
`.env.example`, so your machine shares cache hits with CI only while your `.env` matches it;
teammates whose `.env` files are identical share hits with each other.

## Rules

The rules for workflows and turbo tasks are in [standards/ci.md](standards/ci.md). The most
important one: **tasks must not print secrets**, because Turborepo stores task logs in cache
artifacts and replays them on other machines and in CI.

## Alternative: self-hosted cache

A self-hosted server that implements Turborepo's Remote Cache API can replace Vercel. It is
documented, not built: see [upgrade-paths.md](upgrade-paths.md#self-hosted-turborepo-remote-cache).
