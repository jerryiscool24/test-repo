import type { EnvironmentName, InfraConfig } from "./config.ts";

/**
 * SSM Parameter Store layout. Each environment owns the path `/<stackPrefix>/<environment>/`
 * and the API loads every parameter under it at container start, using the last path
 * segment as the environment variable name.
 */
export function parameterPath(config: InfraConfig, environment: EnvironmentName) {
  return `/${config.stackPrefix}/${environment}`;
}

/**
 * Secrets: names only. CloudFormation cannot create SecureString parameters, so an
 * operator sets each value once per environment:
 *   aws ssm put-parameter --type SecureString --name /<prefix>/<env>/<NAME> --value ...
 */
export const secretParameterNames = ["DATABASE_URL", "BETTER_AUTH_SECRET", "SENTRY_DSN"] as const;

/** Non-secret settings, created by the environment stack from values it knows. */
export const plainParameterNames = [
  "APP_URL",
  "S3_BUCKET",
  "S3_REGION",
  "MAIL_FROM",
  "SES_CONFIGURATION_SET",
  "SES_REGION",
  "MAIL_TRANSPORT",
] as const;

export type PlainParameterName = (typeof plainParameterNames)[number];
