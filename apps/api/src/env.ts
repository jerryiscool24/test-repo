import { databaseUrlSchema } from "@boilerplate/db/env";
import { parseEnv } from "@boilerplate/shared/env";
import { z } from "zod";

/** Optional variable: unset and empty (`GOOGLE_CLIENT_ID=` in .env) both mean "not set". */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const originListSchema = z
  .string()
  .default("")
  .transform((value) =>
    value
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.url()));

const apiEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    API_PORT: z.coerce.number().int().min(1).max(65_535),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    DATABASE_URL: databaseUrlSchema,

    APP_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
    TRUSTED_ORIGINS: originListSchema,
    GOOGLE_CLIENT_ID: optional(z.string()),
    GOOGLE_CLIENT_SECRET: optional(z.string()),

    MAIL_FROM: z.string().min(1),
    MAIL_TRANSPORT: z.enum(["smtp", "ses"]).default("smtp"),
    SMTP_HOST: z.string().min(1).default("localhost"),
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(1025),
    SMTP_SECURE: z.stringbool().default(false),
    SMTP_USER: optional(z.string()),
    SMTP_PASSWORD: optional(z.string()),
    SES_REGION: optional(z.string()),
    SES_CONFIGURATION_SET: optional(z.string()),

    // Error tracking: off unless SENTRY_DSN is set (an empty value also means off).
    SENTRY_DSN: optional(z.url({ protocol: /^https?$/ })),
    // Defaults to NODE_ENV. Deployed containers set staging / production.
    SENTRY_ENVIRONMENT: optional(z.string()),
    // The image tag (git SHA), so events line up with the uploaded source maps.
    SENTRY_RELEASE: optional(z.string()),

    // Object storage (S3 API): AWS S3 in deployed environments, MinIO locally.
    S3_BUCKET: z.string().min(1),
    S3_REGION: z.string().min(1).default("us-east-1"),
    S3_ENDPOINT: optional(z.url()),
    S3_PUBLIC_ENDPOINT: optional(z.url()),
    S3_FORCE_PATH_STYLE: z.stringbool().default(false),
    S3_ACCESS_KEY_ID: optional(z.string()),
    S3_SECRET_ACCESS_KEY: optional(z.string()),
  })
  .superRefine((env, ctx) => {
    if ((env.GOOGLE_CLIENT_ID === undefined) !== (env.GOOGLE_CLIENT_SECRET === undefined)) {
      const missing =
        env.GOOGLE_CLIENT_ID === undefined ? "GOOGLE_CLIENT_ID" : "GOOGLE_CLIENT_SECRET";
      ctx.addIssue({
        code: "custom",
        path: [missing],
        message: "set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither",
      });
    }
    if ((env.S3_ACCESS_KEY_ID === undefined) !== (env.S3_SECRET_ACCESS_KEY === undefined)) {
      const missing =
        env.S3_ACCESS_KEY_ID === undefined ? "S3_ACCESS_KEY_ID" : "S3_SECRET_ACCESS_KEY";
      ctx.addIssue({
        code: "custom",
        path: [missing],
        message: "set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither",
      });
    }
  })
  .transform((env) => ({
    ...env,
    /** Google sign-in credentials; undefined keeps Google sign-in off. */
    google:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
        : undefined,
    /** Mailer settings for create-mailer.ts. */
    mail:
      env.MAIL_TRANSPORT === "ses"
        ? {
            transport: "ses" as const,
            from: env.MAIL_FROM,
            region: env.SES_REGION,
            configurationSet: env.SES_CONFIGURATION_SET,
          }
        : {
            transport: "smtp" as const,
            from: env.MAIL_FROM,
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            secure: env.SMTP_SECURE,
            ...(env.SMTP_USER ? { user: env.SMTP_USER, password: env.SMTP_PASSWORD ?? "" } : {}),
          },
    /**
     * Storage settings for create-s3-storage.ts. Without static credentials the AWS SDK's
     * default chain applies (the instance role in AWS).
     */
    storage: {
      bucket: env.S3_BUCKET,
      region: env.S3_REGION,
      ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
      ...(env.S3_PUBLIC_ENDPOINT ? { publicEndpoint: env.S3_PUBLIC_ENDPOINT } : {}),
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      ...(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
        ? {
            credentials: {
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            },
          }
        : {}),
    },
  }));

export type ApiEnv = z.output<typeof apiEnvSchema>;

export const loadApiEnv = (source: NodeJS.ProcessEnv = process.env): ApiEnv =>
  parseEnv(apiEnvSchema, source);
