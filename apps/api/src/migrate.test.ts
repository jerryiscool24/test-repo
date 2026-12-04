import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const apiRoot = fileURLToPath(new URL("..", import.meta.url));

const runMigrateCommand = (env: Record<string, string>) =>
  spawnSync(process.execPath, ["--import", "tsx", "src/migrate.ts"], {
    cwd: apiRoot,
    env: { PATH: process.env.PATH ?? "", ...env },
    encoding: "utf8",
    timeout: 30_000,
  });

describe("migrate command", () => {
  it("exits 1 when DATABASE_URL is missing", () => {
    const result = runMigrateCommand({});

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("DATABASE_URL");
  });

  it("exits 1 when the database cannot be reached", () => {
    // Nothing listens on port 1.
    const result = runMigrateCommand({ DATABASE_URL: "postgres://app:app@127.0.0.1:1/app" });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("migrate failed");
  });
});
