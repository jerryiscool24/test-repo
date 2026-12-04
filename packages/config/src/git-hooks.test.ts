import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

// Runs the repo's commit-msg hook the way git does: with the path of the message file.
// The path contains a space, as checkouts often do.
const runCommitMsgHook = (message: string) => {
  const file = join(mkdtempSync(join(tmpdir(), "commit msg-")), "COMMIT_EDITMSG");
  writeFileSync(file, message);
  const result = spawnSync(
    "pnpm",
    ["exec", "lefthook", "run", "commit-msg", file, "--no-auto-install", "--colors", "off"],
    { cwd: repoRoot, encoding: "utf8", env: { ...process.env, CI: "" } },
  );
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
};

// Each case starts pnpm, lefthook and commitlint; on a cold machine under a parallel turbo run
// that takes longer than Vitest's 5 s default.
describe("commit-msg hook", { timeout: 30_000 }, () => {
  it("rejects a non-conforming message with a helpful error", () => {
    const { status, output } = runCommitMsgHook("Added stuff.\n");
    expect(status).not.toBe(0);
    expect(output).toContain("type may not be empty");
    expect(output).toContain("subject may not end with full stop");
  });

  it("accepts a conforming message", () => {
    const { status } = runCommitMsgHook("feat(api): add notes route\n");
    expect(status).toBe(0);
  });
});
