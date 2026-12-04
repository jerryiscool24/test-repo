import { createFileRoute, redirect } from "@tanstack/react-router";
import { sessionQueryOptions } from "@/features/auth/auth-queries";
import { loginSearchSchema } from "@/features/auth/auth-search";
import { LoginForm } from "@/features/auth/login-form";

export const Route = createFileRoute("/login")({
  validateSearch: loginSearchSchema,
  beforeLoad: async ({ context, search }) => {
    const session = await context.queryClient.ensureQueryData(sessionQueryOptions);
    if (session) throw redirect({ to: search.redirect ?? "/account" });
  },
  component: function LoginPage() {
    const { redirect: redirectTo } = Route.useSearch();
    return <LoginForm redirect={redirectTo} />;
  },
});
