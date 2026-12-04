import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BucketAlreadyOwnedByYou, CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { createS3Storage, type S3StorageConfig } from "@/storage/s3-storage";

const rootEnvFile = fileURLToPath(new URL("../../../../.env", import.meta.url));

/** Bucket the integration tests use, created on demand by `ensureTestBucket`. */
export const TEST_BUCKET = "integration-tests";

/**
 * Integration tests that touch storage use a real S3-compatible server: MinIO locally
 * (`docker compose up -d minio`) and in CI. S3_ENDPOINT, S3_ACCESS_KEY_ID and
 * S3_SECRET_ACCESS_KEY come from the environment or the root .env.
 */
export const testStorageConfig = (): S3StorageConfig => {
  if (process.env.S3_ENDPOINT === undefined && existsSync(rootEnvFile)) {
    process.loadEnvFile(rootEnvFile);
  }
  const { S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
  return {
    bucket: TEST_BUCKET,
    region: "us-east-1",
    forcePathStyle: true,
    ...(S3_ENDPOINT ? { endpoint: S3_ENDPOINT } : {}),
    ...(S3_ACCESS_KEY_ID && S3_SECRET_ACCESS_KEY
      ? { credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY } }
      : {}),
  };
};

/** The app's default storage in tests. Building it makes no request. */
export const createTestStorage = () => createS3Storage(testStorageConfig());

/** Creates the test bucket if it doesn't exist. Call in `beforeAll` of storage tests. */
export const ensureTestBucket = async () => {
  const config = testStorageConfig();
  if (!config.endpoint) {
    throw new Error("Storage integration tests need S3_ENDPOINT (MinIO), e.g. in the root .env");
  }
  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: true,
    ...(config.credentials ? { credentials: config.credentials } : {}),
  });
  try {
    await client.send(new CreateBucketCommand({ Bucket: TEST_BUCKET }));
  } catch (error) {
    if (!(error instanceof BucketAlreadyOwnedByYou)) throw error;
  } finally {
    client.destroy();
  }
};
