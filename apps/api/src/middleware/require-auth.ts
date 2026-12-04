import { createMiddleware } from "hono/factory";
import type { Auth } from "@/auth/auth";
import { UnauthorizedError } from "@/errors";
import type { AppEnv } from "@/middleware/types";

type SessionData = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;

/** Hono environment of routes behind `requireAuth`: the user and session are always set. */
export type AuthedEnv = AppEnv & {
  Variables: {
    user: SessionData["user"];
    session: SessionData["session"];
  };
};

/**
 * Guard for protected routes: loads the session from the request's cookie and puts
 * `c.var.user` / `c.var.session` on the context, or fails with 401 UNAUTHORIZED in the
 * standard error format. Use it on a sub-app: `new Hono<AuthedEnv>().use(requireAuth(auth))`.
 */
export const requireAuth = (auth: Auth) =>
  createMiddleware<AuthedEnv>(async (c, next) => {
    const result = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!result) throw new UnauthorizedError();
    c.set("user", result.user);
    c.set("session", result.session);
    await next();
  });
