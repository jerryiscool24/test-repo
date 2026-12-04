import type { Database } from "@boilerplate/db/client";
import type {
  CreateNote,
  ListNotesQuery,
  Note,
  NotePage,
  UpdateNote,
} from "@boilerplate/shared/notes";
import { toPage } from "@boilerplate/shared/pagination";
import { NotFoundError } from "@/errors";
import type { Logger } from "@/logger";
import * as notesRepo from "@/modules/notes/notes-repo";
import type { Storage } from "@/storage/storage";

// Business rules for notes, free of HTTP (no Hono): routes pass in the signed-in user's
// id and already-validated input, and get API-shaped data back or a typed error.
// Another user's note is reported as not found, so its existence never leaks.

const toNote = (row: notesRepo.NoteRow): Note => ({
  id: row.id,
  title: row.title,
  body: row.body,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const noteNotFound = () => new NotFoundError("Note not found");

export const listNotes = async (
  db: Database,
  ownerId: string,
  { limit, cursor }: ListNotesQuery,
): Promise<NotePage> => {
  // One extra row tells toPage whether another page exists.
  const rows = await notesRepo.listByOwner(db, ownerId, { limit: limit + 1, cursor });
  const page = toPage(rows, limit, (row) => row.id);
  return { items: page.items.map(toNote), nextCursor: page.nextCursor };
};

export const getNote = async (db: Database, ownerId: string, id: string): Promise<Note> => {
  const row = await notesRepo.findByOwner(db, ownerId, id);
  if (!row) throw noteNotFound();
  return toNote(row);
};

/**
 * Throws "Note not found" unless the note exists and belongs to `ownerId`. Other modules
 * that hang data off a note (attachments) check ownership here, not with their own query.
 */
export const assertNoteOwned = async (db: Database, ownerId: string, id: string): Promise<void> => {
  if (!(await notesRepo.findByOwner(db, ownerId, id))) throw noteNotFound();
};

export const createNote = async (db: Database, ownerId: string, input: CreateNote): Promise<Note> =>
  toNote(await notesRepo.insert(db, { ownerId, ...input }));

export const updateNote = async (
  db: Database,
  ownerId: string,
  id: string,
  input: UpdateNote,
): Promise<Note> => {
  const row = await notesRepo.updateByOwner(db, ownerId, id, input);
  if (!row) throw noteNotFound();
  return toNote(row);
};

/**
 * Where a note's files live in storage. Everything under it belongs to the note and is
 * deleted with it, so modules that store files for a note (attachments) key them here.
 */
export const noteFilesPrefix = (noteId: string) => `notes/${noteId}/`;

export type DeleteNoteDeps = { db: Database; storage: Storage; logger: Logger };

/**
 * Deletes the note (its database rows cascade), then its files. The note is gone once
 * the row is, so a storage failure is logged with the prefix to clean up by hand rather
 * than answered as an error the client can't act on.
 */
export const deleteNote = async (
  { db, storage, logger }: DeleteNoteDeps,
  ownerId: string,
  id: string,
): Promise<void> => {
  const deleted = await notesRepo.deleteByOwner(db, ownerId, id);
  if (!deleted) throw noteNotFound();
  const prefix = noteFilesPrefix(id);
  try {
    await storage.deletePrefix(prefix);
  } catch (error) {
    logger.error({ err: error, noteId: id, prefix }, "could not delete a deleted note's files");
  }
};
