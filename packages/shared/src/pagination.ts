import { z } from "zod";

/**
 * The one pagination convention for list endpoints: cursor-based ("load more").
 *
 * Request:  GET /api/things?limit=20&cursor=<nextCursor from the previous page>
 * Response: { items: Thing[], nextCursor: string | null }   (null = last page)
 *
 * The cursor is opaque to clients. With UUIDv7 ids (time-ordered), the id of the last
 * item works as the cursor for lists ordered by creation time: the repo fetches
 * `limit + 1` rows after the cursor and `toPage` trims them.
 */

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  cursor: z.string().min(1).optional(),
});

export type PaginationQuery = z.output<typeof paginationQuerySchema>;

export type Page<T> = { items: T[]; nextCursor: string | null };

/** Response schema for a page of `item`, e.g. `pageSchema(noteSchema)`. */
export const pageSchema = <TItem extends z.ZodType>(item: TItem) =>
  z.object({
    items: z.array(item),
    nextCursor: z.string().nullable(),
  });

/**
 * Builds a page from `limit + 1` fetched rows: the extra row only signals that another
 * page exists. `cursorOf` returns the cursor of an item (usually its id).
 */
export const toPage = <T>(rows: T[], limit: number, cursorOf: (item: T) => string): Page<T> => {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > limit && last !== undefined ? cursorOf(last) : null,
  };
};
