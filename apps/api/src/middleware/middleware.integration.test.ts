import { describe, expect, it } from "vitest";
import { useTestApp } from "@/testing/test-app";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("request ID", () => {
  const t = useTestApp();

  it("gives every response a generated request ID", async () => {
    const response = await t.request("/api/health");

    expect(response.headers.get("x-request-id")).toMatch(UUID);
  });

  it("keeps the request ID sent by the caller (e.g. Nginx)", async () => {
    const response = await t.request("/api/health", { headers: { "x-request-id": "abc-123" } });

    expect(response.headers.get("x-request-id")).toBe("abc-123");
  });
});

describe("request logging", () => {
  const t = useTestApp();

  it("writes JSON lines that all carry the request ID", async () => {
    t.app.get("/test/work", (c) => {
      c.var.logger.info({ step: 1 }, "doing work");
      return c.json({ done: true });
    });

    const response = await t.request("/api/test/work");
    const requestId = response.headers.get("x-request-id");

    expect(t.logs.map((line) => line.msg)).toEqual(["doing work", "request completed"]);
    expect(t.logs.every((line) => line.requestId === requestId)).toBe(true);
    expect(t.logs.at(-1)).toMatchObject({
      level: "info",
      method: "GET",
      path: "/api/test/work",
      status: 200,
    });
  });

  it("logs the final status of failed requests", async () => {
    await t.request("/api/does-not-exist");

    expect(t.logs.at(-1)).toMatchObject({ msg: "request completed", status: 404 });
  });
});

describe("secure headers", () => {
  const t = useTestApp();

  it("sets security headers on every response", async () => {
    const response = await t.request("/api/health");

    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(response.headers.get("strict-transport-security")).toContain("max-age=");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });
});
