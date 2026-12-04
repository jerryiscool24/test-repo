import { describe, expect, it } from "vitest";
import { loadApiEnv } from "@/env";

const base = {
  API_PORT: "3000",
  DATABASE_URL: "postgres://u:p@localhost:5432/db",
  APP_URL: "http://localhost:5173",
  BETTER_AUTH_SECRET: "a-local-secret-that-is-at-least-32-chars",
  MAIL_FROM: "Boilerplate <no-reply@example.com>",
  S3_BUCKET: "uploads",
};

describe("auth settings", () => {
  it("leaves Google sign-in off when its variables are unset or empty", () => {
    expect(loadApiEnv(base).google).toBeUndefined();
    expect(loadApiEnv({ ...base, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }).google).toBe(
      undefined,
    );
  });

  it("turns Google sign-in on when both variables are set", () => {
    const env = loadApiEnv({ ...base, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" });

    expect(env.google).toEqual({ clientId: "id", clientSecret: "secret" });
  });

  it("refuses half a Google configuration", () => {
    expect(() => loadApiEnv({ ...base, GOOGLE_CLIENT_ID: "id" })).toThrow(/GOOGLE_CLIENT_SECRET/);
  });

  it("requires a long BETTER_AUTH_SECRET", () => {
    expect(() => loadApiEnv({ ...base, BETTER_AUTH_SECRET: "short" })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
  });

  it("reads extra trusted origins as a comma-separated list", () => {
    const env = loadApiEnv({
      ...base,
      TRUSTED_ORIGINS: "https://a.example.com, https://b.example.com",
    });

    expect(env.TRUSTED_ORIGINS).toEqual(["https://a.example.com", "https://b.example.com"]);
    expect(loadApiEnv(base).TRUSTED_ORIGINS).toEqual([]);
  });
});

describe("mail settings", () => {
  it("defaults to SMTP on localhost:1025 (Mailpit)", () => {
    expect(loadApiEnv(base).mail).toEqual({
      transport: "smtp",
      from: base.MAIL_FROM,
      host: "localhost",
      port: 1025,
      secure: false,
    });
  });

  it("selects SES with MAIL_TRANSPORT=ses", () => {
    const env = loadApiEnv({
      ...base,
      MAIL_TRANSPORT: "ses",
      SES_REGION: "eu-west-1",
      SES_CONFIGURATION_SET: "boilerplate",
    });

    expect(env.mail).toEqual({
      transport: "ses",
      from: base.MAIL_FROM,
      region: "eu-west-1",
      configurationSet: "boilerplate",
    });
  });
});

describe("storage settings", () => {
  it("uses AWS S3 with the default credential chain when only bucket and region are set", () => {
    const env = loadApiEnv({ ...base, S3_REGION: "eu-west-1" });

    expect(env.storage).toEqual({ bucket: "uploads", region: "eu-west-1", forcePathStyle: false });
  });

  it("points at MinIO with an endpoint, path-style URLs and static credentials", () => {
    const env = loadApiEnv({
      ...base,
      S3_ENDPOINT: "http://minio:9000",
      S3_PUBLIC_ENDPOINT: "http://localhost:9000",
      S3_FORCE_PATH_STYLE: "true",
      S3_ACCESS_KEY_ID: "minioadmin",
      S3_SECRET_ACCESS_KEY: "minio-secret",
    });

    expect(env.storage).toEqual({
      bucket: "uploads",
      region: "us-east-1",
      endpoint: "http://minio:9000",
      publicEndpoint: "http://localhost:9000",
      forcePathStyle: true,
      credentials: { accessKeyId: "minioadmin", secretAccessKey: "minio-secret" },
    });
  });

  it("treats empty values as unset", () => {
    const env = loadApiEnv({
      ...base,
      S3_ENDPOINT: "",
      S3_PUBLIC_ENDPOINT: "",
      S3_ACCESS_KEY_ID: "",
      S3_SECRET_ACCESS_KEY: "",
    });

    expect(env.storage).toEqual({ bucket: "uploads", region: "us-east-1", forcePathStyle: false });
  });

  it("requires a bucket", () => {
    const { S3_BUCKET: _, ...withoutBucket } = base;

    expect(() => loadApiEnv(withoutBucket)).toThrow(/S3_BUCKET/);
  });

  it("refuses half a set of static credentials", () => {
    expect(() => loadApiEnv({ ...base, S3_ACCESS_KEY_ID: "key" })).toThrow(/S3_SECRET_ACCESS_KEY/);
  });
});
