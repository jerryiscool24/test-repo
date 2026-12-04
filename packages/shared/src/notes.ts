import { z } from "zod";
import { pageSchema, paginationQuerySchema } from "./pagination.ts";

// The notes API contract: the API validates requests with these schemas and the web
// app validates its forms and types its data with the same ones.

export const NOTE_TITLE_MAX_LENGTH = 200;
export const NOTE_BODY_MAX_LENGTH = 10_000;

export const noteSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  body: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Note = z.infer<typeof noteSchema>;

/** GET /api/notes response. */
export const notePageSchema = pageSchema(noteSchema);

export type NotePage = z.infer<typeof notePageSchema>;

/** GET /api/notes query: the shared pagination convention; the cursor is a note id. */
export const listNotesQuerySchema = paginationQuerySchema.extend({
  cursor: z.uuid().optional(),
});

export type ListNotesQuery = z.output<typeof listNotesQuerySchema>;

/** Path params of /api/notes/:id. */
export const noteParamsSchema = z.object({
  id: z.uuid(),
});

const titleSchema = z
  .string()
  .trim()
  .min(1, "Title is required")
  .max(NOTE_TITLE_MAX_LENGTH, `Title must be at most ${NOTE_TITLE_MAX_LENGTH} characters`);

const bodySchema = z
  .string()
  .max(NOTE_BODY_MAX_LENGTH, `Body must be at most ${NOTE_BODY_MAX_LENGTH} characters`);

/** POST /api/notes body. */
export const createNoteSchema = z.object({
  title: titleSchema,
  body: bodySchema.default(""),
});

/** What a client sends. */
export type CreateNoteInput = z.input<typeof createNoteSchema>;
/** After parsing: title trimmed, body defaulted. */
export type CreateNote = z.output<typeof createNoteSchema>;

/** PATCH /api/notes/:id body: the fields to change (at least one). */
export const updateNoteSchema = z
  .object({
    title: titleSchema.optional(),
    body: bodySchema.optional(),
  })
  .refine((input) => input.title !== undefined || input.body !== undefined, {
    message: "Provide a title or a body",
  });

export type UpdateNoteInput = z.input<typeof updateNoteSchema>;
export type UpdateNote = z.output<typeof updateNoteSchema>;
