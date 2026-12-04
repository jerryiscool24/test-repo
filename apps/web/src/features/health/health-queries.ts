import { queryOptions, useQuery } from "@tanstack/react-query";
import { parseResponse } from "hono/client";
import { apiClient } from "@/lib/api-client";

// Query options are exported so route loaders can prefetch with
// queryClient.ensureQueryData(healthQueryOptions).
export const healthQueryOptions = queryOptions({
  queryKey: ["health"],
  queryFn: ({ signal }) =>
    parseResponse(apiClient.api.health.$get(undefined, { init: { signal } })),
});

export const useHealth = () => useQuery(healthQueryOptions);
