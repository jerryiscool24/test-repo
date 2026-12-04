import { defineConfig } from "drizzle-kit";

// Only `drizzle-kit generate` is used: it diffs src/schema against the last snapshot
// and writes a SQL migration to review and commit. Never `drizzle-kit push` against a
// shared database; apply migrations with `pnpm db:migrate`.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema",
  out: "./migrations",
  casing: "snake_case",
});
