import type { DbOrTx } from "@boilerplate/db/client";
import { schema } from "@boilerplate/db/schema";
import { and, desc, eq, lt } from "drizzle-orm";

// Data access for note attachments: Drizzle only. Queries are scoped to a note; the
// service checks that the signed-in user owns that note (through the notes service)
// before calling any of them. Only attachments-service.ts imports this file.

const { noteAttachments } = schema;

export type AttachmentRow = typeof noteAttachments.$inferSelect;

/** Up to `limit` of the note's attachments older than `cursor` (an attachment id), newest first. */
export const listByNote = (
  db: DbOrTx,
  noteId: string,
  { limit, cursor }: { limit: number; cursor?: string | undefined },
): Promise<AttachmentRow[]> =>
  db
    .select()
    .from(noteAttachments)
    .where(
      and(eq(noteAttachments.noteId, noteId), cursor ? lt(noteAttachments.id, cursor) : undefined),
    )
    .orderBy(desc(noteAttachments.id))
    .limit(limit);

export const findByNote = async (
  db: DbOrTx,
  noteId: string,
  id: string,
): Promise<AttachmentRow | undefined> => {
  const [row] = await db
    .select()
    .from(noteAttachments)
    .where(and(eq(noteAttachments.noteId, noteId), eq(noteAttachments.id, id)));
  return row;
};

/** Inserts the attachment, or returns undefined when its id is already recorded. */
export const insert = async (
  db: DbOrTx,
  values: {
    id: string;
    noteId: string;
    storageKey: string;
    fileName: string;
    contentType: string;
    size: number;
  },
): Promise<AttachmentRow | undefined> => {
  const [row] = await db.insert(noteAttachments).values(values).onConflictDoNothing().returning();
  return row;
};
