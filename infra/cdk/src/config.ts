import type { Node } from "constructs";
import { z } from "zod";

export const environmentNames = ["staging", "production"] as const;
export type EnvironmentName = (typeof environmentNames)[number];

const environmentContextSchema = z.object({
  // Public host name the environment is served on (Nginx + Certbot, S3 CORS origin).
  domain: z.string().min(1),
});

const infraConfigSchema = z.object({
  // The single place the AWS region is set.
  region: z.string().min(1),
  // Prefix for stack and resource names; the init command renames it.
  stackPrefix: z.string().regex(/^[a-z][a-z0-9-]*$/, "use lowercase letters, digits and dashes"),
  // owner/name of the GitHub repository allowed to assume the deploy role.
  githubRepo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "use owner/name"),
  // Address subscribed to the alarm topic. Empty means no subscription.
  alarmEmail: z.union([z.literal(""), z.email()]).default(""),
  // Domain verified in SES for sending email.
  sesDomain: z.string().min(1),
  environments: z.object({
    staging: environmentContextSchema,
    production: environmentContextSchema,
  }),
});

export type InfraConfig = z.infer<typeof infraConfigSchema>;

const contextKeys = Object.keys(infraConfigSchema.shape) as (keyof InfraConfig)[];

/** Reads and validates the infra settings from CDK context (cdk.json or `-c key=value`). */
export function readInfraConfig(node: Node): InfraConfig {
  const raw = Object.fromEntries(contextKeys.map((key) => [key, node.tryGetContext(key)]));
  const result = infraConfigSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid CDK context (see infra/cdk/cdk.json):\n${issues}`);
  }
  return result.data;
}
