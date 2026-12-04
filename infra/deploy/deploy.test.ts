import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { createFakeTools, type FakeTools } from "./testing/fake-tools.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const deployScript = join(here, "deploy.sh");
const registry = "123456789012.dkr.ecr.eu-west-1.amazonaws.com";

let tools: FakeTools;

/** A deployed AWS account as the deploy role sees it (values from infra/cdk/cdk.json). */
const fakeAccount = () => {
  tools.respond("aws", "sts get-caller-identity", "123456789012\n");
  tools.respond("aws", "ecr batch-get-image", "1\n");
  tools.respond("aws", "ec2 describe-instances", "i-0123456789abcdef0\n");
  tools.respond("aws", "ssm send-command", "command-1\n");
  tools.respond("aws", "--query Status", "Success\n");
  tools.respond("aws", "--query StandardOutputContent", "deploy: staging is running abc123\n");
  tools.respond("aws", "--query StandardErrorContent", "\n");
  // Read by the remote script on the instance (end-to-end test).
  tools.respond("aws", "S3_BUCKET", "boilerplate-staging-bucket\n");
  tools.respond("aws", "S3_REGION", "eu-west-1\n");
};

const deploy = (environment: string, tag: string) =>
  tools.run("bash", [deployScript, environment, tag], {
    TLS_EMAIL: "ops@example.com",
    POLL_INTERVAL: "0",
  });

/** The `commands` the deploy sent through SSM Run Command. */
const sentCommands = (): string[] => {
  const parameters = JSON.parse(tools.captured("parameters.json")) as { commands: string[] };
  return parameters.commands;
};

beforeEach(() => {
  tools = createFakeTools();
  fakeAccount();
});

describe("deploy (runs in GitHub Actions with the OIDC deploy role)", () => {
  it("sends one Run Command to the environment's instance and reports its output", () => {
    const result = deploy("staging", "abc123");

    expect(result.status, result.stderr).toBe(0);
    expect(tools.calls()).toContainEqual(
      expect.stringMatching(
        /^aws ec2 describe-instances --region eu-west-1 --filters Name=tag:Project,Values=boilerplate Name=tag:Environment,Values=staging Name=instance-state-name,Values=running /,
      ),
    );
    const sends = tools.calls().filter((call) => call.startsWith("aws ssm send-command"));
    expect(sends).toHaveLength(1);
    expect(sends[0]).toContain("--document-name AWS-RunShellScript");
    expect(sends[0]).toContain("--instance-ids i-0123456789abcdef0");
    expect(result.stdout).toContain("deploy: staging is running abc123");
  });

  it("delivers a command that runs the migrate-then-start deploy on the instance with this release's images", () => {
    expect(deploy("staging", "abc123").status).toBe(0);
    const appDir = join(tools.dir, "instance-app");

    const onInstance = tools.run("sh", ["-c", sentCommands().join("\n")], {
      APP_DIR: appDir,
      HEALTH_INTERVAL: "0",
    });

    expect(onInstance.status, onInstance.stderr).toBe(0);
    const env = readFileSync(join(appDir, ".env"), "utf8");
    expect(env).toContain(`API_IMAGE=${registry}/boilerplate/api:abc123\n`);
    expect(env).toContain(`WEB_IMAGE=${registry}/boilerplate/web:abc123\n`);
    expect(env).toContain("APP_ENV=staging\n");
    expect(env).toContain("TLS_DOMAIN=staging.example.com\n");
    expect(env).toContain("TLS_EMAIL=ops@example.com\n");
    const compose = readFileSync(join(appDir, "compose.yaml"), "utf8");
    expect(compose).toBe(readFileSync(join(here, "..", "compose.production.yaml"), "utf8"));
    expect(tools.calls()).toContain("docker compose run --rm migrate");
  });

  it("keeps the Run Command well under the SendCommand parameter size limit", () => {
    expect(deploy("production", "abc123").status).toBe(0);

    expect(sentCommands().join("\n").length).toBeLessThan(24_000);
  });

  it("refuses to deploy a tag whose images are not in ECR", () => {
    tools.failWhen("aws", "repository-name boilerplate/web");

    const result = deploy("staging", "abc123");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("boilerplate/web:abc123 is not in ECR");
    expect(tools.calls().some((call) => call.startsWith("aws ssm send-command"))).toBe(false);
  });

  it("fails when the environment has no running instance", () => {
    tools = createFakeTools();
    tools.respond("aws", "ec2 describe-instances", "\n");
    fakeAccount();

    const result = deploy("staging", "abc123");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("expected one running instance");
  });

  it("fails when the command fails on the instance, and shows its error output", () => {
    tools = createFakeTools();
    tools.respond("aws", "--query Status", "Failed\n");
    tools.respond("aws", "--query StandardErrorContent", "deploy: migration failed\n");
    fakeAccount();

    const result = deploy("staging", "abc123");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("deploy: migration failed");
    expect(result.stderr).toContain("Failed");
  });

  it("only deploys to staging or production", () => {
    const result = deploy("qa", "abc123");

    expect(result.status).toBe(2);
    expect(tools.calls()).toEqual([]);
  });
});
