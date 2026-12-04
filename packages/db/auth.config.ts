import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { authDatabaseOptions } from "./src/auth-options.ts";

/**
 * Input for `pnpm --filter @boilerplate/db generate:auth`, which writes the Better Auth
 * tables to src/schema/auth.ts. Only options that change tables matter here, and they
 * come from src/auth-options.ts, which the API's auth instance spreads too. Adding a
 * Better Auth plugin with its own tables: add it there, regenerate, then `pnpm db:generate`.
 */
export const auth = betterAuth({
  ...authDatabaseOptions,
  database: drizzleAdapter({}, { provider: "pg" }),
  emailAndPassword: { enabled: true },
});
