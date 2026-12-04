import { errorResponseSchema } from "@boilerplate/shared/errors";
import { DetailedError } from "hono/client";

// Reading failures of `parseResponse(apiClient...)` calls: it throws a DetailedError
// with the HTTP status and the parsed body, which is the API's standard error format.

/** The API's error message (e.g. "Note not found"), or the error's own message. */
export const apiErrorMessage = (error: Error): string => {
  if (error instanceof DetailedError) {
    const body = errorResponseSchema.safeParse(error.detail?.data);
    if (body.success) return body.data.error.message;
  }
  return error.message;
};

/** Whether the API answered 404, e.g. to show a "not found" page. */
export const isNotFoundError = (error: unknown): boolean =>
  error instanceof DetailedError && error.statusCode === 404;
