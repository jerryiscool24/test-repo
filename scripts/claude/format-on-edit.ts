// Claude Code PostToolUse hook (wired in .claude/settings.json): formats the file Claude just
// edited with Biome, the same `biome check --write` the pre-commit hook runs. Lint errors Biome
// can't fix are shown to Claude (exit code 2) so it fixes them before moving on.
// Uses only Node built-ins and runs through Node's type stripping, like scripts/doctor.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
// biome-ignore lint/suspicious/noUndeclaredEnvVars: set by Claude Code, never run as a turbo task
const projectDir = process.env.CLAUDE_PROJECT_DIR ?? repoRoot;
const biome = resolve(repoRoot, "node_modules/.bin/biome");

function editedFile(): string | undefined {
  try {
    const event = JSON.parse(readFileSync(0, "utf8")) as {
      tool_input?: { file_path?: unknown };
    };
    const filePath = event.tool_input?.file_path;
    return typeof filePath === "string" && filePath !== "" ? filePath : undefined;
  } catch {
    return undefined;
  }
}

function isInside(dir: string, file: string): boolean {
  const path = relative(dir, file);
  return path !== "" && !path.startsWith("..") && !isAbsolute(path);
}

const file = editedFile();
if (file === undefined || !existsSync(biome)) process.exit(0);

const absoluteFile = resolve(projectDir, file);
if (!isInside(projectDir, absoluteFile) || !existsSync(absoluteFile)) process.exit(0);

const result = spawnSync(
  biome,
  [
    "check",
    "--write",
    "--no-errors-on-unmatched",
    "--files-ignore-unknown=true",
    "--colors=off",
    absoluteFile,
  ],
  { cwd: projectDir, encoding: "utf8" },
);

if (result.status !== 0) {
  process.stderr.write(
    `Biome formatted ${relative(projectDir, absoluteFile)} but found problems it can't fix:\n` +
      `${result.stdout}${result.stderr}`,
  );
  process.exit(2);
}
