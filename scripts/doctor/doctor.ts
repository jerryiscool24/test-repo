// Diagnoses common local setup problems. Uses only Node built-ins so it runs before
// `pnpm install`. Run with `pnpm run doctor` (plain `pnpm doctor` is a pnpm built-in).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Facts, runChecks, summarize } from "./checks.ts";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const fromRoot = (path: string) => `${repoRoot}${path}`;

// `turbo link` writes the team to .turbo/config.json; TURBO_TEAM/TURBO_TEAMID also link a shell.
const readRemoteCacheTeam = (): string | null => {
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: doctor runs directly, never as a turbo task
  const fromEnv = process.env.TURBO_TEAM || process.env.TURBO_TEAMID;
  if (fromEnv) return fromEnv;
  try {
    const config = JSON.parse(readFileSync(fromRoot(".turbo/config.json"), "utf8")) as {
      teamId?: string;
      teamSlug?: string;
    };
    return config.teamSlug || config.teamId || null;
  } catch {
    return null;
  }
};

type PackageJson = { packageManager?: string; engines?: { node?: string } };

const run = (command: string, args: string[]): string =>
  execFileSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 15_000,
  }).trim();

const readPnpmVersion = (): string | null => {
  try {
    return run("pnpm", ["--version"]);
  } catch {
    return null;
  }
};

const readDockerState = (): Facts["docker"] => {
  try {
    run("docker", ["info", "--format", "{{.ServerVersion}}"]);
    return "running";
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "stopped";
  }
};

const gatherFacts = (): Facts => {
  const packageJson = JSON.parse(readFileSync(fromRoot("package.json"), "utf8")) as PackageJson;
  const requiredNodeVersion = readFileSync(fromRoot(".nvmrc"), "utf8").trim().replace(/^v/, "");
  return {
    nodeVersion: process.versions.node,
    requiredNodeVersion,
    nodeEngines: packageJson.engines?.node ?? `>=${requiredNodeVersion}`,
    pnpmVersion: readPnpmVersion(),
    requiredPnpmVersion: packageJson.packageManager?.replace(/^pnpm@/, "").split("+")[0] ?? "",
    docker: readDockerState(),
    envFileExists: existsSync(fromRoot(".env")),
    remoteCacheTeam: readRemoteCacheTeam(),
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: doctor runs directly, never as a turbo task
    signatureKeyBytes: Buffer.byteLength(process.env.TURBO_REMOTE_CACHE_SIGNATURE_KEY ?? ""),
  };
};

const results = runChecks(gatherFacts());

for (const result of results) {
  const label = result.ok ? "ok  " : result.warning ? "warn" : "FAIL";
  console.log(`${label}  ${result.message}`);
  if (!result.ok && result.fix) console.log(`      fix: ${result.fix}`);
}

const { failures, warnings, exitCode } = summarize(results);
const warningNote = warnings === 0 ? "" : ` (${warnings} warning(s))`;
console.log(
  failures === 0
    ? `\nAll required checks passed${warningNote}.`
    : `\n${failures} check(s) failed${warningNote}.`,
);
process.exitCode = exitCode;
