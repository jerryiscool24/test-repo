import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { env } from "@/env";
import { createQueryClient } from "@/lib/query-client";
import { createAppRouter } from "@/lib/router";
import { initSentry, reportReactError } from "@/lib/sentry";
import "@/styles.css";

void initSentry({ dsn: env.VITE_SENTRY_DSN, environment: window.location.hostname });

const queryClient = createQueryClient();
const router = createAppRouter(queryClient);

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element in index.html");
}

// React 19 error hooks: errors React catches or can't recover from go to Sentry
// (a no-op when Sentry is off).
createRoot(root, {
  onUncaughtError: reportReactError,
  onCaughtError: reportReactError,
  onRecoverableError: reportReactError,
}).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
