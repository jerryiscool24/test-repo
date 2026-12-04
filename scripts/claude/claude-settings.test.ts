import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

type CommandHook = { type: string; command: string; args?: string[] };
type Settings = {
  permissions: { allow: string[]; ask?: string[]; deny?: string[] };
  hooks: Record<string, { matcher?: string; hooks: CommandHook[] }[]>;
};

const settings = JSON.parse(readFileSync(`${repoRoot}.claude/settings.json`, "utf8")) as Settings;

describe("shared Claude Code settings", () => {
  it("formats every file Claude edits or writes with the Biome hook", () => {
    const postToolUse = settings.hooks.PostToolUse ?? [];
    const editTools = ["Edit", "Write", "MultiEdit"];

    for (const tool of editTools) {
      const hooks = postToolUse
        .filter((group) => group.matcher?.split("|").includes(tool))
        .flatMap((group) => group.hooks);
      expect(hooks, `no PostToolUse hook for ${tool}`).toContainEqual({
        type: "command",
        command: "node",
        // biome-ignore lint/suspicious/noTemplateCurlyInString: a Claude Code hook placeholder
        args: ["${CLAUDE_PROJECT_DIR}/scripts/claude/format-on-edit.ts"],
      });
    }
    expect(existsSync(`${repoRoot}scripts/claude/format-on-edit.ts`)).toBe(true);
  });

  it.each([
    "Bash(pnpm install)",
    "Bash(pnpm lint)",
    "Bash(pnpm typecheck)",
    "Bash(pnpm test *)",
    "Bash(pnpm test:integration *)",
    "Bash(pnpm build)",
    "Bash(pnpm db:generate *)",
    "Bash(docker compose ps *)",
    "Bash(docker compose logs *)",
    "Bash(docker compose up *)",
    "Bash(gh issue view *)",
    "Bash(gh pr view *)",
  ])("allows %s", (rule) => {
    expect(settings.permissions.allow).toContain(rule);
  });

  it.each([
    "Bash(git commit *--no-verify*)",
    "Bash(git push *--no-verify*)",
    "Bash(git push *--force*)",
    "Bash(*drizzle-kit push*)",
  ])("denies %s", (rule) => {
    expect(settings.permissions.deny).toContain(rule);
  });

  it("asks before commands that destroy local data or publish work", () => {
    expect(settings.permissions.ask).toEqual(
      expect.arrayContaining([
        "Bash(docker compose down *)",
        "Bash(git push *)",
        "Bash(gh pr merge *)",
      ]),
    );
  });
});
