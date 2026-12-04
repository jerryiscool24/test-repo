import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseResponse } from "hono/client";
import { apiClient } from "@/lib/api-client";
import { authClient, unwrap } from "@/lib/auth-client";

// Session and auth actions. Pages call these hooks; the router's guard reads
// sessionQueryOptions through the query client.

/** The current session (user + session), or null when logged out. */
export const sessionQueryOptions = queryOptions({
  queryKey: ["session"],
  queryFn: () => unwrap(authClient.getSession()),
  staleTime: 60_000,
});

export const useSession = () => useQuery(sessionQueryOptions);

/** Which optional sign-in methods the API has turned on. */
export const authConfigQueryOptions = queryOptions({
  queryKey: ["auth-config"],
  queryFn: () => parseResponse(apiClient.api["auth-config"].$get()),
  staleTime: Number.POSITIVE_INFINITY,
});

export const useAuthConfig = () => useQuery(authConfigQueryOptions);

/** Where Better Auth sends the user after they open the verification link. */
const VERIFY_EMAIL_CALLBACK = "/verify-email";

export const useSignUp = () =>
  useMutation({
    mutationFn: (input: { name: string; email: string; password: string }) =>
      unwrap(authClient.signUp.email({ ...input, callbackURL: VERIFY_EMAIL_CALLBACK })),
  });

export const useResendVerification = () =>
  useMutation({
    mutationFn: (email: string) =>
      unwrap(authClient.sendVerificationEmail({ email, callbackURL: VERIFY_EMAIL_CALLBACK })),
  });

export const useLogin = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      unwrap(authClient.signIn.email(input)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sessionQueryOptions.queryKey }),
  });
};

export const useGoogleLogin = () =>
  useMutation({
    // Better Auth answers with Google's consent URL and the client navigates there.
    mutationFn: (callbackURL: string) =>
      unwrap(authClient.signIn.social({ provider: "google", callbackURL })),
  });

export const useLogout = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(authClient.signOut()),
    onSuccess: () => {
      queryClient.setQueryData(sessionQueryOptions.queryKey, null);
      // Drop every cached response that belonged to the user.
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== sessionQueryOptions.queryKey[0],
      });
    },
  });
};

export const useRequestPasswordReset = () =>
  useMutation({
    mutationFn: (email: string) =>
      unwrap(authClient.requestPasswordReset({ email, redirectTo: "/reset-password" })),
  });

export const useResetPassword = () =>
  useMutation({
    mutationFn: (input: { token: string; newPassword: string }) =>
      unwrap(authClient.resetPassword(input)),
  });
