import { closeDb, createDb } from "@boilerplate/db/client";
import { afterAll, describe, expect, it } from "vitest";
import { useTestApp } from "@/testing/test-app";

describe("GET /api/health", () => {
  const t = useTestApp();

  it("reports the api and database as ok", async () => {
    const response = await t.request("/api/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", checks: { database: "ok" } });
  });
});

describe("GET /api/health when Postgres is unreachable", () => {
  // Nothing listens on port 1, so every connection attempt is refused.
  const unreachableDb = createDb({ url: "postgres://nobody:nothing@127.0.0.1:1/none" });
  const t = useTestApp({ deps: () => ({ db: unreachableDb }) });
  afterAll(() => closeDb(unreachableDb));

  it("fails with 503 in the error format", async () => {
    const response = await t.request("/api/health");

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: { code: "SERVICE_UNAVAILABLE", message: "Database is unreachable" },
    });
  });
});
