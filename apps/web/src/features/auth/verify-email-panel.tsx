import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { AuthCard, FormError, handleForm, TextField } from "@/features/auth/auth-form";
import { useResendVerification, useSession } from "@/features/auth/auth-queries";

type VerifyEmailPanelProps = {
  /** Address the link was sent to (after sign-up or a refused login). */
  email?: string | undefined;
  /** Set by the API when the verification link is invalid or expired. */
  error?: string | undefined;
};

/**
 * /verify-email: "check your inbox" after sign-up, and where the emailed link lands.
 * A valid link signs the user in, so a verified session here means success.
 */
export const VerifyEmailPanel = ({ email, error }: VerifyEmailPanelProps) => {
  const session = useSession();
  const resend = useResendVerification();

  if (!error && session.data?.user.emailVerified) {
    return (
      <AuthCard title="Email verified" description="Your account is ready.">
        <Button asChild className="w-full">
          <Link to="/account">Continue</Link>
        </Button>
      </AuthCard>
    );
  }

  const onSubmit = handleForm(({ email: address = "" }) => {
    resend.mutate(address, { onSuccess: () => toast.success("Verification email sent") });
  });

  return (
    <AuthCard
      title={error ? "This link didn't work" : "Check your inbox"}
      description={
        error
          ? "The verification link is invalid or has expired. Send yourself a new one."
          : `We sent a verification link to ${email ?? "your email address"}. Open it to finish signing up.`
      }
      footer={
        <Link to="/login" className="underline underline-offset-4">
          Back to log in
        </Link>
      }
    >
      <form onSubmit={onSubmit}>
        <FieldGroup>
          <TextField
            label="Email"
            id="email"
            type="email"
            autoComplete="email"
            defaultValue={email}
          />
          <FormError error={resend.error} />
          <Button type="submit" variant="outline" disabled={resend.isPending}>
            Resend verification email
          </Button>
        </FieldGroup>
      </form>
    </AuthCard>
  );
};
