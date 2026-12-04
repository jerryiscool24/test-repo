import { createFileRoute } from "@tanstack/react-router";
import { resetPasswordSearchSchema } from "@/features/auth/auth-search";
import { ResetPasswordForm } from "@/features/auth/reset-password-form";

export const Route = createFileRoute("/reset-password")({
  validateSearch: resetPasswordSearchSchema,
  component: function ResetPasswordPage() {
    const { token, error } = Route.useSearch();
    return <ResetPasswordForm token={token} error={error} />;
  },
});
