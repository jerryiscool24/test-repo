import type { ErrorCode, ValidationIssue } from "@boilerplate/shared/errors";
import type { ContentfulStatusCode } from "hono/utils/http-status";

type AppErrorOptions = { details?: unknown; cause?: unknown };

/**
 * Base class of the typed errors services throw. Services stay free of HTTP: the one
 * error handler (middleware/error-handler.ts) turns these into status codes and the
 * `{ error: { code, message, details? } }` body.
 */
export class AppError extends Error {
  override name = "AppError";
  readonly code: ErrorCode;
  readonly status: ContentfulStatusCode;
  readonly details: unknown;

  constructor(
    code: ErrorCode,
    status: ContentfulStatusCode,
    message: string,
    options: AppErrorOptions = {},
  ) {
    super(message, { cause: options.cause });
    this.code = code;
    this.status = status;
    this.details = options.details;
  }
}

export class ValidationError extends AppError {
  override name = "ValidationError";
  constructor(
    message = "Invalid request",
    issues: ValidationIssue[] = [],
    options?: AppErrorOptions,
  ) {
    super("VALIDATION_ERROR", 400, message, { ...options, details: { issues } });
  }
}

export class UnauthorizedError extends AppError {
  override name = "UnauthorizedError";
  constructor(message = "Authentication required", options?: AppErrorOptions) {
    super("UNAUTHORIZED", 401, message, options);
  }
}

export class ForbiddenError extends AppError {
  override name = "ForbiddenError";
  constructor(message = "Not allowed", options?: AppErrorOptions) {
    super("FORBIDDEN", 403, message, options);
  }
}

export class NotFoundError extends AppError {
  override name = "NotFoundError";
  constructor(message = "Not found", options?: AppErrorOptions) {
    super("NOT_FOUND", 404, message, options);
  }
}

export class ConflictError extends AppError {
  override name = "ConflictError";
  constructor(message = "Conflict", options?: AppErrorOptions) {
    super("CONFLICT", 409, message, options);
  }
}

export class ServiceUnavailableError extends AppError {
  override name = "ServiceUnavailableError";
  constructor(message = "Service unavailable", options?: AppErrorOptions) {
    super("SERVICE_UNAVAILABLE", 503, message, options);
  }
}
