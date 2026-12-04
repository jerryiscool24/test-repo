import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { id, timestamps } from "../columns.ts";
import { user } from "./auth.ts";

/** A user's private note. Only its owner may read or change it. */
export const notes = pgTable(
  "notes",
  {
    id: id(),
    ownerId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text().notNull(),
    body: text().notNull().default(""),
    ...timestamps(),
  },
  // Serves "this owner's notes, newest first" (ids are UUIDv7, so id order is creation order).
  (table) => [index("notes_owner_id_id_idx").on(table.ownerId, table.id.desc())],
);
