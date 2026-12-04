import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { AuthCard, FormError, handleForm, TextField } from "@/features/auth/auth-form";
import { useSignUp } from "@/features/auth/auth-queries";

export const SignUpForm = () => {
  const signUp = useSignUp();
  const navigate = useNavigate();

  const onSubmit = handleForm(({ name = "", email = "", password = "" }) => {
    signUp.mutate(
      { name, email, password },
      { onSuccess: () => navigate({ to: "/verify-email", search: { email } }) },
    );
  });

  return (
    <AuthCard
      title="Create an account"
      description="We'll email you a link to confirm your address."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="underline underline-offset-4">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit}>
        <FieldGroup>
          <TextField label="Name" id="name" autoComplete="name" />
          <TextField label="Email" id="email" type="email" autoComplete="email" />
          <TextField
            label="Password"
            id="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
          />
          <FormError error={signUp.error} />
          <Button type="submit" disabled={signUp.isPending}>
            {signUp.isPending ? "Creating account…" : "Sign up"}
          </Button>
        </FieldGroup>
      </form>
    </AuthCard>
  );
};
