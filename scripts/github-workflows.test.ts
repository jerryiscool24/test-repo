import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

// Guards for the CI/CD contract that can't run locally (GitHub Actions, AWS). They check the
// workflow files for the properties the deploy pipeline promises, not their wording.

type Step = { uses?: string; run?: string; with?: Record<string, unknown>; name?: string };
type Job = {
  needs?: string | string[];
  uses?: string;
  with?: Record<string, unknown>;
  secrets?: unknown;
  environment?: unknown;
  permissions?: Record<string, string>;
  steps?: Step[];
  strategy?: { matrix?: Record<string, unknown> };
  if?: string;
};
type Workflow = { on: Record<string, unknown>; jobs: Record<string, Job> };

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(`${repoRoot}${path}`, "utf8");
const workflowFiles = readdirSync(`${repoRoot}.github/workflows`).filter((name) =>
  name.endsWith(".yml"),
);
const workflow = (name: string) => parse(read(`.github/workflows/${name}`)) as Workflow;
const allSteps = (wf: Workflow) => Object.values(wf.jobs).flatMap((job) => job.steps ?? []);
const needs = (job: Job | undefined) => [job?.needs ?? []].flat();

describe("AWS access is OIDC role assumption only", () => {
  it.each(workflowFiles)("%s stores and passes no AWS keys", (name) => {
    expect(read(`.github/workflows/${name}`)).not.toMatch(
      /aws-access-key-id|aws-secret-access-key|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY/,
    );
  });

  it("every AWS sign-in assumes the deploy role with the job's OIDC token", () => {
    const signIns = workflowFiles.flatMap((name) =>
      Object.values(workflow(name).jobs).flatMap((job) =>
        (job.steps ?? [])
          .filter((step) => step.uses?.startsWith("aws-actions/configure-aws-credentials@"))
          .map((step) => ({ job, step })),
      ),
    );
    expect(signIns.length).toBeGreaterThan(0);
    for (const { job, step } of signIns) {
      expect(step.with?.["role-to-assume"]).toBeTruthy();
      expect(job.permissions?.["id-token"]).toBe("write");
    }
  });
});

describe("main workflow", () => {
  const main = workflow("main.yml");
  const jobs = Object.entries(main.jobs);
  const jobCalling = (path: string) => jobs.filter(([, job]) => job.uses === path);

  it("runs on pushes to main", () => {
    expect(main.on).toMatchObject({ push: { branches: ["main"] } });
  });

  it("runs all PR checks (the reusable CI workflow) before building images", () => {
    const [checks] = jobCalling("./.github/workflows/ci.yml");
    expect(checks).toBeDefined();
    const build = main.jobs.images;
    expect(needs(build)).toContain(checks?.[0]);
    expect(workflow("ci.yml").on).toHaveProperty("workflow_call");
  });

  it("runs the end-to-end suite (the reusable E2E workflow) before building images", () => {
    const [e2e] = jobCalling("./.github/workflows/e2e.yml");
    expect(e2e).toBeDefined();
    expect(needs(main.jobs.images)).toContain(e2e?.[0]);
    expect(workflow("e2e.yml").on).toHaveProperty("workflow_call");
  });

  it("builds arm64 api and web images, pushed to ECR and tagged with the git SHA", () => {
    const build = main.jobs.images;
    expect(build?.strategy?.matrix).toMatchObject({ image: ["api", "web"] });
    const buildCommand = (build?.steps ?? []).map((step) => step.run ?? "").join("\n");
    expect(buildCommand).toContain("--platform linux/arm64");
    expect(buildCommand).toContain("--push");
    expect(buildCommand).toMatch(/:\$\{?IMAGE_TAG\}?/);
    expect(JSON.stringify(build)).toContain("github.sha");
  });

  it("deploys staging, then promotes the same tag to production without rebuilding", () => {
    const deploys = jobCalling("./.github/workflows/deploy.yml");
    const staging = deploys.find(([, job]) => job.with?.environment === "staging");
    const production = deploys.find(([, job]) => job.with?.environment === "production");
    expect(staging).toBeDefined();
    expect(production).toBeDefined();
    expect(needs(staging?.[1])).toContain("images");
    expect(needs(production?.[1])).toContain(staging?.[0]);
    expect(production?.[1].with?.["image-tag"]).toBe(staging?.[1].with?.["image-tag"]);
    // Only the images job builds anything.
    const builders = jobs.filter(([, job]) => JSON.stringify(job).includes("docker buildx build"));
    expect(builders.map(([id]) => id)).toEqual(["images"]);
  });
});

