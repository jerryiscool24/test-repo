import { createFileRoute } from "@tanstack/react-router";
import { verifyEmailSearchSchema } from "@/features/auth/auth-search";
import { VerifyEmailPanel } from "@/features/auth/verify-email-panel";

export const Route = createFileRoute("/verify-email")({
  validateSearch: verifyEmailSearchSchema,
  component: function VerifyEmailPage() {
    const { email, error } = Route.useSearch();
    return <VerifyEmailPanel email={email} error={error} />;
  },
});
