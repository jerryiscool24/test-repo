# API standards

How code is organized and written in `apps/api` (Hono, Better Auth, Drizzle).
<!-- example:start -->
The notes module (`apps/api/src/modules/notes/`) is the reference: copy its shape for new features.
<!-- example:end -->
<!-- no-example: The notes example was removed from this project; it is still in the template ({{templateUrl}}) as the pattern to copy. -->
Terms such as module, routes, service and repo are defined in [GLOSSARY.md](../../GLOSSARY.md). Background: [ADR-0002, Hono RPC as the API contract](../adr/0002-hono-rpc-api-contract.md).

## Layout

| Path | What lives there |
| ---- | ---------------- |
| `src/app.ts` | `createApp(deps)` builds the app (middleware, routes, error handling) and exports `AppType`. It does not listen on a port |
| `src/server.ts` | Process entry point: loads and validates env, builds the dependencies, serves the app |
| `src/env.ts` | The API's zod env schema (`loadApiEnv`) |
| `src/modules/<name>/` | One folder per module: `<name>-routes.ts`, `<name>-service.ts`, `<name>-repo.ts`, and its tests |
| `src/middleware/` | Request ID, request logger, origin check, `requireAuth`, `validate`, the error handler |
| `src/errors.ts` | Typed application errors |
| `src/mailer/`, `src/storage/` | Ports (`Mailer`, `Storage`) and their adapters (SMTP/SES, S3/MinIO) |
| `src/testing/` | Integration test harness (`useTestApp`, `signInAsNewUser`, fakes) |

## Modules: routes, service, repo

Every module has the same three layers. `apps/api/src/modules/module-layers.test.ts` enforces the import rules, so a violation fails `pnpm test`.

- **Routes** (`<name>-routes.ts`): HTTP only. Validate input with `validate(target, schema)` from `@/middleware/validate`, using schemas from `@boilerplate/shared/<name>`. Call the service, pick the status code, return `c.json(...)`. No business rules and no Drizzle.
- **Service** (`<name>-service.ts`): business rules. Never imports `hono`. It takes the database, the signed-in user's id and validated input, returns API-shaped data (dates as ISO strings), and throws typed errors from `@/errors`. Import the repo as a namespace: `import * as notesRepo from "@/modules/notes/notes-repo"`.
- **Repo** (`<name>-repo.ts`): Drizzle queries only. It may import only `drizzle-orm` and `@boilerplate/db/*`, and only its own module's service imports it. A module never imports another module's repo: go through that module's service.

Modules export a function that takes what they need and returns a Hono sub-app, for example `notesRoutes({ auth, db })`. Mount it in `createApp` by chaining `.route("/notes", notesRoutes({ auth, db: deps.db }))`. Keep the chain unbroken, otherwise `AppType` loses the routes and the web client loses their types.

Add new external dependencies (a queue, a payment client) to `AppDeps` in `src/app.ts`, build them in `src/server.ts`, and give the test harness a default in `src/testing/test-app.ts`.

## Request and response contract

- Define request and response schemas once in `packages/shared/src/<name>.ts` and export them as a subpath (`@boilerplate/shared/notes`). Export both the input type (`z.input`, what clients send) and the output type (`z.output`, what the service receives after defaults and transforms).
- **Errors.** Every error response has the shape `{ error: { code, message, details? } }` (`errorResponseSchema` in `@boilerplate/shared/errors`). Services throw `ValidationError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError` or `ServiceUnavailableError` from `@/errors`. The one error handler (`src/middleware/error-handler.ts`) maps them to 400, 401, 403, 404, 409 and 503. Validation failures carry `details.issues: [{ path, message }]` with paths such as `json.title`. Unknown errors become a 500 `INTERNAL_ERROR` with a generic message: the real error is logged and sent to Sentry, never to the client.
- Don't leak whether another user's record exists: answer with 404, as the notes service does.
- Better Auth's own routes (`/api/auth/*`) keep Better Auth's response bodies, because its client depends on them.
- **Pagination.** List endpoints use the cursor convention in `@boilerplate/shared/pagination`: query `paginationQuerySchema` (`limit` 1 to 100, default 20; optional `cursor`), response `pageSchema(item)`, which is `{ items, nextCursor }`, with `nextCursor: null` on the last page. The repo fetches `limit + 1` rows and the service calls `toPage`. With UUIDv7 ids, order by id descending to list newest first.
- `DELETE` answers 204 with no body; `POST` that creates answers 201 with the created resource.

## Auth

