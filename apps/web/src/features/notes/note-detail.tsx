import type { Note } from "@boilerplate/shared/notes";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NoteAttachments } from "@/features/attachments/note-attachments";
import { useDeleteNote } from "@/features/notes/notes-queries";
import { WithNote } from "@/features/notes/with-note";
import { apiErrorMessage } from "@/lib/api-error";

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export const NoteDetail = ({ noteId }: { noteId: string }) => (
  <WithNote noteId={noteId}>{(note) => <LoadedNoteDetail note={note} />}</WithNote>
);

const LoadedNoteDetail = ({ note }: { note: Note }) => {
  const noteId = note.id;
  const deleteNote = useDeleteNote(noteId);
  const navigate = useNavigate();

  const onDelete = () => {
    if (!window.confirm(`Delete "${note.title}"? This can't be undone.`)) return;
    deleteNote.mutate(undefined, {
      onSuccess: () => {
        toast.success("Note deleted");
        void navigate({ to: "/notes" });
      },
      onError: (error) => toast.error(apiErrorMessage(error)),
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl" data-testid="note-title">
            {note.title}
          </CardTitle>
          <CardDescription>Last edited {formatDateTime(note.updatedAt)}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {note.body ? (
            <p className="whitespace-pre-wrap" data-testid="note-body">
              {note.body}
            </p>
          ) : (
            <p className="text-muted-foreground italic">No body.</p>
          )}
          <div className="flex gap-3">
            <Button asChild>
              <Link to="/notes/$noteId/edit" params={{ noteId }}>
                Edit
              </Link>
            </Button>
            <Button variant="destructive" disabled={deleteNote.isPending} onClick={onDelete}>
              {deleteNote.isPending ? "Deleting…" : "Delete"}
            </Button>
          </div>
        </CardContent>
      </Card>
      <NoteAttachments noteId={noteId} />
    </div>
  );
};
