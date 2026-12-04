# Deploys, rollbacks and releases

Merging to `main` deploys to staging automatically. Production gets the exact same images after
a required reviewer approves. GitHub Actions reaches AWS only through short-lived OIDC
credentials for the CDK deploy role, and reaches the servers only through SSM Run Command: no AWS
keys, no SSH. Infrastructure itself is deployed by hand with CDK (`infra/README.md`).

## The pipeline

| Workflow | Trigger | What it does |
| -------- | ------- | ------------ |
| `.github/workflows/main.yml` | push to `main` | 1. **PR checks**: reuses `ci.yml` (everything, not only affected workspaces) and `e2e.yml` (the Playwright suite against the Compose stack), in parallel. 2. **Images**: builds `api` and `web` for `linux/arm64` and pushes them to ECR as `<prefix>/api:<git-sha>` and `<prefix>/web:<git-sha>`. 3. **Staging**: `deploy.yml` with that SHA. 4. **Production**: `deploy.yml` with the same SHA, after approval |
| `.github/workflows/deploy.yml` | called by `main.yml`, or run by hand | Deploys an image tag that is already in ECR to one environment |
| `.github/workflows/release-please.yml` | push to `main` | Keeps a release PR up to date; merging it creates the tag and GitHub Release |
| `.github/workflows/ci.yml` | pull request (and reused by `main.yml`) | PR checks, including `cdk synth` and the CDK snapshot tests when `infra/cdk` changes (see `docs/ci.md`) |

### What a deploy does

`deploy.yml` checks out the commit the images were built from and runs
`infra/deploy/deploy.sh <environment> <sha>`:

1. Checks that both images exist in ECR for that tag.
2. Finds the one running instance tagged `Project=<prefix>` and `Environment=<environment>`.
3. Sends one SSM Run Command (`AWS-RunShellScript`) carrying `infra/deploy/remote-deploy.sh`,
   `infra/compose.production.yaml` and the release's settings, then waits for it and prints
   its output.

On the instance, `remote-deploy.sh`:

1. Reads `S3_BUCKET` and `S3_REGION` from the environment's SSM path to allow the bucket origin
   in the CSP (`CSP_CONNECT_SRC`).
2. Logs in to ECR and writes `/opt/app/compose.yaml` and `/opt/app/.env` (`API_IMAGE`,
   `WEB_IMAGE`, `IMAGE_TAG`, `APP_ENV`, `AWS_REGION`, `STACK_PREFIX`, `TLS_DOMAIN`,
   `TLS_EMAIL`, `CSP_CONNECT_SRC`).
3. `docker compose pull`.
4. `docker compose run --rm migrate`. **If the migration fails, the deploy stops**: the previous
   compose file and `.env` are put back and the running containers are not touched.
5. `docker compose up --detach --wait`, then checks `http://localhost/api/health`.
6. Appends the tag to `/opt/app/deploy-history` and prunes unused images older than ten days.

The app reads its secrets from SSM Parameter Store when its containers start. Nothing secret
goes through GitHub. Container logs go to CloudWatch (`/<prefix>/<env>/containers`) through the
`awslogs` driver.

Region, stack prefix and each environment's domain (used as `TLS_DOMAIN`) come from
`infra/cdk/cdk.json`. They are set nowhere else.

## One-time setup

Do this after the CDK stacks are deployed and the SSM secrets are set (`infra/README.md`,
"First deploy").

