import { createAuthClient } from "better-auth/react";
import { env } from "@/env";

// Better Auth's client for /api/auth/* (sign-up, sign-in, sessions, password reset).
// The session lives in an httpOnly cookie on the app's own origin, so it survives
// reloads and JavaScript never sees the token. Call it from features/auth hooks.
export const authClient = createAuthClient({
  baseURL: new URL(env.VITE_API_URL, window.location.origin).origin,
  basePath: "/api/auth",
});

/** A failed Better Auth call. `code` is Better Auth's, e.g. "EMAIL_NOT_VERIFIED". */
export class AuthError extends Error {
  override name = "AuthError";
  readonly code: string | undefined;
  readonly status: number;

  constructor(error: { message?: string | undefined; code?: string | undefined; status: number }) {
    super(error.message || "Something went wrong. Please try again.");
    this.code = error.code;
    this.status = error.status;
  }
}

type AuthResult<T> =
  | { data: T; error: null }
  | {
      data: null;
      error: { message?: string | undefined; code?: string | undefined; status: number };
    };

/** Turns Better Auth's `{ data, error }` result into a value or a thrown AuthError. */
export const unwrap = async <T>(result: Promise<AuthResult<T>>): Promise<T> => {
  const { data, error } = await result;
  if (error) throw new AuthError(error);
  return data;
};
