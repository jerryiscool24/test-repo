import type { z } from "zod";

export class EnvValidationError extends Error {
  override name = "EnvValidationError";
}

type EnvSource = Record<string, string | boolean | undefined>;

/**
 * Validates environment values against a zod schema. Unknown keys are dropped, so only
 * the variables the schema declares make it into the result.
 */
export const parseEnv = <TSchema extends z.ZodType>(
  schema: TSchema,
  source: EnvSource,
): z.output<TSchema> => {
  const result = schema.safeParse(source);
  if (result.success) {
    return result.data;
  }

  const lines = result.error.issues.map((issue) => {
    const name = issue.path.join(".") || "(root)";
    const received = source[name];
    const reason = received === undefined || received === "" ? "is missing" : issue.message;
    return `  - ${name}: ${reason}`;
  });

  throw new EnvValidationError(
    ["Invalid environment variables:", ...lines, "Check your .env file against .env.example."].join(
      "\n",
    ),
  );
};
