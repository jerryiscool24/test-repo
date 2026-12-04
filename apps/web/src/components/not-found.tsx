import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export const NotFound = () => (
  <section className="flex flex-col items-start gap-4">
    <h1 className="font-semibold text-3xl">Page not found</h1>
    <p className="text-muted-foreground">The page you're looking for doesn't exist.</p>
    <Button asChild variant="outline">
      <Link to="/">Go home</Link>
    </Button>
  </section>
);
