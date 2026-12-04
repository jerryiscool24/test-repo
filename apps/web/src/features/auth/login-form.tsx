import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { AuthCard, FormError, handleForm, TextField } from "@/features/auth/auth-form";
import { useAuthConfig, useGoogleLogin, useLogin } from "@/features/auth/auth-queries";
import { AuthError } from "@/lib/auth-client";

/** `redirect` is where to go after logging in (a path on this site, set by the guard). */
export const LoginForm = ({ redirect = "/account" }: { redirect?: string | undefined }) => {
  const login = useLogin();
  const google = useGoogleLogin();
  const authConfig = useAuthConfig();
  const navigate = useNavigate();

  const onSubmit = handleForm(({ email = "", password = "" }) => {
    login.mutate(
      { email, password },
      {
        onSuccess: () => navigate({ to: redirect }),
        onError: (error) => {
          // Better Auth has just re-sent the verification email.
          if (error instanceof AuthError && error.code === "EMAIL_NOT_VERIFIED") {
            void navigate({ to: "/verify-email", search: { email } });
          }
        },
      },
    );
  });

  return (
    <AuthCard
      title="Log in"
      footer={
        <>
          No account yet?{" "}
          <Link to="/sign-up" className="underline underline-offset-4">
            Sign up
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit}>
        <FieldGroup>
          <TextField label="Email" id="email" type="email" autoComplete="email" />
          <TextField
            label="Password"
            id="password"
            type="password"
            autoComplete="current-password"
          />
          <Link
            to="/forgot-password"
            className="-mt-3 self-end text-muted-foreground text-sm underline-offset-4 hover:underline"
          >
            Forgot your password?
          </Link>
          <FormError error={login.error ?? google.error} />
          <Button type="submit" disabled={login.isPending}>
            {login.isPending ? "Logging in…" : "Log in"}
          </Button>
          {authConfig.data?.providers.google && (
            <Button
              type="button"
              variant="outline"
              disabled={google.isPending}
              onClick={() => google.mutate(redirect)}
            >
              Continue with Google
            </Button>
          )}
        </FieldGroup>
      </form>
    </AuthCard>
  );
};
