import * as Sentry from "@sentry/node";
import { type ErrorReporter, noopErrorReporter } from "@/error-reporter";

export type SentryOptions = {
  /** Off unless set (SENTRY_DSN, from SSM in deployed environments). */
  dsn?: string | undefined;
  environment: string;
  /** The image tag (git SHA) so events match the uploaded source maps. */
  release?: string | undefined;
};

/**
 * Starts Sentry when a DSN is configured and returns the app's error reporter.
 * Without a DSN nothing is initialized and errors are only logged.
 */
export const initSentry = ({ dsn, environment, release }: SentryOptions): ErrorReporter => {
  if (!dsn) return noopErrorReporter;

  Sentry.init({
    dsn,
    environment,
    ...(release ? { release } : {}),
    // Errors only; enable tracing deliberately (tracesSampleRate) if you need it.
    // Collect no user data, cookies, headers, bodies or query strings by default.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
  });

  return {
    captureException: (error, context) => {
      Sentry.captureException(error, {
        tags: { requestId: context.requestId },
        contexts: { request: context },
      });
    },
  };
};

/** Sends queued events before the process exits. */
export const flushSentry = (timeoutMs = 2000) => Sentry.close(timeoutMs);
