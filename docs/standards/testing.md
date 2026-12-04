# Testing standards

## What makes a good test

- **It checks behavior through a public seam**: an HTTP response, what a user sees in the browser, the outcome of running a script. It never reaches into internal functions, query shapes or component internals.
- **A refactor that keeps behavior the same doesn't break it.** If renaming a private function or reshaping a query fails a test, that test was checking implementation.
- **It uses the real database.** Never mock Postgres or Drizzle: integration tests run against a real Postgres, with a fresh database per test.
- **Only third-party services are faked, at their boundary.** Fake them where our code meets them: a port with a test implementation (the capturing `Mailer`), a local fake server (`apps/api/src/testing/fake-ssm.ts` speaks the SSM API), or MSW for third-party HTTP APIs called with `fetch` (add `msw` when the first such test appears). Storage uses a real MinIO, because it is cheap to run.
- **It arranges directly and asserts through the seam.** Insert rows with `t.db` to set up a scenario, then check the result through HTTP, not by querying tables.
- **Its name says the behavior** ("rejects GET /api/notes with 401"), and it reads top to bottom without shared mutable state between tests.

## The seams

### 1. API over HTTP (primary)

Integration tests (`*.integration.test.ts`, Vitest project `integration`) call the real Hono app through `app.request`, with no network listener, against a real Postgres. Each test gets its own database, copied from a migrated template (`CREATE DATABASE ... TEMPLATE`, about 50 ms) and dropped afterwards, so real transactions work inside the code under test.

Services and repos are covered through this seam, not tested on their own.

```ts
import { useTestApp } from "@/testing/test-app";
import { signInAsNewUser } from "@/testing/test-users";

describe("notes API", () => {
  const t = useTestApp();

  it("lists only the signed-in user's notes", async () => {
    const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
    const response = await browser.request("/api/notes");
    expect(response.status).toBe(200);
  });
});
```

What the harness (`apps/api/src/testing/test-app.ts`) gives a test:

| Member | Use |
| ------ | --- |
| `t.request(path, init)`, `t.requestJson(path, method, body)` | Anonymous requests |
| `t.browser()` | A cookie jar sending `Origin: TEST_APP_URL`, for signed-in flows. `.request()` also accepts absolute links from emails |
| `signInAsNewUser(t, { email })` | A verified, signed-in user (`apps/api/src/testing/test-users.ts`) |
| `t.db` | Drizzle on this test's database, for arranging data |
| `t.emails` | Emails sent through the capturing mailer, so verification and reset links can be followed |
| `t.logs`, `t.reportedErrors` | Parsed log lines and errors sent to the error reporter |
| `useTestApp({ deps: (defaults) => ({ ... }) })` | Override a dependency for one file |

Assert error bodies with `errorResponseSchema.parse(await response.json())` from `@boilerplate/shared/errors`. Database package tests use `useTestDatabase()` from `@boilerplate/db/testing` instead.

<!-- example:start -->
The notes tests (`apps/api/src/modules/notes/notes.integration.test.ts`) are the prior art: CRUD, pagination, per-user isolation, validation errors and anonymous rejection.
<!-- example:end -->
<!-- no-example: The auth tests (`apps/api/src/middleware/require-auth.integration.test.ts`) are the prior art for protected routes. The notes example was removed from this project; it is still in the template ({{templateUrl}}) as the pattern to copy. -->

### 2. Browser (end to end)

<!-- example:start -->
A small set of Playwright tests runs the whole example against the Compose stack, the way a user would: sign up, open the verification email in Mailpit, log in, manage notes, upload and download an attachment, log out.
<!-- example:end -->
<!-- no-example: A small set of Playwright tests runs the app against the Compose stack, the way a user would: sign up, open the verification email in Mailpit, log in, log out. -->
They live in the `e2e/` workspace (`@boilerplate/e2e`, journey in `e2e/tests/user-journey.spec.ts`), find elements by accessible role, label and text (`getByRole`, `getByLabel`, `getByText`), and check what the user sees. Retries are off: a flaky test is a bug. CI runs them on PRs that touch the apps (`.github/workflows/e2e.yml`, see [docs/ci.md](../ci.md)).

```sh
docker compose up -d                                             # the stack under test
pnpm --filter @boilerplate/e2e exec playwright install chromium  # once
pnpm test:e2e
```

The tests find the stack through `WEB_PORT` and `MAILPIT_UI_PORT` (environment, else the root `.env`) and wait for it to answer before starting. All browser traffic reaches the API from one address, so Better Auth's limit of 3 sign-ups or sign-ins per 10 seconds applies to the whole suite: sign up once per test file at most. Failed runs keep a trace, screenshot and video in `e2e/test-results/`; open the report with `pnpm --filter @boilerplate/e2e exec playwright show-report`.

There are no component tests in the base template. Add them only for components with real logic of their own.

<!-- template:start -->
### 3. The template

The template itself is tested by running its init command on a fresh copy, with and without the example feature, then installing, linting, typechecking, testing and building the result and its Docker images in CI (`.github/workflows/template.yml`). `scripts/init/init.test.ts` runs the init command on a copy and checks the files it leaves; run it with `pnpm test`. Code that belongs to the example feature is fenced with `example:start` / `example:end` comments (see `scripts/init/project.ts`), so `--no-example` can cut it out: fence any new example wiring the same way.

<!-- template:end -->

### Infrastructure

`infra/cdk` has assertion tests and a snapshot of every stack. They guard against broken definitions; they don't test behavior. After an intended change, review the diff and accept it with `pnpm --filter @boilerplate/infra test -u`. The deploy scripts (`infra/deploy/*.test.ts`) run the real shell scripts against fake `docker`, `aws` and `curl` binaries.

### Unit tests

Plain `*.test.ts` files are for pure logic with a real input and output of its own: env schemas, the commitlint rules, the doctor checks, pagination. They need no database.

## Commands

| Command | Runs | Needs |
| ------- | ---- | ----- |
| `pnpm test` | Unit tests in every workspace, plus the root tests (`scripts/`, `infra/deploy/`) | Nothing |
| `pnpm test:integration` | Integration tests in `apps/api` and `packages/db` | Postgres at `DATABASE_URL` (the role needs `CREATEDB`); the notes and attachments tests also need MinIO (`docker compose up -d postgres minio`) |
| `pnpm --filter @boilerplate/api test:integration notes` | Files whose path matches `notes` | Same |
| `pnpm test:e2e` | Playwright tests in `e2e/` | The Compose stack running (`docker compose up -d`) and Chromium installed once |

Vitest runs unit and integration tests everywhere. Playwright runs the browser tests.

## Adding integration tests to a new workspace

In its `vitest.config.ts`, add a project `{ extends: true, test: { name: "integration", ...integrationTestConfig } }` (from `@boilerplate/db/testing/vitest`) and a `test:integration` script, as `apps/api` does. If it needs new env vars, add them to the `test:integration` task's `passThroughEnv` in `turbo.json`.

Leftover `test_*` databases appear only when a run is killed. Drop them by hand.
