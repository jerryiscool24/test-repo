import {
  attachmentParamsSchema,
  confirmUploadSchema,
  createUploadSchema,
  listAttachmentsQuerySchema,
  noteAttachmentsParamsSchema,
} from "@boilerplate/shared/attachments";
import { type Context, Hono } from "hono";
import type { Auth } from "@/auth/auth";
import { type AuthedEnv, requireAuth } from "@/middleware/require-auth";
import { validate } from "@/middleware/validate";
import {
  type AttachmentsDeps,
  confirmUpload,
  createDownloadLink,
  createUpload,
  listAttachments,
  type NoteRef,
} from "@/modules/attachments/attachments-service";

/** The note in the path, owned (or not) by the signed-in user. */
const noteRef = (c: Context<AuthedEnv>, noteId: string): NoteRef => ({
  ownerId: c.var.user.id,
  noteId,
});

/**
 * /api/notes/:noteId/attachments: HTTP only. Upload flow: POST /uploads for a presigned
 * PUT URL, PUT the file to storage, then POST / to record it.
 */
export const attachmentsRoutes = ({ auth, ...deps }: AttachmentsDeps & { auth: Auth }) =>
  new Hono<AuthedEnv>()
    .use(requireAuth(auth))
    .get(
      "/",
      validate("param", noteAttachmentsParamsSchema),
      validate("query", listAttachmentsQuerySchema),
      async (c) =>
        c.json(
          await listAttachments(
            deps,
            noteRef(c, c.req.valid("param").noteId),
            c.req.valid("query"),
          ),
        ),
    )
    .post(
      "/uploads",
      validate("param", noteAttachmentsParamsSchema),
      validate("json", createUploadSchema),
      async (c) =>
        c.json(
          await createUpload(deps, noteRef(c, c.req.valid("param").noteId), c.req.valid("json")),
          201,
        ),
    )
    .post(
      "/",
      validate("param", noteAttachmentsParamsSchema),
      validate("json", confirmUploadSchema),
      async (c) =>
        c.json(
          await confirmUpload(deps, noteRef(c, c.req.valid("param").noteId), c.req.valid("json")),
          201,
        ),
    )
    .get("/:attachmentId/download", validate("param", attachmentParamsSchema), async (c) => {
      const { noteId, attachmentId } = c.req.valid("param");
      return c.json(await createDownloadLink(deps, noteRef(c, noteId), attachmentId));
    });
