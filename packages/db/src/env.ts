import { parseEnv } from "@boilerplate/shared/env";
import { z } from "zod";

export const databaseUrlSchema = z.url({
  protocol: /^postgres(ql)?$/,
  error: "must be a postgres:// connection string",
});

const dbEnvSchema = z.object({
  DATABASE_URL: databaseUrlSchema,
});

export type DbEnv = z.output<typeof dbEnvSchema>;

/** Env for the db package's own commands (migrate, seed, setup). */
export const loadDbEnv = (source: NodeJS.ProcessEnv = process.env): DbEnv =>
  parseEnv(dbEnvSchema, source);
