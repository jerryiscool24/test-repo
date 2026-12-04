import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { startFakeSsm } from "@/testing/fake-ssm";

const apiRoot = fileURLToPath(new URL("..", import.meta.url));

// Each test starts the real server with tsx, which compiles it from source first. That
// takes about a second locally but several on a busy CI runner, so these tests wait for
// the child's own limit instead of Vitest's 5-second default.
const CHILD_TIMEOUT_MS = 20_000;
const testOptions = { timeout: CHILD_TIMEOUT_MS + 5_000 };

const startServer = (env: Record<string, string>) =>
  spawnSync(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd: apiRoot,
    env: { PATH: process.env.PATH ?? "", ...env },
    encoding: "utf8",
    timeout: CHILD_TIMEOUT_MS,
  });

// Async variant: the fake SSM server runs in this process, so the child must not block it.
const startServerAsync = (env: Record<string, string>) =>
  new Promise<{ status: number | null; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
      cwd: apiRoot,
      env: { PATH: process.env.PATH ?? "", ...env },
      timeout: CHILD_TIMEOUT_MS,
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("exit", (status) => resolve({ status, stderr }));
  });

const awsTestEnv = {
  AWS_ACCESS_KEY_ID: "test",
  AWS_SECRET_ACCESS_KEY: "test",
  AWS_REGION: "eu-west-1",
};

describe("api startup with SSM config", testOptions, () => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await close?.();
    close = undefined;
  });

  it("validates the values it loaded from the SSM path", async () => {
    const ssm = await startFakeSsm({
      parameters: [
        { name: "/app/staging/DATABASE_URL", value: "mysql://rds/app", type: "SecureString" },
      ],
    });
    close = ssm.close;

    const result = await startServerAsync({
      ...awsTestEnv,
      API_PORT: "3000",
      SSM_PARAMETER_PATH: "/app/staging",
      AWS_ENDPOINT_URL_SSM: ssm.url,
    });

    expect(ssm.requests).toHaveLength(1);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("DATABASE_URL: must be a postgres:// connection string");
  });

  it("exits with a readable error when SSM cannot be read", async () => {
    const ssm = await startFakeSsm({
      failWith: { status: 400, type: "AccessDeniedException", message: "not authorized" },
    });
    close = ssm.close;

    const result = await startServerAsync({
      ...awsTestEnv,
      API_PORT: "3000",
      SSM_PARAMETER_PATH: "/app/staging",
      AWS_ENDPOINT_URL_SSM: ssm.url,
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Could not load config from SSM path /app/staging");
  });
});

describe("api startup", testOptions, () => {
  it("exits with a readable error naming each missing variable", () => {
    const result = startServer({ NODE_ENV: "development" });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Invalid environment variables");
    expect(result.stderr).toContain("API_PORT");
    expect(result.stderr).toContain("DATABASE_URL");
  });

  it("rejects a DATABASE_URL that is not a postgres connection string", () => {
    const result = startServer({
      NODE_ENV: "development",
      API_PORT: "3000",
      DATABASE_URL: "mysql://user:pass@localhost:3306/app",
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("DATABASE_URL: must be a postgres:// connection string");
  });

  it("exits with a readable error when a value is invalid", () => {
    const result = startServer({ NODE_ENV: "development", API_PORT: "not-a-port" });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("API_PORT");
  });
});
