/**
 * The Better Auth options that decide which tables and columns exist. The API spreads
 * them into its `betterAuth()` call and auth.config.ts (schema generation) does too, so
 * the generated schema in src/schema/auth.ts always matches what the API writes.
 */
export const authDatabaseOptions = {
  advanced: {
    // Postgres generates the ids (uuid columns with gen_random_uuid()). Not UUIDv7 like
    // our tables: see "Auth tables" in docs/standards/database.md for why.
    database: { generateId: "uuid" },
  },
  rateLimit: {
    // Counters live in Postgres so limits survive restarts and hold across containers.
    storage: "database",
  },
} as const;
