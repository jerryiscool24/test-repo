import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RuntimeEnvError, resolveRuntimeEnv } from "@/config/runtime-env";
import { type FakeParameter, startFakeSsm } from "@/testing/fake-ssm";

type FakeSsm = Awaited<ReturnType<typeof startFakeSsm>>;

describe("resolveRuntimeEnv", () => {
  let ssm: FakeSsm | undefined;

  beforeEach(() => {
    // The AWS SDK reads credentials from the process env; the fake server ignores them.
    vi.stubEnv("AWS_ACCESS_KEY_ID", "test");
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "test");
    vi.stubEnv("AWS_SESSION_TOKEN", "");
    vi.stubEnv("AWS_PROFILE", "");
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await ssm?.close();
    ssm = undefined;
  });

  const withSsm = async (parameters: FakeParameter[], pageSize?: number) => {
    ssm = await startFakeSsm({ parameters, ...(pageSize ? { pageSize } : {}) });
    return {
      SSM_PARAMETER_PATH: "/boilerplate/staging",
      AWS_REGION: "eu-west-1",
      AWS_ENDPOINT_URL_SSM: ssm.url,
    };
  };

  it("returns the env unchanged when no SSM path is configured", async () => {
    const source = { API_PORT: "3000", DATABASE_URL: "postgres://local/app" };

    await expect(resolveRuntimeEnv(source)).resolves.toEqual(source);
  });

  it("adds every parameter under the path, named by its last segment and decrypted", async () => {
    const ssmEnv = await withSsm(
      [
        {
          name: "/boilerplate/staging/DATABASE_URL",
          value: "postgres://rds/app",
          type: "SecureString",
        },
        { name: "/boilerplate/staging/S3_BUCKET", value: "boilerplate-staging" },
        { name: "/boilerplate/staging/APP_URL", value: "https://staging.example.com" },
        { name: "/boilerplate/production/DATABASE_URL", value: "postgres://prod/app" },
      ],
      2,
    );

    const env = await resolveRuntimeEnv({ API_PORT: "3000", ...ssmEnv });

    expect(env).toMatchObject({
      API_PORT: "3000",
      DATABASE_URL: "postgres://rds/app",
      S3_BUCKET: "boilerplate-staging",
      APP_URL: "https://staging.example.com",
    });
    // Two pages of two parameters, both requested with decryption.
    expect(ssm?.requests).toHaveLength(2);
    expect(ssm?.requests.every((request) => request.body.WithDecryption === true)).toBe(true);
  });

  it("keeps values already set in the env over SSM values", async () => {
    const ssmEnv = await withSsm([
      { name: "/boilerplate/staging/LOG_LEVEL", value: "info" },
      { name: "/boilerplate/staging/DATABASE_URL", value: "postgres://rds/app" },
    ]);

    const env = await resolveRuntimeEnv({ LOG_LEVEL: "debug", ...ssmEnv });

    expect(env.LOG_LEVEL).toBe("debug");
    expect(env.DATABASE_URL).toBe("postgres://rds/app");
  });

  it("fails with a readable error naming the path when SSM refuses", async () => {
    ssm = await startFakeSsm({
      failWith: { status: 400, type: "AccessDeniedException", message: "not authorized" },
    });

    const result = resolveRuntimeEnv({
      SSM_PARAMETER_PATH: "/boilerplate/staging",
      AWS_REGION: "eu-west-1",
      AWS_ENDPOINT_URL_SSM: ssm.url,
    });

    await expect(result).rejects.toThrow(RuntimeEnvError);
    await expect(result).rejects.toThrow(
      /Could not load config from SSM path \/boilerplate\/staging: .*not authorized/,
    );
  });

  it("requires a region when SSM is enabled", async () => {
    await expect(resolveRuntimeEnv({ SSM_PARAMETER_PATH: "/boilerplate/staging" })).rejects.toThrow(
      /AWS_REGION/,
    );
  });
});
