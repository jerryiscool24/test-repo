import { ATTACHMENT_MAX_BYTES } from "@boilerplate/shared/attachments";
import { type ChangeEvent, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  useAttachments,
  useDownloadAttachment,
  useUploadAttachment,
} from "@/features/attachments/attachments-queries";
import { apiErrorMessage } from "@/lib/api-error";

const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

/** A note's files: the list with download buttons, and an attach button. */
export const NoteAttachments = ({ noteId }: { noteId: string }) => {
  const attachments = useAttachments(noteId);
  const upload = useUploadAttachment(noteId);
  const download = useDownloadAttachment(noteId);
  const fileInput = useRef<HTMLInputElement>(null);

  const onFileChosen = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset so choosing the same file again fires another change.
    event.target.value = "";
    if (!file) return;
    upload.mutate(file, {
      onSuccess: (attachment) => toast.success(`Attached ${attachment.fileName}`),
      onError: (error) => toast.error(apiErrorMessage(error)),
    });
  };

  const items = attachments.data?.pages.flatMap((page) => page.items) ?? [];

  const onDownload = (attachmentId: string) =>
    download.mutate(attachmentId, { onError: (error) => toast.error(apiErrorMessage(error)) });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Attachments</CardTitle>
        <CardDescription>Files up to {formatSize(ATTACHMENT_MAX_BYTES)}.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {attachments.isPending ? (
          <p className="text-muted-foreground">Loading attachments…</p>
        ) : attachments.isError ? (
          <p className="text-destructive">{apiErrorMessage(attachments.error)}</p>
        ) : items.length === 0 ? (
          <p className="text-muted-foreground italic">No attachments yet.</p>
        ) : (
          <ul className="flex flex-col divide-y" data-testid="attachments-list">
            {items.map((attachment) => (
              <li key={attachment.id} className="flex items-center justify-between gap-4 py-2">
                <div className="min-w-0">
                  <p className="truncate font-medium">{attachment.fileName}</p>
                  <p className="text-muted-foreground text-sm">{formatSize(attachment.size)}</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={download.isPending && download.variables === attachment.id}
                  onClick={() => onDownload(attachment.id)}
                >
                  Download
                </Button>
              </li>
            ))}
          </ul>
        )}
        {attachments.hasNextPage && (
          <Button
            variant="outline"
            className="self-start"
            disabled={attachments.isFetchingNextPage}
            onClick={() => attachments.fetchNextPage()}
          >
            {attachments.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        )}
        <div>
          <input
            ref={fileInput}
            type="file"
            className="sr-only"
            aria-label="Choose a file to attach"
            onChange={onFileChosen}
          />
          <Button disabled={upload.isPending} onClick={() => fileInput.current?.click()}>
            {upload.isPending ? "Uploading…" : "Attach a file"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
