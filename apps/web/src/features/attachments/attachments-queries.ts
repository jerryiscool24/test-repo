import { confirmUploadSchema, createUploadSchema } from "@boilerplate/shared/attachments";
import {
  infiniteQueryOptions,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { parseResponse } from "hono/client";
import { z } from "zod";
import { apiClient } from "@/lib/api-client";

// Attachment requests. Files go straight between the browser and storage (MinIO
// locally, S3 in AWS): the API only signs URLs and records finished uploads.

export const attachmentsKeys = {
  all: ["attachments"] as const,
  list: (noteId: string) => [...attachmentsKeys.all, "list", noteId] as const,
};

const PAGE_SIZE = 10;

/** The note's attachments route in the RPC client, with its path param filled in. */
const noteAttachmentsRoute = (noteId: string) => ({
  route: apiClient.api.notes[":noteId"].attachments,
  param: { noteId },
});

/** GET /api/notes/:noteId/attachments, one page at a time ("load more"). */
export const attachmentsQueryOptions = (noteId: string) =>
  infiniteQueryOptions({
    queryKey: attachmentsKeys.list(noteId),
    queryFn: ({ pageParam, signal }) => {
      const { route, param } = noteAttachmentsRoute(noteId);
      return parseResponse(
        route.$get(
          {
            param,
            query: { limit: String(PAGE_SIZE), ...(pageParam ? { cursor: pageParam } : {}) },
          },
          { init: { signal } },
        ),
      );
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

export const useAttachments = (noteId: string) => useInfiniteQuery(attachmentsQueryOptions(noteId));

/** Asks for a signed URL, PUTs the file to storage, then confirms so the API records it. */
const uploadFile = async (noteId: string, file: File) => {
  // Check the shared rules (size limit, file name) before anything is sent.
  const fileName = confirmUploadSchema.shape.fileName.safeParse(file.name);
  const upload = createUploadSchema.safeParse({ contentType: file.type, size: file.size });
  if (!fileName.success) throw new Error(fileName.error.issues[0]?.message);
  if (!upload.success) {
    const messages = Object.values(z.flattenError(upload.error).fieldErrors).flat();
    throw new Error(messages[0] ?? "This file can't be attached");
  }

  const { route, param } = noteAttachmentsRoute(noteId);
  const ticket = await parseResponse(route.uploads.$post({ param, json: upload.data }));
  const stored = await fetch(ticket.uploadUrl, {
    method: ticket.method,
    headers: ticket.headers,
    body: file,
  });
  if (!stored.ok) throw new Error(`Upload failed (storage answered ${stored.status})`);

  return parseResponse(
    route.$post({
      param,
      json: { attachmentId: ticket.attachmentId, fileName: fileName.data },
    }),
  );
};

export const useUploadAttachment = (noteId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => uploadFile(noteId, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: attachmentsKeys.list(noteId) }),
  });
};

/** Fetches a short-lived download link and opens it; storage sends the file as a download. */
export const useDownloadAttachment = (noteId: string) =>
  useMutation({
    mutationFn: async (attachmentId: string) => {
      const { route, param } = noteAttachmentsRoute(noteId);
      const link = await parseResponse(
        route[":attachmentId"].download.$get({ param: { ...param, attachmentId } }),
      );
      window.location.assign(link.url);
    },
  });
