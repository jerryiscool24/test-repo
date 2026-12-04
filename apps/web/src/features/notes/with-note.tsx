import type { Note } from "@boilerplate/shared/notes";
import type { ReactNode } from "react";
import { NoteNotFound } from "@/features/notes/note-not-found";
import { useNote } from "@/features/notes/notes-queries";
import { apiErrorMessage, isNotFoundError } from "@/lib/api-error";

/**
 * Loads a note and renders `children` with it. Shows the loading, not-found and error
 * states, so pages that show or edit one note only handle the loaded case.
 */
export const WithNote = ({
  noteId,
  children,
}: {
  noteId: string;
  children: (note: Note) => ReactNode;
}) => {
  const note = useNote(noteId);

  if (note.isPending) return <p className="text-muted-foreground">Loading note…</p>;
  if (note.isError) {
    if (isNotFoundError(note.error)) return <NoteNotFound />;
    return <p className="text-destructive">{apiErrorMessage(note.error)}</p>;
  }
  return children(note.data);
};
