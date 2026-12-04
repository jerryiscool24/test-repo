import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

// Runs the init command the way a new project does: on a fresh copy of the template's files
// (what "Use this template" copies), then checks the copy. CI's template workflow goes further
// and installs, lints, typechecks, tests and builds the result.

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

// Committed plus not-yet-committed files, minus ignored ones (.env, node_modules, ...).
const templateFiles = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  { cwd: repoRoot, encoding: "utf8" },
)
  .split("\0")
  .filter((file) => file !== "" && existsSync(join(repoRoot, file)));

const copies: string[] = [];

const freshCopy = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "init-test-"));
  copies.push(dir);
  for (const file of templateFiles) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    cpSync(join(repoRoot, file), join(dir, file));
  }
  return dir;
};

afterEach(() => {
  for (const dir of copies.splice(0)) rmSync(dir, { recursive: true, force: true });
});

// --skip-install keeps these tests offline and fast; the template workflow covers the install
// and the Biome fixes that follow it.
const runInit = (dir: string, args: string[]) =>
  spawnSync(process.execPath, ["scripts/init/init.ts", ...args, "--skip-install"], {
    cwd: dir,
    encoding: "utf8",
  });

const read = (dir: string, path: string) => readFileSync(join(dir, path), "utf8");

const filesOf = (dir: string): string[] =>
  execFileSync("find", [".", "-type", "f", "-not", "-path", "./.git/*"], {
    cwd: dir,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean)
    .map((file) => file.slice(2));

/** Files (and the matching line) whose content matches `pattern`. */
const grep = (dir: string, pattern: RegExp): string[] =>
  filesOf(dir).flatMap((file) =>
    read(dir, file)
      .split("\n")
      .filter((line) => pattern.test(line))
      .map((line) => `${file}: ${line.trim()}`),
  );

describe("init command", () => {
  it("renames the project everywhere", () => {
    const dir = freshCopy();

    const result = runInit(dir, ["acme-app", "--repo", "acme/acme-app"]);

    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(grep(dir, /boilerplate/i)).toEqual([]);
    expect(JSON.parse(read(dir, "package.json")).name).toBe("acme-app");
    expect(JSON.parse(read(dir, "apps/api/package.json")).name).toBe("@acme-app/api");
    expect(read(dir, "apps/web/src/lib/api-client.ts")).toContain("@acme-app/api/app");
    expect(read(dir, "pnpm-lock.yaml")).toContain("'@acme-app/config':");
    expect(read(dir, "compose.yaml")).toMatch(/^name: acme-app$/m);
    expect(read(dir, "infra/compose.production.yaml")).toMatch(/^name: acme-app$/m);
    expect(read(dir, "infra/local.env")).toContain("API_IMAGE=acme-app-api:local");
    const cdk = JSON.parse(read(dir, "infra/cdk/cdk.json")).context;
    expect(cdk.stackPrefix).toBe("acme-app");
    expect(cdk.githubRepo).toBe("acme/acme-app");
    expect(read(dir, "infra/cdk/src/__snapshots__/snapshot.test.ts.snap")).toContain(
      '"RepositoryName": "acme-app/api"',
    );
    expect(read(dir, "README.md").split("\n")[0]).toBe("# acme-app");
    expect(read(dir, "GLOSSARY.md").split("\n")[0]).toBe("# Acme App");
    expect(read(dir, "CLAUDE.md")).toContain("GitHub Issues for acme/acme-app");
  });

  it("takes the GitHub repository from the origin remote", () => {
    const dir = freshCopy();
    execFileSync("git", ["init", "--quiet"], { cwd: dir });
    execFileSync("git", ["remote", "add", "origin", "git@github.com:acme/widgets.git"], {
      cwd: dir,
    });

    expect(runInit(dir, ["widgets"]).status).toBe(0);

    expect(JSON.parse(read(dir, "infra/cdk/cdk.json")).context.githubRepo).toBe("acme/widgets");
  });

  it("keeps a repository name that contains the template's name", () => {
    const dir = freshCopy();

    expect(runInit(dir, ["acme-app", "--repo", "acme/boilerplate"]).status).toBe(0);

    expect(JSON.parse(read(dir, "infra/cdk/cdk.json")).context.githubRepo).toBe("acme/boilerplate");
  });

  it("keeps the example feature by default", () => {
    const dir = freshCopy();

    expect(runInit(dir, ["acme-app", "--repo", "acme/acme-app"]).status).toBe(0);

    expect(existsSync(join(dir, "apps/api/src/modules/notes/notes-routes.ts"))).toBe(true);
    expect(read(dir, "apps/api/src/app.ts")).toContain("notesRoutes(");
    expect(read(dir, "e2e/tests/user-journey.spec.ts")).toContain("attach a file");
    expect(read(dir, "packages/db/migrations/meta/_journal.json")).toContain(
      "0003_note_attachments",
    );
  });

  it("removes the notes and attachments feature with --no-example", () => {
    const dir = freshCopy();

    const result = runInit(dir, ["acme-app", "--repo", "acme/acme-app", "--no-example"]);

    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    for (const path of [
      "apps/api/src/modules/notes",
      "apps/api/src/modules/attachments",
      "apps/web/src/features/notes",
      "apps/web/src/features/attachments",
      "apps/web/src/routes/_authenticated/notes",
      "packages/shared/src/notes.ts",
      "packages/shared/src/attachments.ts",
      "packages/db/src/schema/notes.ts",
      "packages/db/src/schema/note-attachments.ts",
      "packages/db/migrations/0002_notes.sql",
      "packages/db/migrations/meta/0003_snapshot.json",
    ]) {
      expect(existsSync(join(dir, path)), path).toBe(false);
    }
    // Nothing left that points at the removed code.
    const references =
      /modules\/(notes|attachments)|features\/(notes|attachments)|shared\/(notes|attachments)|schema\/(notes|note-attachments)|\/notes\b|AuthenticatedNotes|0002_notes|0003_note/;
    expect(grep(dir, references).filter((hit) => /^(apps|packages|e2e)\//.test(hit))).toEqual([]);
    const journal = JSON.parse(read(dir, "packages/db/migrations/meta/_journal.json"));
    expect(journal.entries.map((entry: { tag: string }) => entry.tag)).toEqual([
      "0000_init",
      "0001_auth",
    ]);
    expect(JSON.parse(read(dir, "packages/shared/package.json")).exports).not.toHaveProperty(
      "./notes",
    );
    // Auth stays: the seed still creates the demo user, the journey still signs up and logs out.
    expect(read(dir, "packages/db/src/seed.ts")).toContain("demoUser");
    const journey = read(dir, "e2e/tests/user-journey.spec.ts");
    expect(journey).toContain('test.step("log out"');
    expect(journey).not.toMatch(/note/i);
    // Agent instructions send agents to the template for the pattern instead of missing files.
    const templateUrl = "https://github.com/jerryiscool24/boilerplate";
    expect(read(dir, "CLAUDE.md")).not.toContain("notes feature is the reference");
    expect(read(dir, "CLAUDE.md")).toContain(templateUrl);
    expect(read(dir, ".claude/skills/add-api-resource/SKILL.md")).toContain(templateUrl);
  });

  it("prints the one-time setup checklist", () => {
    const dir = freshCopy();

    const { stdout } = runInit(dir, ["acme-app", "--repo", "acme/acme-app"]);

    for (const item of [
      "Vercel team",
      "OIDC",
      "TURBO_TEAM",
      "TURBO_REMOTE_CACHE_SIGNATURE_KEY",
      "cdk bootstrap",
      "GitHub Environments",
      "staging",
      "production",
    ]) {
      expect(stdout).toContain(item);
    }
  });

  it("deletes itself and every template-only marker when finished", () => {
    const dir = freshCopy();

    expect(runInit(dir, ["acme-app", "--repo", "acme/acme-app", "--no-example"]).status).toBe(0);

    expect(existsSync(join(dir, "scripts/init"))).toBe(false);
    expect(existsSync(join(dir, ".github/workflows/template.yml"))).toBe(false);
    expect(JSON.parse(read(dir, "package.json")).scripts).not.toHaveProperty("init:project");
    expect(grep(dir, /init:project|example:(start|end)|no-example:|template:(start|end)/)).toEqual(
      [],
    );
  });

  it.each([
    ["no name", []],
    ["an invalid name", ["Acme App"]],
    ["an unknown option", ["acme-app", "--with-example"]],
  ])("refuses %s and changes nothing", (_, args) => {
    const dir = freshCopy();

    const result = runInit(dir, args);

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/usage: pnpm init:project <name>/i);
    expect(existsSync(join(dir, "scripts/init/init.ts"))).toBe(true);
    expect(read(dir, "compose.yaml")).toMatch(/^name: boilerplate$/m);
  });
});
