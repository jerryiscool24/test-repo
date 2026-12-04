export type SentryOptions = {
  /** VITE_SENTRY_DSN. Sentry stays off (and is never downloaded) without it. */
  dsn: string | undefined;
  /**
   * The same static build is promoted from staging to production, so the environment
   * is decided at runtime (main.tsx passes the hostname), not baked in.
   */
  environment: string;
};

type ReactErrorInfo = { componentStack?: string | undefined };

let reportToSentry: ((error: unknown, info: ReactErrorInfo) => void) | undefined;

/**
 * Starts browser error tracking when a DSN is configured. The SDK is loaded as a
 * separate chunk, so builds without a DSN don't pay for it. The release is injected at
 * build time by the Sentry Vite plugin (when source map upload is configured), so
 * events line up with the uploaded source maps.
 */
export const initSentry = async ({ dsn, environment }: SentryOptions) => {
  if (!dsn) return;
  const Sentry = await import("@sentry/react");
  Sentry.init({ dsn, environment });
  const handler = Sentry.reactErrorHandler();
  reportToSentry = (error, info) => handler(error, { componentStack: info.componentStack ?? "" });
};

/** For React's root error hooks (onUncaughtError etc.). A no-op while Sentry is off. */
export const reportReactError = (error: unknown, info: ReactErrorInfo) => {
  reportToSentry?.(error, info);
};
