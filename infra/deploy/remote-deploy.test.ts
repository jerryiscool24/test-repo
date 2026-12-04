import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { createFakeTools, type FakeTools } from "./testing/fake-tools.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const remoteDeploy = join(here, "remote-deploy.sh");

const deployEnv = (tag: string) =>
  [
    "REGISTRY=123456789012.dkr.ecr.eu-west-1.amazonaws.com",
    `API_IMAGE=123456789012.dkr.ecr.eu-west-1.amazonaws.com/boilerplate/api:${tag}`,
    `WEB_IMAGE=123456789012.dkr.ecr.eu-west-1.amazonaws.com/boilerplate/web:${tag}`,
    `IMAGE_TAG=${tag}`,
    "APP_ENV=staging",
    "AWS_REGION=eu-west-1",
    "STACK_PREFIX=boilerplate",
    "TLS_DOMAIN=staging.example.com",
    "TLS_EMAIL=ops@example.com",
    "",
  ].join("\n");

let tools: FakeTools;
let bundle: string;
let appDir: string;

/** Lays out what the deploy command unpacks on the instance: the script, compose file and env. */
const prepareBundle = (tag: string, compose = "services: {}\n") => {
  writeFileSync(join(bundle, "deploy.env"), deployEnv(tag));
  writeFileSync(join(bundle, "compose.yaml"), compose);
};

const deploy = () =>
  tools.run("bash", [join(bundle, "remote-deploy.sh")], {
    APP_DIR: appDir,
    HEALTH_RETRIES: "2",
    HEALTH_INTERVAL: "0",
  });

beforeEach(() => {
  tools = createFakeTools();
  bundle = join(tools.dir, "bundle");
  appDir = join(tools.dir, "opt-app");
  mkdirSync(bundle);
  copyFileSync(remoteDeploy, join(bundle, "remote-deploy.sh"));
  prepareBundle("abc123");
  // CDK writes the bucket name and region to the environment's SSM path.
  tools.respond("aws", "S3_BUCKET", "boilerplate-staging-bucket83908e77\n");
  tools.respond("aws", "S3_REGION", "eu-west-1\n");
});

const dockerCalls = () => tools.calls().filter((call) => call.startsWith("docker "));

describe("remote deploy (runs on the instance through SSM Run Command)", () => {
  it("logs in to ECR, pulls, runs the migration, then starts the stack, in that order", () => {
    const result = deploy();

    expect(result.status, result.stderr).toBe(0);
    expect(tools.calls()).toContain("aws ecr get-login-password --region eu-west-1");
    expect(dockerCalls()).toEqual([
      "docker login --username AWS --password-stdin 123456789012.dkr.ecr.eu-west-1.amazonaws.com",
      "docker compose pull --quiet",
      "docker compose run --rm migrate",
      "docker compose up --detach --wait --wait-timeout 300 --remove-orphans",
      "docker image prune --all --force --filter until=240h",
    ]);
  });

  it("installs the compose file and env into the app directory", () => {
    prepareBundle("abc123", "name: boilerplate\n");

    expect(deploy().status).toBe(0);
    expect(readFileSync(join(appDir, "compose.yaml"), "utf8")).toBe("name: boilerplate\n");
    expect(readFileSync(join(appDir, ".env"), "utf8")).toContain("IMAGE_TAG=abc123");
    expect(readFileSync(join(appDir, "deploy-history"), "utf8")).toMatch(/Z abc123\n$/);
  });

  it("allows browser uploads to the environment's bucket in the CSP (bucket read from SSM)", () => {
    expect(deploy().status).toBe(0);
    expect(readFileSync(join(appDir, ".env"), "utf8")).toContain(
      "CSP_CONNECT_SRC=https://boilerplate-staging-bucket83908e77.s3.eu-west-1.amazonaws.com\n",
    );
  });

  it("fails before pulling when the bucket parameter is missing", () => {
    tools.failWhen("aws", "S3_BUCKET");

    const result = deploy();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("/boilerplate/staging/S3_BUCKET");
    expect(dockerCalls().some((call) => call.includes("pull"))).toBe(false);
  });

  it("stops before starting anything when the migration fails, keeping the running version's files", () => {
    expect(deploy().status).toBe(0);
    prepareBundle("def456");
    tools.failWhen("docker", "run --rm migrate");

    const result = deploy();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("migration failed");
    expect(dockerCalls().filter((call) => call.includes("compose up"))).toHaveLength(1);
    expect(readFileSync(join(appDir, ".env"), "utf8")).toContain("IMAGE_TAG=abc123");
  });

  it("brings the previous version back up when the new stack does not become healthy", () => {
    prepareBundle("abc123", "name: previous\n");
    expect(deploy().status).toBe(0);
    prepareBundle("def456", "name: next\n");
    tools.failWhen("docker", "compose up");

    const result = deploy();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("did not become healthy");
    expect(result.stdout).toContain("restarting abc123");
    expect(readFileSync(join(appDir, "compose.yaml"), "utf8")).toBe("name: previous\n");
    expect(readFileSync(join(appDir, ".env"), "utf8")).toContain("IMAGE_TAG=abc123");
    // First deploy, the failed rollout, then the previous version again.
    expect(dockerCalls().filter((call) => call.includes("compose up"))).toEqual([
      "docker compose up --detach --wait --wait-timeout 300 --remove-orphans",
      "docker compose up --detach --wait --wait-timeout 300 --remove-orphans",
      "docker compose up --detach --wait --wait-timeout 300 --remove-orphans",
    ]);
  });

  it("does not migrate when pulling the images fails", () => {
    tools.failWhen("docker", "compose pull");

    const result = deploy();

    expect(result.status).toBe(1);
    expect(dockerCalls().some((call) => call.includes("migrate"))).toBe(false);
  });

  it("fails when the health endpoint never answers", () => {
    tools.failWhen("curl", "/api/health");

    const result = deploy();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("did not answer after 2 attempts");
  });

  it("refuses an env file without the image references", () => {
    writeFileSync(join(bundle, "deploy.env"), "APP_ENV=staging\n");

    const result = deploy();

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("REGISTRY is not set");
    expect(dockerCalls()).toEqual([]);
  });
});
