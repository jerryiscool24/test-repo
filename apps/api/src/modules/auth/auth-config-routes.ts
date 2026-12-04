import type { AuthConfigResponse } from "@boilerplate/shared/auth";
import { Hono } from "hono";
import type { AuthConfig } from "@/auth/auth";
import type { AppEnv } from "@/middleware/types";

/** Public auth settings the web app needs, e.g. whether to show "Continue with Google". */
export const authConfigRoutes = (config: AuthConfig) =>
  new Hono<AppEnv>().get("/", (c) =>
    c.json<AuthConfigResponse>({ providers: { google: config.google !== undefined } }),
  );
