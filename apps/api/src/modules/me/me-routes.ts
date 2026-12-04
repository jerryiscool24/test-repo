import { Hono } from "hono";
import type { Auth } from "@/auth/auth";
import { type AuthedEnv, requireAuth } from "@/middleware/require-auth";

/** The signed-in user. An example of a protected route: copy the `requireAuth` line. */
export const meRoutes = ({ auth }: { auth: Auth }) =>
  new Hono<AuthedEnv>().use(requireAuth(auth)).get("/", (c) => {
    const { id, name, email, emailVerified, image } = c.var.user;
    return c.json({ user: { id, name, email, emailVerified, image: image ?? null } });
  });
