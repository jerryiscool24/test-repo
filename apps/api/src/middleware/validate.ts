import type { ValidationIssue } from "@boilerplate/shared/errors";
import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import type { z } from "zod";
import { ValidationError } from "@/errors";

/**
 * Validates a request part with a zod schema (from @boilerplate/shared) and types
 * `c.req.valid(target)` and the RPC client input. Failures throw ValidationError, so
 * they reach the client in the standard error format with one issue per problem:
 * `{ path: "json.title", message: "..." }`.
 *
 *   .post("/", validate("json", createNoteSchema), (c) => { const input = c.req.valid("json"); ... })
 */
export const validate = <Target extends keyof ValidationTargets, Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) =>
  zValidator(target, schema, (result) => {
    if (result.success) return;
    const issues: ValidationIssue[] = result.error.issues.map((issue) => ({
      path: [target, ...issue.path.map(String)].join("."),
      message: issue.message,
    }));
    throw new ValidationError("Invalid request", issues);
  });
