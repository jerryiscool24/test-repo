import { bigint, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "../columns.ts";
import { notes } from "./notes.ts";

/**
 * A file attached to a note. The bytes live in object storage (MinIO locally, S3 in AWS)
 * under `storageKey`; a row exists once the client confirmed its upload. Deleting the
 * note deletes its rows (the stored objects are left behind).
 */
export const noteAttachments = pgTable(
  "note_attachments",
  {
    id: id(),
    noteId: uuid()
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    storageKey: text().notNull().unique("note_attachments_storage_key_unique"),
    fileName: text().notNull(),
    contentType: text().notNull(),
    size: bigint({ mode: "number" }).notNull(),
    ...timestamps(),
  },
  // Serves "this note's attachments, newest first".
  (table) => [index("note_attachments_note_id_id_idx").on(table.noteId, table.id.desc())],
);
