import { useTestDatabase } from "@boilerplate/db/testing";
import { beforeEach } from "vitest";
import { type AppDeps, createApp } from "@/app";
import type { AuthConfig } from "@/auth/auth";
import type { ErrorContext } from "@/error-reporter";
import { createLogger } from "@/logger";
import type { EmailMessage } from "@/mailer/mailer";
import { createCapturingMailer } from "@/testing/capturing-mailer";
import { createTestStorage } from "@/testing/test-storage";

export type LogLine = Record<string, unknown> & { msg?: string; level?: string };

export type TestAppOptions = {
  /** Replace or add dependencies (e.g. a fake mailer) built from the defaults. */
  deps?: (defaults: AppDeps) => Partial<AppDeps>;
};

export type ReportedError = { error: unknown; context: ErrorContext };

/** APP_URL the test app runs under: the origin of links in emails and of `t.browser()`. */
export const TEST_APP_URL = "http://app.test";

export const testAuthConfig: AuthConfig = {
  secret: "test-secret-that-is-at-least-32-characters-long",
  appUrl: TEST_APP_URL,
  trustedOrigins: [],
};

type TestAppState = {
  app: ReturnType<typeof createApp>;
  deps: AppDeps;
  logs: LogLine[];
  emails: EmailMessage[];
  reportedErrors: ReportedError[];
};

const withJsonBody = (method: string, body: unknown, init: RequestInit = {}): RequestInit => ({
  ...init,
  method,
  body: JSON.stringify(body),
  headers: { "content-type": "application/json", ...init.headers },
});

/**
 * Integration test harness: the real app, called through `app.request` (no network
 * listener), against a real Postgres database of its own for every test.
 *
 *   const t = useTestApp();
 *   it("...", async () => {
 *     const response = await t.request("/api/health");
 *   });
 *
 * Arrange data with `t.db` (Drizzle), assert on HTTP responses, read `t.logs` (parsed
 * pino JSON lines) when a test is about logging and `t.emails` for sent mail. Use
 * `t.browser()` for anything that needs a session cookie.
 */
export const useTestApp = (options: TestAppOptions = {}) => {
  const database = useTestDatabase();
  let state: TestAppState | undefined;

  beforeEach(() => {
    const logs: LogLine[] = [];
    const logger = createLogger({
      level: "debug",
      destination: { write: (line: string) => logs.push(JSON.parse(line) as LogLine) },
    });
    const mailer = createCapturingMailer();
    const reportedErrors: ReportedError[] = [];
    const errorReporter = {
      captureException: (error: unknown, context: ErrorContext) => {
        reportedErrors.push({ error, context });
      },
    };
    const defaults: AppDeps = {
      db: database.db,
      logger,
      errorReporter,
      mailer,
      authConfig: testAuthConfig,
      storage: createTestStorage(),
    };
    const deps: AppDeps = { ...defaults, ...options.deps?.(defaults) };
    state = { app: createApp(deps), deps, logs, emails: mailer.sent, reportedErrors };
  });

  const current = () => {
    if (!state) throw new Error("useTestApp: only available inside a running test");
    return state;
  };

  const request = (path: string, init?: RequestInit) => current().app.request(path, init);

  return {
    /** Sends a request to the app, e.g. `t.request("/api/auth/sign-out", { method: "POST", ... })`. */
    request,
    /** Sends a JSON body with the matching content type. */
    requestJson: (path: string, method: string, body: unknown, init: RequestInit = {}) =>
      request(path, withJsonBody(method, body, init)),
    /**
     * A browser on the app's origin: keeps cookies between requests (a cookie jar) and
     * sends `Origin: TEST_APP_URL` like a same-origin fetch would. Redirects are not
     * followed, so tests can assert on them.
     */
    browser: () => createTestBrowser(request),
    /** The app under test. Tests may mount extra routes on it. */
    get app() {
      return current().app;
    },
    /** The dependencies the app was built with. */
    get deps() {
      return current().deps;
    },
    /** Drizzle client for this test's database, for arranging data. Assert through HTTP. */
    get db() {
      return database.db;
    },
    /** Errors the app sent to its error reporter (Sentry in production) during this test. */
    get reportedErrors() {
      return current().reportedErrors;
    },
    /** Every log line the app wrote during this test, parsed. */
    get logs() {
      return current().logs;
    },
    /** Every email sent through the default (capturing) mailer during this test. */
    get emails() {
      return current().emails;
    },
  };
};

export type TestApp = ReturnType<typeof useTestApp>;

export type TestBrowser = ReturnType<typeof createTestBrowser>;

const createTestBrowser = (
  send: (path: string, init?: RequestInit) => Response | Promise<Response>,
) => {
  const cookies = new Map<string, string>();

  const cookieHeader = () => [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");

  const request = async (pathOrUrl: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (!headers.has("origin")) headers.set("origin", TEST_APP_URL);
    if (cookies.size > 0) headers.set("cookie", cookieHeader());
    // Links from emails are absolute; the app is called by path.
    const path = pathOrUrl.startsWith(TEST_APP_URL)
      ? pathOrUrl.slice(TEST_APP_URL.length)
      : pathOrUrl;
    const response = await send(path, { ...init, headers });
    for (const setCookie of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = setCookie.split(";");
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      const expired = attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute));
      if (expired || value === "") cookies.delete(name);
      else cookies.set(name, value);
    }
    return response;
  };

  return {
    request,
    requestJson: (path: string, method: string, body: unknown, init: RequestInit = {}) =>
      request(path, withJsonBody(method, body, init)),
    /** Cookie names currently held, e.g. to check the session cookie is gone. */
    cookieNames: () => [...cookies.keys()],
    /** The Cookie header this browser currently sends, e.g. to replay an old session. */
    cookieHeader,
  };
};