Better Auth runs inside the API at `/api/auth/*`: email and password, required email verification, password reset, and database sessions in an httpOnly cookie. The web app and the API share one origin (`APP_URL`), so the cookie is first-party ([ADR-0005](../adr/0005-same-origin-nginx-with-certbot.md)).

- Protect a module with `new Hono<AuthedEnv>().use(requireAuth(auth))` (`src/middleware/require-auth.ts`), then read `c.var.user` and `c.var.session`. Anonymous requests get 401 `UNAUTHORIZED`. Example: `src/modules/me/me-routes.ts`.
- State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) from an origin other than `APP_URL` or `TRUSTED_ORIGINS` get 403 (`src/middleware/origin-check.ts`).
- Auth routes are rate-limited by Better Auth, with counters in Postgres, keyed by the client IP in `X-Forwarded-For`. Nginx replaces that header with the address it saw, and the API reads it from the right (`advanced.ipAddress.trustedProxies` in `src/auth/auth.ts`), so a client-sent `X-Forwarded-For` can't choose or share a bucket.
- Google sign-in turns on when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are both set. The web app asks `GET /api/auth-config` which providers are on.
- Auth tables are generated from the Better Auth config into `packages/db/src/schema/auth.ts`: see [database.md](database.md#auth-tables).
- Locally, log in as the seeded demo user `demo@example.com` / `demo-password-123`. Verification and reset emails land in Mailpit.

## Email

Send email through the `Mailer` interface (`mailer.send({ to, subject, text, html? })`), never a provider SDK directly. `createMailer` picks SMTP (Mailpit locally) or SES (`MAIL_TRANSPORT=ses` in deployed environments). Tests capture sent emails in `t.emails`.

## File storage

User files never pass through the API. The API signs short-lived URLs and the browser uploads to and downloads from storage directly: MinIO locally and S3 in AWS, through the same `Storage` port (`src/storage/storage.ts`, adapter `s3-storage.ts`). Only the `S3_*` env differs.

- Locally, `S3_ENDPOINT` points at MinIO with `S3_FORCE_PATH_STYLE=true` and the MinIO root credentials. Compose gives the api container `S3_ENDPOINT=http://minio:9000` and an `S3_PUBLIC_ENDPOINT` on the host port, because presigned URLs must be reachable from the browser.
- In AWS only `S3_BUCKET` and `S3_REGION` are set (by CDK, in SSM). Credentials come from the instance role.
- Upload flow: `POST /api/notes/:noteId/attachments/uploads` returns a PUT URL signed for the file's size and content type. The browser PUTs the file, then `POST /api/notes/:noteId/attachments` records it under the file name sent there. `GET /api/notes/:noteId/attachments/:attachmentId/download` returns a 5-minute download link.
- Storage keys contain ids only (`notes/<noteId>/attachments/<attachmentId>`), never user-supplied file names.
- A note's files live under `noteFilesPrefix(noteId)` (`notes/<noteId>/`). Deleting the note deletes that whole prefix, including uploads that were never confirmed. If storage fails at that point the note stays deleted, and the API logs `could not delete a deleted note's files` with the prefix to clean up.

## Configuration

- Every variable the API reads is declared in `src/env.ts` (zod) and listed, with a comment, in `.env.example`. Entry points call `loadEnvOrExit(loadApiEnv)`, which exits with a readable message when a value is missing or invalid.
- An empty string counts as unset, so optional values can stay as empty lines in `.env`.
- Add a new variable in four places: `src/env.ts`, `.env.example`, the `passThroughEnv` list of the turbo `dev` task in `turbo.json`, and `infra/cdk/src/ssm-parameters.ts` for deployed environments ([ADR-0007](../adr/0007-ssm-parameter-store-for-secrets.md)). If the local production stack needs it too, add it to `x-local-api-environment` in `infra/compose.local.yaml`.

## Logging and health

- Logs are pino JSON lines. Inside a request, log with `c.var.logger`: it is bound to the request id, so every line can be traced in CloudWatch. Never use the root logger in request code. Each request also writes one `request completed` line with method, path, status and duration.
- Never log secrets, tokens, passwords or full request bodies.
- `GET /api/health` returns 200 `{ status: "ok", checks: { database: "ok" } }`, or 503 `SERVICE_UNAVAILABLE` when Postgres is unreachable. Nginx, deploys and the health-check alarm depend on it.

## Testing

API behavior is tested over HTTP through `useTestApp()` against a real Postgres. See [testing.md](testing.md).
