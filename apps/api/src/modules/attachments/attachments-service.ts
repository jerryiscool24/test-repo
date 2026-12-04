import { randomUUIDv7 } from "node:crypto";
import type { Database } from "@boilerplate/db/client";
import type {
  Attachment,
  AttachmentPage,
  ConfirmUpload,
  CreateUpload,
  DownloadLink,
  ListAttachmentsQuery,
  UploadTicket,
} from "@boilerplate/shared/attachments";
import { toPage } from "@boilerplate/shared/pagination";
import { ConflictError, NotFoundError } from "@/errors";
import * as attachmentsRepo from "@/modules/attachments/attachments-repo";
import { assertNoteOwned, noteFilesPrefix } from "@/modules/notes/notes-service";
import type { Storage } from "@/storage/storage";

// Business rules for note attachments, free of HTTP. Files go straight between the
// browser and storage; this service only signs URLs for the note's owner and records
// an upload once the client confirms it. Another user's note reads as not found.

export type AttachmentsDeps = { db: Database; storage: Storage };

/** The note an attachment request is about, and the signed-in user asking. */
export type NoteRef = { ownerId: string; noteId: string };

/** How long a presigned upload URL stays valid. */
export const UPLOAD_URL_TTL_SECONDS = 10 * 60;
/** How long a presigned download URL stays valid. */
export const DOWNLOAD_URL_TTL_SECONDS = 5 * 60;

/**
 * Where an attachment's bytes live: under the note's files, so deleting the note deletes
 * them. Derived from ids only, never from user input.
 */
const storageKeyFor = (noteId: string, attachmentId: string) =>
  `${noteFilesPrefix(noteId)}attachments/${attachmentId}`;

const expiresAt = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();

const toAttachment = (row: attachmentsRepo.AttachmentRow): Attachment => ({
  id: row.id,
  noteId: row.noteId,
  fileName: row.fileName,
  contentType: row.contentType,
  size: row.size,
  createdAt: row.createdAt.toISOString(),
});

/** Signs an upload URL for a new attachment of the owner's note. Nothing is recorded yet. */
export const createUpload = async (
  { db, storage }: AttachmentsDeps,
  { ownerId, noteId }: NoteRef,
  file: CreateUpload,
): Promise<UploadTicket> => {
  await assertNoteOwned(db, ownerId, noteId);
  const attachmentId = randomUUIDv7();
  const { url, headers } = await storage.presignUpload({
    key: storageKeyFor(noteId, attachmentId),
    contentType: file.contentType,
    size: file.size,
    expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
  });
  return {
    attachmentId,
    uploadUrl: url,
    method: "PUT",
    headers,
    expiresAt: expiresAt(UPLOAD_URL_TTL_SECONDS),
  };
};

/**
 * Records an upload the client finished. Size and content type come from storage
 * itself (they were fixed by the signed URL), so the client can't misreport them.
 */
export const confirmUpload = async (
  { db, storage }: AttachmentsDeps,
  { ownerId, noteId }: NoteRef,
  { attachmentId, fileName }: ConfirmUpload,
): Promise<Attachment> => {
  await assertNoteOwned(db, ownerId, noteId);
  const storageKey = storageKeyFor(noteId, attachmentId);
  const stored = await storage.head(storageKey);
  if (!stored) throw new ConflictError("The file has not been uploaded");

  const row = await attachmentsRepo.insert(db, {
    id: attachmentId,
    noteId,
    storageKey,
    fileName,
    contentType: stored.contentType,
    size: stored.size,
  });
  if (!row) throw new ConflictError("This upload has already been recorded");
  return toAttachment(row);
};

export const listAttachments = async (
  { db }: AttachmentsDeps,
  { ownerId, noteId }: NoteRef,
  { limit, cursor }: ListAttachmentsQuery,
): Promise<AttachmentPage> => {
  await assertNoteOwned(db, ownerId, noteId);
  // One extra row tells toPage whether another page exists.
  const rows = await attachmentsRepo.listByNote(db, noteId, { limit: limit + 1, cursor });
  const page = toPage(rows, limit, (row) => row.id);
  return { items: page.items.map(toAttachment), nextCursor: page.nextCursor };
};

/** A short-lived link that downloads the attachment under its original file name. */
export const createDownloadLink = async (
  { db, storage }: AttachmentsDeps,
  { ownerId, noteId }: NoteRef,
  attachmentId: string,
): Promise<DownloadLink> => {
  await assertNoteOwned(db, ownerId, noteId);
  const row = await attachmentsRepo.findByNote(db, noteId, attachmentId);
  if (!row) throw new NotFoundError("Attachment not found");
  const url = await storage.presignDownload({
    key: row.storageKey,
    fileName: row.fileName,
    contentType: row.contentType,
    expiresInSeconds: DOWNLOAD_URL_TTL_SECONDS,
  });
  return { url, expiresAt: expiresAt(DOWNLOAD_URL_TTL_SECONDS) };
};
