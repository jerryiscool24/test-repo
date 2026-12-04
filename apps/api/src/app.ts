import type { Database } from "@boilerplate/db/client";
import { Hono } from "hono";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { type AuthConfig, createAuth } from "@/auth/auth";
import type { ErrorReporter } from "@/error-reporter";
import type { Logger } from "@/logger";
import type { Mailer } from "@/mailer/mailer";
import { createErrorHandler, handleNotFound } from "@/middleware/error-handler";
import { originCheck } from "@/middleware/origin-check";
import { requestLogger } from "@/middleware/request-logger";
import type { AppEnv } from "@/middleware/types";
// example:start
import { attachmentsRoutes } from "@/modules/attachments/attachments-routes";
// example:end
import { authConfigRoutes } from "@/modules/auth/auth-config-routes";
import { healthRoutes } from "@/modules/health/health-routes";
import { meRoutes } from "@/modules/me/me-routes";
// example:start
import { notesRoutes } from "@/modules/notes/notes-routes";
// example:end
import type { Storage } from "@/storage/storage";

/** Everything the app needs from the outside world. Tests build it with real Postgres. */
export type AppDeps = {
  db: Database;
  logger: Logger;
  /** Receives every 5xx error (Sentry in production, a no-op without a DSN). */
  errorReporter: ErrorReporter;
  mailer: Mailer;
  authConfig: AuthConfig;
  storage: Storage;
};

/**
 * Builds the app (middleware, routes, error handling) without starting a server, so
 * tests can call it through `app.request`. src/server.ts serves it.
 */
export const createApp = (deps: AppDeps) => {
  const auth = createAuth({ ...deps, config: deps.authConfig });

  return (
    new Hono<AppEnv>()
      .basePath("/api")
      .use(requestId())
      .use(requestLogger(deps.logger))
      .use(secureHeaders())
      .use(originCheck([deps.authConfig.appUrl, ...deps.authConfig.trustedOrigins]))
      .onError(createErrorHandler(deps.errorReporter))
      .notFound(handleNotFound)
      // Better Auth: sign-up, sign-in, sessions, verification, password reset, OAuth.
      .on(["GET", "POST"], "/auth/*", (c) => auth.handler(c.req.raw))
      .route("/auth-config", authConfigRoutes(deps.authConfig))
      .route("/health", healthRoutes(deps))
      .route("/me", meRoutes({ auth }))
      // example:start
      .route("/notes", notesRoutes({ auth, db: deps.db, storage: deps.storage }))
      .route(
        "/notes/:noteId/attachments",
        attachmentsRoutes({ auth, db: deps.db, storage: deps.storage }),
      )
    // example:end
  );
};

export type AppType = ReturnType<typeof createApp>;
