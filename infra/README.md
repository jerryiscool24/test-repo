# Infrastructure

All AWS infrastructure is a TypeScript CDK app in `infra/cdk` (workspace `@boilerplate/infra`).
One AWS account holds both environments, separated by naming and IAM.

## Stacks

| Stack                    | Contents                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `<prefix>-shared`        | ECR repositories (`<prefix>/api`, `<prefix>/web`), GitHub OIDC provider and deploy role, SES domain identity and configuration set, SNS alarm topic |
| `<prefix>-staging`       | VPC, t4g EC2 app server (Amazon Linux 2023, Docker), RDS Postgres, private S3 bucket, SSM parameters, log groups, alarms |
| `<prefix>-production`    | Same as staging, larger, Multi-AZ database with deletion protection                           |

Per-environment sizes live in `infra/cdk/src/environment-settings.ts`.

- **Network:** two public subnets (app server, Elastic IP, ports 80/443 only, no SSH) and two
  isolated private subnets (database). No NAT gateway.
- **Database:** Postgres 18 on Graviton, reachable only from the app server's security group,
  7-day automated backups, encrypted. Staging: `db.t4g.micro`, single-AZ. Production:
  `db.t4g.small`, Multi-AZ, deletion protection, retained on stack deletion. The master password
  is generated into Secrets Manager as `<prefix>/<env>/database-master`.
- **App server role:** reads only `/<prefix>/<env>/*` in SSM Parameter Store (and decrypts it
  through SSM), reads and writes only its own bucket, pulls from ECR, writes only to its own log
  groups, sends email through the SES identity, and runs the SSM agent for Run Command. It does
  not use `AmazonSSMManagedInstanceCore`, because that policy can read every parameter.
- **Deploy role** (`<prefix>-github-deploy`): assumable through GitHub OIDC only by this
  repository's `main` branch and its `staging` and `production` GitHub Environments. It can push
  to the project's ECR repositories and run `AWS-RunShellScript` on instances tagged
  `Project=<prefix>`.
- **Alarms** (per environment, all to the shared SNS topic): instance status check, instance CPU,
  database CPU, database free storage, and health-check failure. The instance runs
  `GET /api/health` through Nginx every minute (systemd timer from the user data) and logs `OK`
  or `FAIL` to `/<prefix>/<env>/health-check`; a metric filter counts failures, and no reports
  at all also counts as failing.

## Configuration (`infra/cdk/cdk.json` context)

| Key              | Meaning                                                                 |
| ---------------- | ----------------------------------------------------------------------- |
| `region`         | The only place the AWS region is set                                    |
| `stackPrefix`    | Prefix for stack, resource, SSM and log names (renamed by the init command) |
| `githubRepo`     | `owner/name` allowed to assume the deploy role                          |
| `alarmEmail`     | Address subscribed to alarms (empty: no subscription)                   |
| `sesDomain`      | Domain verified in SES for sending                                      |
| `environments.<env>.domain` | Host the environment is served on (S3 CORS origin, `APP_URL`) |

Override any value per command with `-c key=value`. Stacks are pinned to the region but not to an
account, so `cdk synth` needs no AWS credentials and does no lookups; the account comes from the
credentials used for `cdk deploy`.

## Commands

```sh
pnpm --filter @boilerplate/infra synth        # synthesize to infra/cdk/cdk.out (no AWS access)
pnpm --filter @boilerplate/infra test         # assertions + snapshot of each stack
pnpm --filter @boilerplate/infra test -u      # accept an intended template change
pnpm --filter @boilerplate/infra cdk diff     # compare with what is deployed (needs credentials)
pnpm --filter @boilerplate/infra cdk deploy --all
```

Snapshots are synthesized from the real `cdk.json`, so any change to it or to the stacks shows up
as a snapshot diff to review.

## First deploy

1. Set the context values above, then bootstrap once per account and region:
   `pnpm --filter @boilerplate/infra cdk bootstrap`.
2. `pnpm --filter @boilerplate/infra cdk deploy --all`. If the account already has a GitHub OIDC
   provider, deploying the shared stack fails: delete the unused one or import it instead of
   creating `GithubOidcProvider`.
3. Confirm the SNS subscription email. Publish the `DkimRecord*` outputs of the shared stack as
   CNAME records, and request SES production access (new accounts are in the sandbox).
4. Point each environment's domain (A record) at its `PublicIp` output.
5. Set the secret parameters listed in each environment stack's `SecretParameters` output:

   ```sh
   aws ssm put-parameter --type SecureString --name /<prefix>/<env>/DATABASE_URL --value 'postgres://...'
   ```

   Build `DATABASE_URL` from the `<prefix>/<env>/database-master` secret and the
   `DatabaseEndpoint` output. Non-secret parameters (`APP_URL`, `S3_BUCKET`, `S3_REGION`,
   `MAIL_FROM`, `SES_CONFIGURATION_SET`) are created by CDK. The parameter name list lives in
   `infra/cdk/src/ssm-parameters.ts`.

