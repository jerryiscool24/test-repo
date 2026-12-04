# CI standards

Rules for writing and changing GitHub Actions workflows and Turborepo tasks. What runs where, and how to set up the remote cache: [docs/ci.md](../ci.md). Deploys: [docs/deploy.md](../deploy.md).

## Never print secrets

**Tasks must not print secrets: not in scripts, test output, build logs or error messages.** Turborepo stores every task's log in its cache artifacts and replays it on cache hits, on teammates' machines and in CI. Anything a task prints is shared with everyone who can read the cache. The artifact holds the raw log: GitHub's masking of secrets in the Actions UI doesn't protect it. ([ADR-0010](../adr/0010-vercel-remote-cache-with-oidc.md))

- Don't echo env values, connection strings or tokens, even while debugging. Print whether a value is set, never the value.
- Don't log full request bodies, headers or config objects in tests or the API.
- Never set `TURBO_REMOTE_CACHE_SIGNATURE_KEY` in a workflow's `env:`. The setup action handles it, and only switches the remote cache on when the key is present and long enough.

## Workflows

- **Start every job that runs turbo with the shared setup action**, right after `actions/checkout`: `uses: ./.github/actions/setup`. It installs pnpm and Node, signs in to the remote cache, writes `.env` from `.env.example` and installs dependencies. The job needs `permissions: id-token: write` for the cache's OIDC sign-in.
- **Run tasks through turbo** (`pnpm exec turbo run <task>`), with `--affected` on PRs, so only changed workspaces run and unchanged tasks replay from the cache.
- **The remote cache never decides whether CI passes.** Fork PRs run without it, and a job must pass with the cache off. Don't add steps that depend on it.
- **AWS only through OIDC.** Assume the deploy role with `aws-actions/configure-aws-credentials` and the job's OIDC token. Never store AWS access keys in GitHub. `scripts/github-workflows.test.ts` fails if a workflow mentions them.
- **Pin third-party actions to a full commit SHA**, with the version in a comment (`uses: actions/checkout@<sha> # v7.0.1`). Renovate updates both, and `scripts/github-workflows.test.ts` checks the pinning.
- **Pass untrusted event data** (PR titles, branch names, issue text) to scripts through `env:`, never by interpolating `${{ }}` into `run:`.
- **Least privilege:** set `permissions: contents: read` at the top of a workflow and grant more per job only where it is needed.
- `scripts/github-workflows.test.ts` also checks the deploy pipeline's promises (production deploys the tag staging got, only the images job builds, production containers log to CloudWatch). Keep it passing when you edit workflows, and extend it when you add a promise.

## Turborepo tasks

- Turborepo runs in strict env mode: a task only sees the variables listed for it in `turbo.json`. When a build or test needs a new variable, add it to that task's `env` (it becomes part of the cache key) or `passThroughEnv` (not part of the key; use it for secrets such as `SENTRY_AUTH_TOKEN`).
- Declare every task's `outputs` so cache hits restore its files.
- `.env` and `.env.example` are global dependencies: changing `.env.example` invalidates every task.

## Dependencies and audits

- `pnpm audit --audit-level high` runs on every PR and fails only on high or critical advisories. Fix or upgrade rather than ignore. If an advisory doesn't apply, document why in the PR that ignores it.
- Don't bypass pnpm's minimum release age or install-script approvals (`allowBuilds` in `pnpm-workspace.yaml`) to get a package in. Pick an older version, or approve the build script deliberately in its own PR.
