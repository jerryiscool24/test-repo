import type { Database } from "@boilerplate/db/client";
import {
  createNoteSchema,
  listNotesQuerySchema,
  noteParamsSchema,
  updateNoteSchema,
} from "@boilerplate/shared/notes";
import { Hono } from "hono";
import type { Auth } from "@/auth/auth";
import { type AuthedEnv, requireAuth } from "@/middleware/require-auth";
import { validate } from "@/middleware/validate";
import {
  createNote,
  deleteNote,
  getNote,
  listNotes,
  updateNote,
} from "@/modules/notes/notes-service";
import type { Storage } from "@/storage/storage";

/**
 * /api/notes: HTTP only. Each handler validates the request with the shared schemas,
 * calls the service with the signed-in user's id and turns the result into a response.
 * Errors thrown by the service reach the client through the app's error handler.
 */
export const notesRoutes = ({
  auth,
  db,
  storage,
}: {
  auth: Auth;
  db: Database;
  storage: Storage;
}) =>
  new Hono<AuthedEnv>()
    .use(requireAuth(auth))
    .get("/", validate("query", listNotesQuerySchema), async (c) =>
      c.json(await listNotes(db, c.var.user.id, c.req.valid("query"))),
    )
    .post("/", validate("json", createNoteSchema), async (c) =>
      c.json(await createNote(db, c.var.user.id, c.req.valid("json")), 201),
    )
    .get("/:id", validate("param", noteParamsSchema), async (c) =>
      c.json(await getNote(db, c.var.user.id, c.req.valid("param").id)),
    )
    .patch(
      "/:id",
      validate("param", noteParamsSchema),
      validate("json", updateNoteSchema),
      async (c) =>
        c.json(await updateNote(db, c.var.user.id, c.req.valid("param").id, c.req.valid("json"))),
    )
    .delete("/:id", validate("param", noteParamsSchema), async (c) => {
      await deleteNote(
        { db, storage, logger: c.var.logger },
        c.var.user.id,
        c.req.valid("param").id,
      );
      return c.body(null, 204);
    });