## Production stack (images, Nginx, Compose)

The instance runs `infra/compose.production.yaml` from `/opt/app` with two images from ECR:

| Image | Dockerfile | Contents |
| ----- | ---------- | -------- |
| `<prefix>/api` | `docker/api.Dockerfile` | API bundled with tsdown (workspace packages inlined), production `node_modules` only (`pnpm deploy --prod`), `packages/db/migrations`, Node on Alpine, user `node` |
| `<prefix>/web` | `docker/web.Dockerfile` | Vite build served by unprivileged Nginx (uid 101, ports 8080/8443), config from `infra/nginx` |

Services: `migrate` (the API image running `node dist/migrate.mjs`; exits non-zero on failure),
`api` (starts only after `migrate` completed successfully), `nginx` (host ports 80/443) and
`certbot`. There is no separate migrate image. Containers log to
`/<prefix>/<env>/containers` through the `awslogs` driver.

**Config and secrets.** Images contain no secrets. At start, the API and migrate load every
parameter under `SSM_PARAMETER_PATH` (`/<prefix>/<env>`, set by the compose file) and expose it
under its last path segment (`/boilerplate/staging/DATABASE_URL` becomes `DATABASE_URL`).
Variables already set in the container env win. Without `SSM_PARAMETER_PATH` (locally) the env
is used as is. Code: `apps/api/src/config/runtime-env.ts`.

**Nginx** (`infra/nginx`): `/` serves the SPA (unknown paths fall back to `index.html`,
`/assets/` cached as immutable), `/api/` proxies to `api:3000` (resolved per request, so
redeploys need no reload) with `limit_req` at 10 r/s per IP, burst 20, and a JSON 429.
Security headers (CSP, HSTS over HTTPS, nosniff, frame denial, referrer and permissions
policies) live in `snippets/security-headers.conf`. The browser uploads attachments straight to
S3 through presigned URLs, so the bucket origin must be in the CSP `connect-src`: set
`CSP_CONNECT_SRC` (required by the compose file) to `https://<bucket>.s3.<region>.amazonaws.com`
(space-separate several sources). The web image renders it from `templates/csp.conf.template`.

**TLS.** Set `TLS_DOMAIN` and `TLS_EMAIL`. Until a certificate exists Nginx serves plain HTTP
and answers ACME challenges. `certbot` (uid 101, sharing volumes with Nginx) requests the
certificate (webroot), then tries renewal every 12 hours. Nginx checks the certificate every
minute and switches to HTTPS or reloads by itself (`nginx-site.sh`). Use the Let's Encrypt
staging CA while testing DNS with
`ACME_SERVER=https://acme-staging-v02.api.letsencrypt.org/directory`. Delete the
`letsencrypt` volume before switching to the production CA.

**Sentry.** Off unless a DSN is set: `SENTRY_DSN` (SSM secret) for the API, `VITE_SENTRY_DSN`
(build arg, public) for the web app. Releases are named by `SENTRY_RELEASE` (the git SHA). Both
builds upload source maps when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` are set.
Pass the token as a build secret (`--secret id=sentry_auth_token,env=SENTRY_AUTH_TOKEN`) and the
rest as build args. The web build deletes its maps after upload. The API keeps its maps in the
image (`node --enable-source-maps`).

### Run it locally

```sh
pnpm prod:up         # build both images, start Postgres, MinIO + the stack, http://localhost:8080
curl http://localhost:8080/api/health
pnpm prod:down       # stop and delete the volumes
pnpm prod:tls-test   # the same, plus Certbot against Pebble (a local test ACME server)
```

`infra/compose.local.yaml` (with `infra/local.env`) layers onto the production file. It adds
Postgres, MinIO for attachments (S3 API on host port 9010, bucket created on start), builds the
images, takes config from env instead of SSM and logs to Docker.
`infra/compose.tls-test.yaml` serves the site as `app.test` and gets a real certificate
from Pebble over HTTP-01. See the comments in that file for checking issuance and forcing a
renewal.

Build images for the instances (arm64) with
`docker buildx build --platform linux/arm64 -f docker/api.Dockerfile .`.

## Deploys

GitHub Actions builds the images on every push to `main` and deploys them with
`infra/deploy/deploy.sh` through SSM Run Command (staging, then production after approval).
Setup, rollback and releases: [`docs/deploy.md`](../docs/deploy.md).

## Upgrade paths

Separate AWS accounts, a load balancer with ACM certificates, CloudFront and a self-hosted
Turborepo remote cache are deliberately not built. How to add each one:
[`docs/upgrade-paths.md`](../docs/upgrade-paths.md).
