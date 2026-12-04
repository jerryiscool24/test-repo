import { createFileRoute } from "@tanstack/react-router";
import { NewNoteForm } from "@/features/notes/new-note-form";

export const Route = createFileRoute("/_authenticated/notes/new")({
  component: () => (
    <section className="flex flex-col gap-6">
      <h1 className="font-semibold text-3xl">New note</h1>
      <NewNoteForm />
    </section>
  ),
});
