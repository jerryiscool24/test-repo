import type { Note } from "@boilerplate/shared/notes";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NoteForm } from "@/features/notes/note-form";
import { useUpdateNote } from "@/features/notes/notes-queries";
import { WithNote } from "@/features/notes/with-note";

export const EditNoteForm = ({ noteId }: { noteId: string }) => (
  <WithNote noteId={noteId}>{(note) => <LoadedNoteForm note={note} />}</WithNote>
);

const LoadedNoteForm = ({ note }: { note: Note }) => {
  const noteId = note.id;
  const updateNote = useUpdateNote(noteId);
  const navigate = useNavigate();

  return (
    <NoteForm
      defaultValues={{ title: note.title, body: note.body }}
      submitLabel="Save changes"
      isPending={updateNote.isPending}
      error={updateNote.error}
      onSubmit={(values) =>
        updateNote.mutate(values, {
          onSuccess: () => {
            toast.success("Note saved");
            void navigate({ to: "/notes/$noteId", params: { noteId } });
          },
        })
      }
      cancel={
        <Button asChild variant="ghost">
          <Link to="/notes/$noteId" params={{ noteId }}>
            Cancel
          </Link>
        </Button>
      }
    />
  );
};