1. **Repository variables** (Settings > Secrets and variables > Actions > Variables):

   | Variable | Value |
   | -------- | ----- |
   | `AWS_DEPLOY_ROLE_ARN` | The `DeployRoleArn` output of the `<prefix>-shared` stack |
   | `TLS_EMAIL` | Let's Encrypt account email |
   | `ARM64_RUNNER` | Optional. Leave unset to build on GitHub's `ubuntu-24.04-arm` runner. If your plan has no arm64 runners, set `ubuntu-latest`: the build then emulates arm64 with QEMU (several times slower) |
   | `VITE_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Optional Sentry settings (public DSN for the browser, source map upload) |

   ```sh
   gh variable set AWS_DEPLOY_ROLE_ARN --body "arn:aws:iam::<account>:role/<prefix>-github-deploy"
   gh variable set TLS_EMAIL --body "ops@example.com"
   ```

2. **Secrets** (optional): `SENTRY_AUTH_TOKEN` for source map upload, and
   `RELEASE_PLEASE_TOKEN` (see "Releases" below).

3. **GitHub Environments** (Settings > Environments), named exactly `staging` and
   `production`, because the deploy role only trusts these two names:
   - `production`: add **Required reviewers**, and under **Deployment branches and tags** allow
     only `main`.
   - `staging`: no reviewers; allowing only `main` is recommended too.

The deploy role trusts `repo:<owner>/<repo>:ref:refs/heads/main` (image builds) and the two
environments (deploys). A fork or another branch can't assume it.

## Promoting to production

After staging is deployed, the Main run waits at the **Production** job. A reviewer opens the run
and chooses **Review deployments > Approve**. Production then runs the same migrate-then-deploy
steps with the same tag; nothing is rebuilt. If several merges land while production waits, only
the newest pending production deploy is kept.

## Rollback: redeploy a previous tag

A rollback is a normal deploy of an older image tag. Images in ECR are immutable and tagged with
the full git SHA, so any earlier `main` commit that went through the pipeline can be deployed
again.

1. **Pick the tag.** The last good deploys are in the history of the **Deploy** runs (Actions >
   Deploy), or on the instance (needs your own AWS credentials and the Session Manager plugin):

   ```sh
   aws ssm start-session --target <instance-id>   # Session Manager, still no SSH
   tail /opt/app/deploy-history
   ```

   Or list the commits on `main`: `git log --first-parent --format='%H %s' origin/main`.
2. **Deploy it** (staging first, then production if needed):

   ```sh
   gh workflow run deploy.yml -f environment=staging -f image-tag=<full-sha>
   gh run watch "$(gh run list --workflow deploy.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
   ```

   Or in the browser: Actions > Deploy > **Run workflow**. A production rollback still needs
   a reviewer's approval.
3. **Check it**: `curl https://<domain>/api/health`, and the containers' logs in CloudWatch.

The workflow checks out the commit of that tag, so the compose file rolls back with the images.

**Migrations are not rolled back.** The older API runs against the newer schema, which works
because every migration must stay compatible with the version before it (expand, then contract: see [standards/database.md](standards/database.md#migration-policy)).
If a migration itself was the problem, fix forward with a new migration. Restoring the database
from an RDS snapshot is the last resort.

A failed deploy (migration error, unhealthy stack) needs no rollback if the migration failed:
the old containers keep running. If `up` or the health check failed, redeploy the previous tag.

### Rollback drill

Run a rollback in staging once when the project is set up, and again after changing the
pipeline: deploy the previous `main` SHA to staging with `gh workflow run` as above, check
`/api/health` and `/opt/app/deploy-history`, then redeploy the latest SHA.

## Releases

release-please reads the commit types on `main` (squash-merged PR titles): a breaking change
bumps the major version, `feat` the minor, anything else the patch. It keeps one release PR
(`chore: release x.y.z`) open with the version bump in `package.json`, the
`.release-please-manifest.json` entry and `CHANGELOG.md`. Merging that PR tags `vX.Y.Z` and
creates the GitHub Release. Config: `release-please-config.json`.

Releases document what shipped; they don't trigger deploys. Every merge to `main`, including the
release PR, deploys to staging.

PRs opened with the workflow's default `GITHUB_TOKEN` don't trigger other workflows, so the release
PR gets no CI checks and can't satisfy required status checks. Store a fine-grained personal
access token or a GitHub App token (contents and pull requests: read and write) as the
`RELEASE_PLEASE_TOKEN` secret to fix that. Without it the workflow still works with
`GITHUB_TOKEN`.

## Troubleshooting

- **"is not in ECR"**: the tag has no image. Only commits that went through Main's images job
  have images.
- **"expected one running instance"**: the instance is stopped or replaced, or its tags changed.
- **The migration failed**: read the Deploy job's output (the last 24,000 characters of the
  command's output), or the `migrate` container's log in CloudWatch.
- **Could not read S3_BUCKET**: the environment stack isn't deployed, or its parameters were
  deleted.
- Run Command history: AWS console > Systems Manager > Run Command > Command history.

## Beyond one instance

Separate AWS accounts per environment, a load balancer with ACM certificates and CloudFront are
documented upgrade paths, not built: [upgrade-paths.md](upgrade-paths.md).
