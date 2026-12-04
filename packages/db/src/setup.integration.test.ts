import { describe, expect, it } from "vitest";
import { setupDatabase } from "./setup.ts";
import { useTestDatabase } from "./testing/use-test-database.ts";

describe("setupDatabase (runs on every `docker compose up`)", () => {
  const t = useTestDatabase({ migrated: false });

  it("migrates and seeds a fresh database", async () => {
    expect(await setupDatabase(t.db)).toEqual({ seeded: true });
  });

  it("only migrates a database that was set up before", async () => {
    await setupDatabase(t.db);

    expect(await setupDatabase(t.db)).toEqual({ seeded: false });
  });
});
