/** What a stored object looks like from the outside. */
export type StoredObject = {
  size: number;
  contentType: string;
};

/**
 * Object storage for user files. Bytes never pass through the API: it hands out
 * short-lived presigned URLs and the browser talks to the storage service directly.
 * The one adapter (s3-storage.ts) speaks the S3 API, so the same code runs against
 * MinIO locally and AWS S3 in deployed environments; only env differs.
 */
export type Storage = {
  /**
   * A URL the client can PUT exactly one file of `contentType` and `size` bytes to,
   * before `expiresInSeconds`. The client must send the returned `headers`.
   */
  presignUpload: (input: {
    key: string;
    contentType: string;
    size: number;
    expiresInSeconds: number;
  }) => Promise<{ url: string; headers: Record<string, string> }>;
  /** A URL that downloads the object as `fileName`, valid for `expiresInSeconds`. */
  presignDownload: (input: {
    key: string;
    fileName: string;
    contentType: string;
    expiresInSeconds: number;
  }) => Promise<string>;
  /** The object's metadata, or undefined when nothing is stored under `key`. */
  head: (key: string) => Promise<StoredObject | undefined>;
  /** Deletes every object whose key starts with `prefix`. Nothing stored is not an error. */
  deletePrefix: (prefix: string) => Promise<void>;
};
