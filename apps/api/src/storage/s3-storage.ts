import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Storage } from "@/storage/storage";

export type S3StorageConfig = {
  bucket: string;
  region: string;
  /** S3 API endpoint the API calls, e.g. http://minio:9000. Unset = AWS S3. */
  endpoint?: string;
  /**
   * Endpoint written into presigned URLs, i.e. how the BROWSER reaches storage, when it
   * differs from `endpoint` (Compose: the API reaches minio:9000, the browser localhost).
   */
  publicEndpoint?: string;
  /** Bucket in the path instead of the host name. MinIO needs it. */
  forcePathStyle: boolean;
  /** Static credentials (MinIO). Unset = AWS SDK default chain (instance role in AWS). */
  credentials?: { accessKeyId: string; secretAccessKey: string };
};

const createClient = (config: S3StorageConfig, endpoint: string | undefined) =>
  new S3Client({
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    // Checksums only where S3 requires them: a presigned PUT carrying SDK-computed
    // checksum headers would reject the browser's upload.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    ...(endpoint ? { endpoint } : {}),
    ...(config.credentials ? { credentials: config.credentials } : {}),
  });

/** RFC 6266 attachment disposition that keeps non-ASCII file names intact. */
const attachmentDisposition = (fileName: string) => {
  const fallback = fileName.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
};

const isNotFound = (error: unknown) =>
  error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404;

/** Storage over the S3 API: AWS S3 or any compatible service (MinIO). */
export const createS3Storage = (config: S3StorageConfig): Storage => {
  const client = createClient(config, config.endpoint);
  // Presigning is offline (no request), so it may sign for a host only the browser can reach.
  const presignClient = config.publicEndpoint
    ? createClient(config, config.publicEndpoint)
    : client;

  return {
    presignUpload: async ({ key, contentType, size, expiresInSeconds }) => {
      const command = new PutObjectCommand({
        Bucket: config.bucket,
        Key: key,
        ContentType: contentType,
        ContentLength: size,
      });
      const url = await getSignedUrl(presignClient, command, {
        expiresIn: expiresInSeconds,
        // Signed, so the upload must be exactly this type and size.
        signableHeaders: new Set(["content-type", "content-length"]),
      });
      // Content-Length is set by the browser from the body; it can't be set by hand.
      return { url, headers: { "content-type": contentType } };
    },

    presignDownload: ({ key, fileName, contentType, expiresInSeconds }) =>
      getSignedUrl(
        presignClient,
        new GetObjectCommand({
          Bucket: config.bucket,
          Key: key,
          ResponseContentType: contentType,
          ResponseContentDisposition: attachmentDisposition(fileName),
        }),
        { expiresIn: expiresInSeconds },
      ),

    head: async (key) => {
      try {
        const object = await client.send(
          new HeadObjectCommand({ Bucket: config.bucket, Key: key }),
        );
        return {
          size: object.ContentLength ?? 0,
          contentType: object.ContentType ?? "application/octet-stream",
        };
      } catch (error) {
        if (isNotFound(error)) return undefined;
        throw error;
      }
    },

    deletePrefix: async (prefix) => {
      // A listing page holds at most 1000 keys, the most one DeleteObjects call takes.
      let continuationToken: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({
            Bucket: config.bucket,
            Prefix: prefix,
            ContinuationToken: continuationToken,
          }),
        );
        const keys = (page.Contents ?? []).flatMap(({ Key }) => (Key ? [{ Key }] : []));
        if (keys.length > 0) {
          const result = await client.send(
            new DeleteObjectsCommand({
              Bucket: config.bucket,
              Delete: { Objects: keys, Quiet: true },
            }),
          );
          const [failed] = result.Errors ?? [];
          if (failed) throw new Error(`could not delete ${failed.Key}: ${failed.Code}`);
        }
        continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (continuationToken);
    },
  };
};
