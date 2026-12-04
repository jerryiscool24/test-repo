import { randomUUIDv7 } from "node:crypto";
import { sql } from "drizzle-orm";
import { timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * UUIDv7 primary key, generated in the app so ids are known before insert. v7 ids
 * are time-ordered, so they index well and sort in creation order.
 *
 *   export const notes = pgTable("notes", { id: id(), ...timestamps() });
 */
export const id = () =>
  uuid()
    .primaryKey()
    .$defaultFn(() => randomUUIDv7());

/**
 * `created_at` / `updated_at` (timestamptz). Drizzle bumps `updatedAt` on every update.
 * Both use the database clock (`now()`), never the app clock, so they stay comparable even
 * when the app and Postgres hosts drift apart.
 */
export const timestamps = () => ({
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`),
});
