import { z } from "zod";

// Search params of the auth pages. Invalid values are dropped rather than failing the page.

/** A path on this site only ("/x", not "//evil.example"), so ?redirect= can't send users away. */
const localPath = z
  .string()
  .regex(/^\/(?![/\\])/)
  .optional()
  .catch(undefined);

const optionalText = z.string().optional().catch(undefined);

export const loginSearchSchema = z.object({ redirect: localPath });

export const verifyEmailSearchSchema = z.object({ email: optionalText, error: optionalText });

export const resetPasswordSearchSchema = z.object({ token: optionalText, error: optionalText });
