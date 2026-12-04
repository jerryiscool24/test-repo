import { parseEnv } from "@boilerplate/shared/env";
import { z } from "zod";

// Everything declared here is bundled into client code. Only add public values, and
// always with the VITE_ prefix.
const webEnvSchema = z.object({
  VITE_API_URL: z.union([z.url({ protocol: /^https?$/ }), z.string().startsWith("/")], {
    error: "must be an absolute URL or a path starting with /",
  }),
  // Sentry error tracking: off unless set. A DSN is public (it only allows sending
  // events), so it is fine to bake into the static build.
  VITE_SENTRY_DSN: z
    .union([z.url({ protocol: /^https?$/ }), z.literal("")])
    .optional()
    .transform((value) => value || undefined),
});

export type WebEnv = z.output<typeof webEnvSchema>;

export const parseWebEnv = (source: Record<string, string | boolean | undefined>): WebEnv =>
  parseEnv(webEnvSchema, source);
