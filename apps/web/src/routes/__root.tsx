import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { AppLayout } from "@/components/app-layout";
import { NotFound } from "@/components/not-found";
import type { RouterContext } from "@/lib/router";

export const Route = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <AppLayout>
      <Outlet />
    </AppLayout>
  ),
  notFoundComponent: NotFound,
});
