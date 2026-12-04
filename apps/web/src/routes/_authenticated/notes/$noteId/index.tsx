import { createFileRoute, Link } from "@tanstack/react-router";
import { NoteDetail } from "@/features/notes/note-detail";
import { noteQueryOptions } from "@/features/notes/notes-queries";

export const Route = createFileRoute("/_authenticated/notes/$noteId/")({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(noteQueryOptions(params.noteId));
  },
  component: function NotePage() {
    const { noteId } = Route.useParams();
    return (
      <section className="flex flex-col gap-6">
        <Link to="/notes" className="text-muted-foreground text-sm hover:text-foreground">
          ← All notes
        </Link>
        <NoteDetail noteId={noteId} />
      </section>
    );
  },
});
