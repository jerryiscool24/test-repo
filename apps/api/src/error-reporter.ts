/** Where the request was when an error was reported. */
export type ErrorContext = { requestId: string; method: string; path: string };

/**
 * Sends server-side errors (5xx) to an error tracker. Production uses Sentry
 * (`src/sentry.ts`); without a DSN, and in tests, errors stay in the logs only.
 */
export type ErrorReporter = {
  captureException: (error: unknown, context: ErrorContext) => void;
};

export const noopErrorReporter: ErrorReporter = { captureException: () => {} };
