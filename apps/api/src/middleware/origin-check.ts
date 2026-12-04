import { createMiddleware } from "hono/factory";
import { ForbiddenError } from "@/errors";
import type { AppEnv } from "@/middleware/types";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence for every state-changing request (POST, PUT, PATCH, DELETE), auth
 * routes included: a browser request must come from a trusted origin (APP_URL plus
 * TRUSTED_ORIGINS). Browsers always send `Origin` on these requests; when it's missing,
 * `Sec-Fetch-Site: cross-site` still gives a cross-site request away. Requests with
 * neither header come from non-browser clients (curl, server-to-server), which can't
 * carry a victim's cookies, so they pass.
 */
export const originCheck = (trustedOrigins: string[]) => {
  const trusted = new Set(trustedOrigins.map((origin) => new URL(origin).origin));

  return createMiddleware<AppEnv>(async (c, next) => {
    if (!SAFE_METHODS.has(c.req.method)) {
      const origin = c.req.header("origin");
      const crossSite = origin
        ? !trusted.has(origin)
        : c.req.header("sec-fetch-site") === "cross-site";
      if (crossSite) throw new ForbiddenError("Origin not allowed");
    }
    await next();
  });
};
