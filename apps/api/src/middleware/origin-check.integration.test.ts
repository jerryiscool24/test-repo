import { errorResponseSchema } from "@boilerplate/shared/errors";
import { beforeEach, describe, expect, it } from "vitest";
import { TEST_APP_URL, testAuthConfig, useTestApp } from "@/testing/test-app";

describe("origin check on state-changing requests", () => {
  const t = useTestApp({
    deps: () => ({
      authConfig: { ...testAuthConfig, trustedOrigins: ["https://admin.example.com"] },
    }),
  });

  beforeEach(() => {
    t.app.post("/test/change", (c) => c.json({ changed: true }));
    t.app.get("/test/read", (c) => c.json({ read: true }));
  });

  const post = (headers: Record<string, string>) =>
    t.request("/api/test/change", { method: "POST", headers });

  it("allows requests from the app's own origin", async () => {
    expect((await post({ origin: TEST_APP_URL })).status).toBe(200);
  });

  it("allows requests from an extra trusted origin", async () => {
    expect((await post({ origin: "https://admin.example.com" })).status).toBe(200);
  });

  it("rejects requests from any other origin with the forbidden error format", async () => {
    const response = await post({ origin: "https://evil.example" });

    expect(response.status).toBe(403);
    expect(errorResponseSchema.parse(await response.json())).toEqual({
      error: { code: "FORBIDDEN", message: "Origin not allowed" },
    });
  });

  it("rejects cross-site browser requests that carry no Origin header", async () => {
    expect((await post({ "sec-fetch-site": "cross-site" })).status).toBe(403);
  });

  it("allows non-browser clients that send no Origin header", async () => {
    expect((await post({})).status).toBe(200);
  });

  it("doesn't check safe methods", async () => {
    const response = await t.request("/api/test/read", {
      headers: { origin: "https://evil.example" },
    });

    expect(response.status).toBe(200);
  });

  it("protects the auth routes too", async () => {
    const response = await t.requestJson(
      "/api/auth/sign-up/email",
      "POST",
      { name: "Mallory", email: "mallory@example.com", password: "password-1234" },
      { headers: { origin: "https://evil.example" } },
    );

    expect(response.status).toBe(403);
    expect(t.emails).toHaveLength(0);
  });
});
