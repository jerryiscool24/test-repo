// Turns a copy of the template into a new project: `pnpm init:project <name> [--no-example]`.
// Uses only Node built-ins, so it runs right after "Use this template", before `pnpm install`.
// After rewriting the files it installs dependencies and lets Biome re-sort the imports the new
// scope moved. It deletes itself (and the template's own smoke-test workflow) when it finishes.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  initProject,
  nameProblem,
  repoFromRemoteUrl,
  repoPattern,
  templateRepo,
} from "./project.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

const usage = `Usage: pnpm init:project <name> [--no-example] [--repo <owner>/<repo>] [--skip-install]

  <name>          project name: lowercase letters, digits and hyphens (e.g. acme-app).
                  Becomes the package scope (@<name>/api), the Compose project, the ECR
                  repositories (<name>/api), the CDK stack prefix and the README title.
  --no-example    remove the example feature (notes and attachments), keep auth
  --repo          GitHub repository allowed to deploy (default: the origin remote)
  --skip-install  only rewrite files: no pnpm install, no Biome fixes`;

const fail = (message: string): never => {
  process.stderr.write(`${message}\n\n${usage}\n`);
  process.exit(1);
};

const parse = () => {
  try {
    return parseArgs({
      args: process.argv.slice(2),
      options: {
        "no-example": { type: "boolean" },
        repo: { type: "string" },
        "skip-install": { type: "boolean" },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
};

const originRepo = (): string | null => {
  try {
    const url = execFileSync("git", ["remote", "get-url", "origin"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return repoFromRemoteUrl(url);
  } catch {
    return null;
  }
};

const { values, positionals } = parse();
const [name, ...extra] = positionals;
if (!name) fail("Missing the project name.");
if (extra.length > 0) fail(`Unexpected arguments: ${extra.join(" ")}`);
const problem = nameProblem(name ?? "");
if (problem) fail(`Invalid project name: ${problem}.`);
const projectName = name ?? "";

if (values.repo !== undefined && !repoPattern.test(values.repo)) {
  fail(`--repo must look like owner/name, got "${values.repo}".`);
}
const detected = values.repo ?? originRepo();
const repo = detected ?? `${templateRepo.split("/")[0]}/${projectName}`;
const removeExample = values["no-example"] === true;

const { changedFiles } = initProject(root, { name: projectName, repo, removeExample });

// The new scope sorts differently from @boilerplate, so Biome reorders the imports it moved.
const changedCode = changedFiles.filter((file) => /\.tsx?$/.test(file));
const biomeFix = ["exec", "biome", "check", "--write", "--files-ignore-unknown=true"];
const skipInstall = values["skip-install"] === true;
let installed = false;
if (!skipInstall) {
  try {
    execFileSync("pnpm", ["install"], { cwd: root, stdio: "inherit" });
    execFileSync("pnpm", [...biomeFix, ...changedCode], { cwd: root, stdio: "inherit" });
    installed = true;
  } catch {
    process.stdout.write(
      "\n! pnpm install or the Biome fixes failed; run them yourself (below).\n",
    );
  }
}

const lines = [
  `Initialized ${projectName} (${repo})${removeExample ? " without the example feature" : ""}.`,
  "",
  ...(detected
    ? []
    : [
        `! No --repo given and no GitHub origin remote found: assumed ${repo}. Fix githubRepo in`,
        "  infra/cdk/cdk.json and the repository in CLAUDE.md if that's wrong.",
        "",
      ]),
  "Next:",
  ...(!installed
    ? [
        `  pnpm install && pnpm ${biomeFix.join(" ")} apps packages e2e infra/cdk infra/deploy scripts`,
      ]
    : []),
  "  cp .env.example .env && docker compose up",
  `  git add -A && git commit -m "chore: initialize ${projectName} from the template"`,
  "",
  "One-time setup for the project:",
  "",
  "1. Turborepo remote cache (docs/ci.md, 'One-time setup for a new project')",
  "   - Create or pick the Vercel team for the cache and note its slug",
  `   - Add an OIDC policy for the Turborepo CLI on that team, for the repository ${repo}`,
  '   - gh variable set TURBO_TEAM --body "<team slug>"',
  "   - openssl rand -hex 32 | tee /dev/stderr | gh secret set TURBO_REMOTE_CACHE_SIGNATURE_KEY",
  "     (share the key with the team through the password manager)",
  "",
  "2. AWS (infra/README.md, 'First deploy')",
  "   - Review region, alarmEmail, sesDomain and the environment domains in infra/cdk/cdk.json",
  `   - pnpm --filter @${projectName}/infra cdk bootstrap   (once per account and region)`,
  `   - pnpm --filter @${projectName}/infra cdk deploy --all, then set the SSM secrets it lists`,
  "",
  "3. GitHub (docs/deploy.md, 'One-time setup')",
  "   - GitHub Environments named staging and production (production: required reviewers)",
  "   - Repository variables AWS_DEPLOY_ROLE_ARN and TLS_EMAIL",
  "   - Protect main (PR required, CI green, one approval, squash merges)",
  "   - Put the project's owners in .github/CODEOWNERS",
];
process.stdout.write(`${lines.join("\n")}\n`);
