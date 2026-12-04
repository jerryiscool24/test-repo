import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * A scratch directory with fake `docker`, `aws` and `curl` commands on PATH. Each fake appends
 * its arguments as one line to `calls.log`, and answers from files the test writes:
 *   `<tool>.fail`          the call fails when its arguments contain a line of this file
 *   `<tool>.responses`     `pattern<TAB>output` lines: the first pattern found in the
 *                          arguments prints its output
 * Files passed as `file://<path>` arguments are copied to `captured-<file name>`.
 */
export type FakeTools = {
  dir: string;
  bin: string;
  calls: () => string[];
  failWhen: (tool: string, argumentsContaining: string) => void;
  respond: (tool: string, argumentsContaining: string, output: string) => void;
  captured: (fileName: string) => string;
  run: (command: string, args: string[], env?: Record<string, string>) => RunResult;
};

export type RunResult = { status: number; stdout: string; stderr: string };

const fakeScript = (tool: string) => `#!/bin/bash
dir="$(cd "$(dirname "$0")/.." && pwd)"
args="$*"
# Consume stdin (e.g. docker login --password-stdin) so pipes don't break.
if [ ! -t 0 ]; then stdin="$(cat)"; else stdin=""; fi
echo "${tool} $args" >> "$dir/calls.log"
if [ -f "$dir/${tool}.fail" ]; then
  while IFS= read -r pattern; do
    case "$args" in *"$pattern"*) echo "${tool}: failing on purpose ($pattern)" >&2; exit 1 ;; esac
  done < "$dir/${tool}.fail"
fi
for arg in "$@"; do
  case "$arg" in file://*) cp "\${arg#file://}" "$dir/captured-\${arg##*/}" ;; esac
done
if [ -f "$dir/${tool}.responses" ]; then
  while IFS="$(printf '\\t')" read -r pattern output; do
    case "$args" in *"$pattern"*) printf '%b' "$output"; exit 0 ;; esac
  done < "$dir/${tool}.responses"
fi
exit 0
`;

export const createFakeTools = (): FakeTools => {
  const dir = mkdtempSync(join(tmpdir(), "deploy-test-"));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  for (const tool of ["docker", "aws", "curl"]) {
    const path = join(bin, tool);
    writeFileSync(path, fakeScript(tool));
    chmodSync(path, 0o755);
  }
  writeFileSync(join(dir, "calls.log"), "");

  return {
    dir,
    bin,
    calls: () =>
      readFileSync(join(dir, "calls.log"), "utf8")
        .split("\n")
        .filter((line) => line !== ""),
    failWhen: (tool, pattern) => {
      writeFileSync(join(dir, `${tool}.fail`), `${pattern}\n`, { flag: "a" });
    },
    respond: (tool, pattern, output) => {
      const line = `${pattern}\t${output.replaceAll("\\", "\\\\").replaceAll("\n", "\\n")}\n`;
      writeFileSync(join(dir, `${tool}.responses`), line, { flag: "a" });
    },
    captured: (name) => readFileSync(join(dir, `captured-${name}`), "utf8"),
    run: (command, args, env = {}) => {
      const result = spawnSync(command, args, {
        cwd: dir,
        encoding: "utf8",
        // The fakes shadow any real docker/aws/curl; everything else (jq, tar) is the real one.
        env: { PATH: `${bin}:${process.env.PATH ?? "/usr/bin:/bin"}`, HOME: dir, ...env },
      });
      return { status: result.status ?? 1, stdout: result.stdout, stderr: result.stderr };
    },
  };
};
