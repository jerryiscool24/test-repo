import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { AuthCard, FormError, handleForm, TextField } from "@/features/auth/auth-form";
import { useResetPassword } from "@/features/auth/auth-queries";

type ResetPasswordFormProps = {
  /** From the emailed link (the API redirects here with ?token=...). */
  token?: string | undefined;
  /** Set by the API when the link is invalid or expired. */
  error?: string | undefined;
};

export const ResetPasswordForm = ({ token, error }: ResetPasswordFormProps) => {
  const reset = useResetPassword();
  const navigate = useNavigate();

  if (error || !token) {
    return (
      <AuthCard
        title="This link didn't work"
        description="The reset link is invalid or has expired. Ask for a new one."
      >
        <Button asChild className="w-full">
          <Link to="/forgot-password">Send a new link</Link>
        </Button>
      </AuthCard>
    );
  }

  const onSubmit = handleForm(({ password = "" }) => {
    reset.mutate(
      { token, newPassword: password },
      {
        onSuccess: () => {
          toast.success("Password changed. Log in with your new password.");
          void navigate({ to: "/login" });
        },
      },
    );
  });

  return (
    <AuthCard title="Choose a new password" description="You'll be logged out everywhere else.">
      <form onSubmit={onSubmit}>
        <FieldGroup>
          <TextField
            label="New password"
            id="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
          />
          <FormError error={reset.error} />
          <Button type="submit" disabled={reset.isPending}>
            Change password
          </Button>
        </FieldGroup>
      </form>
    </AuthCard>
  );
};
