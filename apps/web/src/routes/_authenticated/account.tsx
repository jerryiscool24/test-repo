import { createFileRoute } from "@tanstack/react-router";
import { AccountCard } from "@/features/account/account-card";
import { meQueryOptions } from "@/features/account/account-queries";

export const Route = createFileRoute("/_authenticated/account")({
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(meQueryOptions);
  },
  component: () => (
    <section className="flex flex-col gap-6">
      <h1 className="font-semibold text-3xl">Account</h1>
      <AccountCard />
    </section>
  ),
});
