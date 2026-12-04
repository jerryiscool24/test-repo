import { closeDb, createDb } from "@boilerplate/db/client";
import { serve } from "@hono/node-server";
import { createApp } from "@/app";
import { loadEnvOrExit } from "@/config/load-env-or-exit";
import { loadApiEnv } from "@/env";
import { createLogger } from "@/logger";
import { createMailer } from "@/mailer/create-mailer";
import { flushSentry, initSentry } from "@/sentry";
import { createS3Storage } from "@/storage/s3-storage";

const env = await loadEnvOrExit(loadApiEnv);
const logger = createLogger({ level: env.LOG_LEVEL });
const errorReporter = initSentry({
  dsn: env.SENTRY_DSN,
  environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
  release: env.SENTRY_RELEASE,
});
const db = createDb({
  url: env.DATABASE_URL,
  onPoolError: (error) => logger.error({ err: error }, "postgres pool error"),
});

const app = createApp({
  db,
  logger,
  errorReporter,
  mailer: createMailer(env.mail),
  authConfig: {
    secret: env.BETTER_AUTH_SECRET,
    appUrl: env.APP_URL,
    trustedOrigins: env.TRUSTED_ORIGINS,
    google: env.google,
  },
  storage: createS3Storage(env.storage),
});

const server = serve({ fetch: app.fetch, port: env.API_PORT }, (info) => {
  logger.info({ port: info.port, mail: env.mail.transport, google: !!env.google }, "api listening");
});

const shutdown = (signal: string) => {
  logger.info({ signal }, "shutting down");
  server.close(() => {
    Promise.allSettled([closeDb(db), flushSentry()]).finally(() => process.exit(0));
  });
};
process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));
