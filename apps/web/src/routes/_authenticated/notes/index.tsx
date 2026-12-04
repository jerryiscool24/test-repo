import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { NotesList } from "@/features/notes/notes-list";
import { notesListQueryOptions } from "@/features/notes/notes-queries";

export const Route = createFileRoute("/_authenticated/notes/")({
  loader: ({ context }) => {
    void context.queryClient.prefetchInfiniteQuery(notesListQueryOptions);
  },
  component: () => (
    <section className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-semibold text-3xl">Notes</h1>
        <Button asChild>
          <Link to="/notes/new">New note</Link>
        </Button>
      </div>
      <NotesList />
    </section>
  ),
});