describe("deploy workflow (reused by main, and run by hand for rollbacks)", () => {
  const deploy = workflow("deploy.yml");
  const job = Object.values(deploy.jobs)[0];

  it("runs in the target GitHub Environment, so production waits for its required reviewers", () => {
    expect(Object.keys(deploy.jobs)).toHaveLength(1);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a GitHub Actions expression
    expect(job?.environment).toMatchObject({ name: "${{ inputs.environment }}" });
  });

  it("can be started by hand with an environment and an existing image tag", () => {
    expect(deploy.on).toHaveProperty("workflow_call");
    expect(deploy.on).toMatchObject({
      workflow_dispatch: {
        inputs: {
          environment: { type: "choice", options: ["staging", "production"] },
          "image-tag": { required: true },
        },
      },
    });
  });

  it("deploys through the SSM deploy script, never by building", () => {
    const commands = (job?.steps ?? []).map((step) => step.run ?? "").join("\n");
    expect(commands).toContain("infra/deploy/deploy.sh");
    expect(commands).not.toContain("docker build");
  });
});

describe("other workflows", () => {
  it("CI synthesizes the CDK app (snapshot tests run with the infra workspace's tests)", () => {
    const commands = allSteps(workflow("ci.yml"))
      .map((step) => step.run ?? "")
      .join("\n");
    expect(commands).toMatch(/turbo run synth/);
  });

  it("release-please opens release PRs and GitHub Releases from the repo's config", () => {
    const release = workflow("release-please.yml");
    expect(release.on).toMatchObject({ push: { branches: ["main"] } });
    const step = allSteps(release).find((s) =>
      s.uses?.startsWith("googleapis/release-please-action@"),
    );
    expect(step?.with).toMatchObject({
      "config-file": "release-please-config.json",
      "manifest-file": ".release-please-manifest.json",
    });
  });

  it.each(workflowFiles)("%s pins third-party actions to a commit SHA", (name) => {
    const external = allSteps(workflow(name))
      .map((step) => step.uses)
      .filter((uses): uses is string => uses !== undefined && !uses.startsWith("./"));
    for (const uses of external) {
      expect(uses).toMatch(/@[0-9a-f]{40}$/);
    }
  });
});

describe("production containers", () => {
  it("log to CloudWatch through the awslogs driver", () => {
    const compose = parse(read("infra/compose.production.yaml"), { merge: true }) as {
      services: Record<string, { logging?: { driver?: string } }>;
    };
    for (const [name, service] of Object.entries(compose.services)) {
      expect(service.logging?.driver, name).toBe("awslogs");
    }
  });
});
// template:start

describe("template smoke test", () => {
  const template = workflow("template.yml");
  const [smoke] = Object.values(template.jobs);
  const commands = (smoke?.steps ?? []).map((step) => step.run ?? "").join("\n");

  it("runs on every PR", () => {
    expect(template.on).toHaveProperty("pull_request");
  });

  it("initializes a copy of the repository with and without the example feature", () => {
    expect(commands).toContain("git -C template archive");
    expect(commands).toContain("scripts/init/init.ts");
    expect(smoke?.strategy?.matrix).toMatchObject({
      include: [{ "init-args": "" }, { "init-args": "--no-example" }],
    });
  });

  it("installs, lints, typechecks, tests and builds the result, including the Docker images", () => {
    for (const command of [
      "pnpm install --frozen-lockfile",
      "pnpm lint",
      "pnpm typecheck",
      "pnpm test",
      "pnpm test:integration",
      "pnpm build",
      "docker build --file docker/api.Dockerfile",
      "docker build --file docker/web.Dockerfile",
    ]) {
      expect(commands).toContain(command);
    }
  });
});
// template:end
