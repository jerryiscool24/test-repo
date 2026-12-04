import type { DbOrTx } from "@boilerplate/db/client";
import { schema } from "@boilerplate/db/schema";
import { and, desc, eq, lt } from "drizzle-orm";

// Data access for notes: Drizzle only, no HTTP and no business rules. Every query is
// scoped to an owner, so a note of another user is simply never found. Only
// notes-service.ts imports this file.

const { notes } = schema;

export type NoteRow = typeof notes.$inferSelect;

/** Up to `limit` of the owner's notes older than `cursor` (a note id), newest first. */
export const listByOwner = (
  db: DbOrTx,
  ownerId: string,
  { limit, cursor }: { limit: number; cursor?: string | undefined },
): Promise<NoteRow[]> =>
  db
    .select()
    .from(notes)
    .where(and(eq(notes.ownerId, ownerId), cursor ? lt(notes.id, cursor) : undefined))
    .orderBy(desc(notes.id))
    .limit(limit);

export const findByOwner = async (
  db: DbOrTx,
  ownerId: string,
  id: string,
): Promise<NoteRow | undefined> => {
  const [row] = await db
    .select()
    .from(notes)
    .where(and(eq(notes.ownerId, ownerId), eq(notes.id, id)));
  return row;
};

export const insert = async (
  db: DbOrTx,
  values: { ownerId: string; title: string; body: string },
): Promise<NoteRow> => {
  const [row] = await db.insert(notes).values(values).returning();
  if (!row) throw new Error("insert into notes returned no row");
  return row;
};

export const updateByOwner = async (
  db: DbOrTx,
  ownerId: string,
  id: string,
  values: { title?: string | undefined; body?: string | undefined },
): Promise<NoteRow | undefined> => {
  const [row] = await db
    .update(notes)
    .set(values)
    .where(and(eq(notes.ownerId, ownerId), eq(notes.id, id)))
    .returning();
  return row;
};

/** Returns whether a note was deleted. */
export const deleteByOwner = async (db: DbOrTx, ownerId: string, id: string): Promise<boolean> => {
  const deleted = await db
    .delete(notes)
    .where(and(eq(notes.ownerId, ownerId), eq(notes.id, id)))
    .returning({ id: notes.id });
  return deleted.length > 0;
};
