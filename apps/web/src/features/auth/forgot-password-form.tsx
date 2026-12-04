import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { AuthCard, FormError, handleForm, TextField } from "@/features/auth/auth-form";
import { useRequestPasswordReset } from "@/features/auth/auth-queries";

export const ForgotPasswordForm = () => {
  const request = useRequestPasswordReset();

  const onSubmit = handleForm(({ email = "" }) => request.mutate(email));

  const footer = (
    <Link to="/login" className="underline underline-offset-4">
      Back to log in
    </Link>
  );

  if (request.isSuccess) {
    return (
      <AuthCard
        title="Check your inbox"
        description="If an account exists for that address, we've sent it a link to reset the password."
        footer={footer}
      >
        <Button variant="outline" className="w-full" onClick={() => request.reset()}>
          Use a different email
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Forgot your password?"
      description="Enter your email and we'll send you a link to choose a new one."
      footer={footer}
    >
      <form onSubmit={onSubmit}>
        <FieldGroup>
          <TextField label="Email" id="email" type="email" autoComplete="email" />
          <FormError error={request.error} />
          <Button type="submit" disabled={request.isPending}>
            Send reset link
          </Button>
        </FieldGroup>
      </form>
    </AuthCard>
  );
};
