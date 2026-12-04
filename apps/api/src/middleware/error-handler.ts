import type { ErrorCode, ErrorResponse } from "@boilerplate/shared/errors";
import type { Context, ErrorHandler, NotFoundHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ErrorReporter } from "@/error-reporter";
import { AppError } from "@/errors";
import type { AppEnv } from "@/middleware/types";

const codeForStatus = (status: number): ErrorCode => {
  switch (status) {
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 409:
      return "CONFLICT";
    case 429:
      return "TOO_MANY_REQUESTS";
    case 503:
      return "SERVICE_UNAVAILABLE";
    default:
      return status >= 500 ? "INTERNAL_ERROR" : "BAD_REQUEST";
  }
};

const errorJson = (
  c: Context<AppEnv>,
  status: ContentfulStatusCode,
  error: ErrorResponse["error"],
) => c.json<ErrorResponse>({ error }, status);

/**
 * The one place errors become HTTP responses. AppErrors carry their own status and
 * code; Hono's HTTPExceptions (e.g. malformed JSON) are mapped by status; anything
 * else is a bug: logged with its stack and hidden behind a generic 500. Every 5xx is
 * also sent to the error reporter (Sentry when configured).
 */
export const createErrorHandler =
  (reporter: ErrorReporter): ErrorHandler<AppEnv> =>
  (error, c) => {
    const serverError = (message: string) => {
      c.var.logger.error({ err: error }, message);
      reporter.captureException(error, {
        requestId: c.var.requestId,
        method: c.req.method,
        path: c.req.path,
      });
    };
    return toResponse(error, c, serverError);
  };

const toResponse = (
  error: Error,
  c: Context<AppEnv>,
  serverError: (message: string) => void,
): Response => {
  if (error instanceof AppError) {
    if (error.status >= 500) serverError(error.message);
    return errorJson(c, error.status, {
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
    });
  }

  if (error instanceof HTTPException) {
    const status = error.status as ContentfulStatusCode;
    if (status >= 500) serverError(error.message);
    return errorJson(c, status, {
      code: codeForStatus(status),
      message: error.message || "Request failed",
    });
  }

  serverError("unhandled error");
  return errorJson(c, 500, { code: "INTERNAL_ERROR", message: "Internal server error" });
};

export const handleNotFound: NotFoundHandler<AppEnv> = (c) =>
  errorJson(c, 404, { code: "NOT_FOUND", message: `No route for ${c.req.method} ${c.req.path}` });
