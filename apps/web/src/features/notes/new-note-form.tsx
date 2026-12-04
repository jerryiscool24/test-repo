import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NoteForm } from "@/features/notes/note-form";
import { useCreateNote } from "@/features/notes/notes-queries";

export const NewNoteForm = () => {
  const createNote = useCreateNote();
  const navigate = useNavigate();

  return (
    <NoteForm
      submitLabel="Create note"
      isPending={createNote.isPending}
      error={createNote.error}
      onSubmit={(values) =>
        createNote.mutate(values, {
          onSuccess: (note) => {
            toast.success("Note created");
            void navigate({ to: "/notes/$noteId", params: { noteId: note.id } });
          },
        })
      }
      cancel={
        <Button asChild variant="ghost">
          <Link to="/notes">Cancel</Link>
        </Button>
      }
    />
  );
};
