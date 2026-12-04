import { describe, expect, it } from "vitest";
import { NotFoundError, ServiceUnavailableError } from "@/errors";
import { useTestApp } from "@/testing/test-app";

describe("error reporting", () => {
  const t = useTestApp();

  it("reports unexpected errors with the request id", async () => {
    const bug = new Error("boom");
    t.app.get("/test/bug", () => {
      throw bug;
    });

    const response = await t.request("/api/test/bug", { headers: { "x-request-id": "req-1" } });

    expect(response.status).toBe(500);
    expect(t.reportedErrors).toEqual([
      { error: bug, context: { requestId: "req-1", method: "GET", path: "/api/test/bug" } },
    ]);
  });

  it("reports server-side app errors", async () => {
    t.app.get("/test/down", () => {
      throw new ServiceUnavailableError("Storage is down");
    });

    await t.request("/api/test/down");

    expect(t.reportedErrors).toHaveLength(1);
  });

  it("does not report client errors", async () => {
    t.app.get("/test/missing", () => {
      throw new NotFoundError("Note not found");
    });

    await t.request("/api/test/missing");
    await t.request("/api/no-such-route");

    expect(t.reportedErrors).toEqual([]);
  });
});
