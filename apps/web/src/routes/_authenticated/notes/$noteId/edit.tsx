import { createFileRoute } from "@tanstack/react-router";
import { EditNoteForm } from "@/features/notes/edit-note-form";
import { noteQueryOptions } from "@/features/notes/notes-queries";

export const Route = createFileRoute("/_authenticated/notes/$noteId/edit")({
  loader: ({ context, params }) => {
    void context.queryClient.prefetchQuery(noteQueryOptions(params.noteId));
  },
  component: function EditNotePage() {
    const { noteId } = Route.useParams();
    return (
      <section className="flex flex-col gap-6">
        <h1 className="font-semibold text-3xl">Edit note</h1>
        <EditNoteForm noteId={noteId} />
      </section>
    );
  },
});
