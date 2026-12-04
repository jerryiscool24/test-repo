import type { AppType } from "@boilerplate/api/app";
import { hc } from "hono/client";
import { env } from "@/env";

// The one typed client for the API, inferred from the API's own route definitions.
// Call it from query hooks in features/*, never from components directly. Wrap calls
// in parseResponse (from hono/client): it returns the typed JSON body and throws a
// DetailedError (with statusCode) for non-2xx responses, so TanStack Query sees a failure.
export const apiClient = hc<AppType>(new URL(env.VITE_API_URL, window.location.origin).href);
