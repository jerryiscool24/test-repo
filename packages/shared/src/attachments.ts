import { z } from "zod";
import { pageSchema, paginationQuerySchema } from "./pagination.ts";

// The note attachments API contract. Files never pass through the API: the client asks
// for a presigned upload URL, PUTs the file straight to storage (MinIO locally, S3 in
// AWS), then confirms the upload so the API records it. Downloads work the same way
// through a short-lived presigned GET URL.
//
//   POST /api/notes/:noteId/attachments/uploads          -> UploadTicket
//   PUT  <ticket.uploadUrl> with ticket.headers           (browser -> storage)
//   POST /api/notes/:noteId/attachments                   -> Attachment (201)
//   GET  /api/notes/:noteId/attachments                   -> AttachmentPage
//   GET  /api/notes/:noteId/attachments/:attachmentId/download -> DownloadLink

/** Largest file a user may attach. */
export const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
export const ATTACHMENT_FILE_NAME_MAX_LENGTH = 255;

export const attachmentSchema = z.object({
  id: z.uuid(),
  noteId: z.uuid(),
  fileName: z.string(),
  contentType: z.string(),
  size: z.number().int(),
  createdAt: z.iso.datetime(),
});

export type Attachment = z.infer<typeof attachmentSchema>;

/** GET /api/notes/:noteId/attachments response, newest first. */
export const attachmentPageSchema = pageSchema(attachmentSchema);

export type AttachmentPage = z.infer<typeof attachmentPageSchema>;

/** GET /api/notes/:noteId/attachments query: the shared pagination convention; the cursor is an attachment id. */
export const listAttachmentsQuerySchema = paginationQuerySchema.extend({
  cursor: z.uuid().optional(),
});

export type ListAttachmentsQuery = z.output<typeof listAttachmentsQuerySchema>;

/** Path params of /api/notes/:noteId/attachments. */
export const noteAttachmentsParamsSchema = z.object({
  noteId: z.uuid(),
});

/** Path params of /api/notes/:noteId/attachments/:attachmentId/... */
export const attachmentParamsSchema = noteAttachmentsParamsSchema.extend({
  attachmentId: z.uuid(),
});

/** The name a file is recorded and downloaded under. */
const fileNameSchema = z
  .string()
  .trim()
  .min(1, "File name is required")
  .max(
    ATTACHMENT_FILE_NAME_MAX_LENGTH,
    `File name must be at most ${ATTACHMENT_FILE_NAME_MAX_LENGTH} characters`,
  );

// type/subtype with optional parameters, e.g. "text/plain; charset=utf-8".
const contentTypeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .regex(/^[\w.+-]+\/[\w.+-]+(\s*;\s*[\w.+-]+=[\w.+-]+)*$/, "Not a valid content type");

/**
 * POST /api/notes/:noteId/attachments/uploads body: the file the client is about to
 * upload. Only what the signed URL is bound to; the file name comes with the confirmation.
 */
export const createUploadSchema = z.object({
  // Browsers report "" for unknown types.
  contentType: z.preprocess(
    (value) => (value === "" ? undefined : value),
    contentTypeSchema.default("application/octet-stream"),
  ),
  size: z
    .number()
    .int()
    .min(1, "File is empty")
    .max(ATTACHMENT_MAX_BYTES, `File must be at most ${ATTACHMENT_MAX_BYTES / 1024 / 1024} MB`),
});

export type CreateUploadInput = z.input<typeof createUploadSchema>;
export type CreateUpload = z.output<typeof createUploadSchema>;

/**
 * Where and how to upload. Send exactly `headers` with the PUT: the URL is signed for
 * this content type and size, and expires at `expiresAt`.
 */
export const uploadTicketSchema = z.object({
  attachmentId: z.uuid(),
  uploadUrl: z.url(),
  method: z.literal("PUT"),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.iso.datetime(),
});

export type UploadTicket = z.infer<typeof uploadTicketSchema>;

/** POST /api/notes/:noteId/attachments body: confirms a finished upload and names the file. */
export const confirmUploadSchema = z.object({
  attachmentId: z.uuid(),
  fileName: fileNameSchema,
});

export type ConfirmUploadInput = z.input<typeof confirmUploadSchema>;
export type ConfirmUpload = z.output<typeof confirmUploadSchema>;

/** GET .../download response: a short-lived link that downloads the file. */
export const downloadLinkSchema = z.object({
  url: z.url(),
  expiresAt: z.iso.datetime(),
});

export type DownloadLink = z.infer<typeof downloadLinkSchema>;
