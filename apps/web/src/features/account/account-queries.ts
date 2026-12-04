import { queryOptions, useQuery } from "@tanstack/react-query";
import { parseResponse } from "hono/client";
import { apiClient } from "@/lib/api-client";

/** GET /api/me: a protected API route (401 without a session). */
export const meQueryOptions = queryOptions({
  queryKey: ["me"],
  queryFn: ({ signal }) => parseResponse(apiClient.api.me.$get(undefined, { init: { signal } })),
});

export const useMe = () => useQuery(meQueryOptions);
