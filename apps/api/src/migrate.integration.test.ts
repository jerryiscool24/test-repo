import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isFreshDatabase } from "@boilerplate/db/migrate";
import { useTestDatabase } from "@boilerplate/db/testing";
import { describe, expect, it } from "vitest";

const apiRoot = fileURLToPath(new URL("..", import.meta.url));

const runMigrate = (databaseUrl: string) =>
  new Promise<{ status: number | null; stdout: string }>((resolve) => {
    const child = spawn(process.execPath, ["--import", "tsx", "src/migrate.ts"], {
      cwd: apiRoot,
      env: { PATH: process.env.PATH ?? "", DATABASE_URL: databaseUrl },
      timeout: 30_000,
    });
    let stdout = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.on("exit", (status) => resolve({ status, stdout }));
  });

describe("migrate command", () => {
  const database = useTestDatabase({ migrated: false });

  it("applies pending migrations and exits 0", async () => {
    const result = await runMigrate(database.url);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("migrations applied");
    expect(await isFreshDatabase(database.db)).toBe(false);
  });

  it("is a no-op when the database is up to date", async () => {
    await runMigrate(database.url);

    const result = await runMigrate(database.url);

    expect(result.status).toBe(0);
  });
});
