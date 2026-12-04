import { fileURLToPath } from "node:url";
import lint from "@commitlint/lint";
import load from "@commitlint/load";
import type { LintOptions } from "@commitlint/types";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

// Lints a message with the repo's real commitlint config, exactly as the commit-msg hook does.
const lintMessage = async (message: string): Promise<string[]> => {
  const config = await load({}, { cwd: repoRoot });
  const options: LintOptions = {
    plugins: config.plugins,
    ignores: config.ignores ?? [],
    defaultIgnores: config.defaultIgnores ?? true,
    ...(config.parserPreset?.parserOpts ? { parserOpts: config.parserPreset.parserOpts } : {}),
  };
  const result = await lint(message, config.rules, options);
  return result.errors.map((error) => error.name);
};

describe("commit message convention", () => {
  it("rejects a message without a type", async () => {
    expect(await lintMessage("Added stuff.")).toEqual(
      expect.arrayContaining(["type-empty", "subject-empty"]),
    );
  });

  it("accepts a conforming message", async () => {
    expect(await lintMessage("feat(api): add notes route")).toEqual([]);
  });

  it.each(["feat", "fix", "refactor", "perf", "style", "test", "docs", "build", "ops", "chore"])(
    "accepts the %s type",
    async (type) => {
      expect(await lintMessage(`${type}: change something`)).toEqual([]);
    },
  );

  it.each(["ci", "revert", "feature", "wip"])("rejects the %s type", async (type) => {
    expect(await lintMessage(`${type}: change something`)).toEqual(["type-enum"]);
  });

  it.each(["web", "api", "db", "shared", "config", "infra", "docker", "deps"])(
    "accepts the %s scope",
    async (scope) => {
      expect(await lintMessage(`fix(${scope}): change something`)).toEqual([]);
    },
  );

  it.each(["frontend", "API", "#12"])("rejects the %s scope", async (scope) => {
    expect(await lintMessage(`fix(${scope}): change something`)).toContain("scope-enum");
  });

  it("rejects a description that starts uppercase", async () => {
    expect(await lintMessage("fix: Change something")).toEqual(["subject-case"]);
  });

  it("accepts an acronym after a lowercase first word", async () => {
    expect(await lintMessage("fix(api): return JSON from the health route")).toEqual([]);
  });

  it("rejects a description with a trailing period", async () => {
    expect(await lintMessage("fix: change something.")).toEqual(["subject-full-stop"]);
  });

  it("accepts a header of exactly 100 characters", async () => {
    const header = `fix: ${"a".repeat(95)}`;
    expect(header).toHaveLength(100);
    expect(await lintMessage(header)).toEqual([]);
  });

  it("rejects a header longer than 100 characters", async () => {
    expect(await lintMessage(`fix: ${"a".repeat(96)}`)).toEqual(["header-max-length"]);
  });

  it.each([
    "fix: added the health route",
    "fix: adding the health route",
    "fix: adds the health route",
    "feat(web): updates the layout",
  ])("rejects a non-imperative description: %s", async (message) => {
    expect(await lintMessage(message)).toEqual(["subject-imperative"]);
  });

  it.each([
    "fix: embed the logo",
    "perf: speed up the build",
    "fix: process queued jobs",
    "feat: bring back the sidebar",
    "fix: focus the input",
    "chore: bump deps",
  ])("accepts an imperative description: %s", async (message) => {
    expect(await lintMessage(message)).toEqual([]);
  });

  it("accepts ! for a breaking change", async () => {
    expect(await lintMessage("feat(api)!: remove the v1 routes")).toEqual([]);
  });

  it.each(["BREAKING CHANGE", "BREAKING-CHANGE"])("accepts a %s: footer", async (token) => {
    const message = `feat(api)!: remove the v1 routes\n\nClients move to v2.\n\n${token}: v1 routes are gone`;
    expect(await lintMessage(message)).toEqual([]);
  });

  it.each([
    "BREAKING CHANGES: v1 routes are gone",
    "Breaking change: v1 routes are gone",
    "BREAKING CHANGE - v1 routes are gone",
    "breaking-change: v1 routes are gone",
  ])("rejects a malformed breaking change footer: %s", async (footer) => {
    const message = `feat(api)!: remove the v1 routes\n\n${footer}`;
    expect(await lintMessage(message)).toEqual(["footer-breaking-change"]);
  });

  it("rejects a breaking change marker in the header", async () => {
    expect(await lintMessage("BREAKING CHANGE: remove the v1 routes")).toContain(
      "header-breaking-change",
    );
  });

  it.each([
    "Merge branch 'main' into feature",
    "Merge branch 'feature'",
    "Merge remote-tracking branch 'origin/main'",
    "Merge pull request #12 from team/feature",
    'Revert "feat(api): add notes route"\n\nThis reverts commit 1234567890abcdef.',
  ])("accepts the git default message: %s", async (message) => {
    expect(await lintMessage(message)).toEqual([]);
  });
});
