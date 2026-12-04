import { createFileRoute } from "@tanstack/react-router";
import { HealthCard } from "@/features/health/health-card";
import { healthQueryOptions } from "@/features/health/health-queries";

export const Route = createFileRoute("/")({
  loader: ({ context }) => {
    // Start fetching during navigation; the card renders its own pending/error states.
    void context.queryClient.prefetchQuery(healthQueryOptions);
  },
  component: () => (
    <section className="flex flex-col gap-6">
      <h1 className="font-semibold text-3xl">boilerplate</h1>
      <HealthCard />
    </section>
  ),
});
