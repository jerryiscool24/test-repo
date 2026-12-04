import type { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "@/route-tree.gen";

// Available to every route's loader and beforeLoad as `context`.
export type RouterContext = {
  queryClient: QueryClient;
};

export const createAppRouter = (queryClient: QueryClient) =>
  createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    // TanStack Query owns caching; let it decide freshness for preloaded data.
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
  });

// Registers the route tree so <Link to>, navigate() and route params are type-checked.
declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
