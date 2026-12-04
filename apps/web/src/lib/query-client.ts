import { QueryClient } from "@tanstack/react-query";
import { DetailedError } from "hono/client";

const MAX_RETRIES = 2;

// Client errors (4xx) won't succeed on retry; network and server errors might.
const shouldRetry = (failureCount: number, error: unknown) => {
  // parseResponse (lib/api-client) throws DetailedError with the HTTP status.
  const status: unknown = error instanceof DetailedError ? error.statusCode : undefined;
  if (typeof status === "number" && status >= 400 && status < 500) return false;
  return failureCount < MAX_RETRIES;
};

// One query client per app. Feature code gets it through hooks (useQueryClient) or the
// router context, never by importing this module.
export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        // Treat data as fresh for 30s so navigating back and forth doesn't refetch.
        staleTime: 30_000,
        retry: shouldRetry,
      },
      mutations: {
        retry: false,
      },
    },
  });
