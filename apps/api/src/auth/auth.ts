import { authDatabaseOptions } from "@boilerplate/db/auth-options";
import type { Database } from "@boilerplate/db/client";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { resetPasswordEmail, verificationEmail } from "@/auth/auth-emails";
import type { Logger } from "@/logger";
import type { Mailer } from "@/mailer/mailer";

export type AuthConfig = {
  /** Signs cookies and tokens. BETTER_AUTH_SECRET, at least 32 characters. */
  secret: string;
  /**
   * Public origin of the app (APP_URL), e.g. http://localhost:5173. The web app and
   * the API share it: `/api` is proxied to the API, so cookies are first-party.
   */
  appUrl: string;
  /** Extra origins allowed to make state-changing requests, besides `appUrl`. */
  trustedOrigins: string[];
  /** Google sign-in, only when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set. */
  google?: { clientId: string; clientSecret: string } | undefined;
};

export type CreateAuthOptions = {
  db: Database;
  logger: Logger;
  mailer: Mailer;
  config: AuthConfig;
};

/**
 * Better Auth, mounted at /api/auth/* by app.ts: email + password with required email
 * verification, password reset, database sessions in an httpOnly cookie, rate limiting
 * on every auth route, and Google sign-in when configured.
 */
export const createAuth = ({ db, logger, mailer, config }: CreateAuthOptions) =>
  betterAuth({
    ...authDatabaseOptions,
    secret: config.secret,
    baseURL: config.appUrl,
    basePath: "/api/auth",
    trustedOrigins: [config.appUrl, ...config.trustedOrigins],
    database: drizzleAdapter(db, { provider: "pg" }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await mailer.send(resetPasswordEmail(user, url));
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await mailer.send(verificationEmail(user, url));
      },
    },
    socialProviders: config.google ? { google: config.google } : {},
    rateLimit: {
      ...authDatabaseOptions.rateLimit,
      // Better Auth only limits in production by default; limit everywhere so the
      // behaviour is the same in development and tests.
      enabled: true,
    },
    advanced: {
      ...authDatabaseOptions.advanced,
      ipAddress: {
        // Rate limits key on the client IP in X-Forwarded-For. Nginx replaces the header
        // with the address it saw; the Vite dev proxy appends that address to whatever
        // the client sent. Listing trusted proxies makes Better Auth read the header from
        // the right, so the rightmost entry (added by our proxy) wins and a client-sent
        // value can neither pick its own bucket nor push everyone into one shared bucket.
        // Our proxies never appear in the header themselves, so loopback (local
        // tooling) is the only entry; the list just has to be non-empty.
        ipAddressHeaders: ["x-forwarded-for"],
        trustedProxies: ["127.0.0.1", "::1"],
      },
    },
    telemetry: { enabled: false },
    logger: {
      log: (level, message, ...args) => logger[level]({ args }, `better-auth: ${message}`),
    },
  });

export type Auth = ReturnType<typeof createAuth>;
