import { schema } from "@boilerplate/db/schema";
import { errorResponseSchema } from "@boilerplate/shared/errors";
import { hashPassword } from "better-auth/crypto";
import { describe, expect, it } from "vitest";
import { useTestApp } from "@/testing/test-app";

describe("protected routes (GET /api/me)", () => {
  const t = useTestApp();

  const createVerifiedUser = async () => {
    const [user] = await t.db
      .insert(schema.user)
      .values({ name: "Bob", email: "bob@example.com", emailVerified: true })
      .returning();
    if (!user) throw new Error("user not created");
    await t.db.insert(schema.account).values({
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password: await hashPassword("bobs-password-123"),
    });
  };

  it("rejects anonymous requests with the unauthorized error format", async () => {
    const response = await t.request("/api/me");

    expect(response.status).toBe(401);
    expect(errorResponseSchema.parse(await response.json())).toEqual({
      error: { code: "UNAUTHORIZED", message: "Authentication required" },
    });
  });

  it("rejects a forged session cookie", async () => {
    const response = await t.request("/api/me", {
      headers: { cookie: "better-auth.session_token=forged.value" },
    });

    expect(response.status).toBe(401);
  });

  it("returns the signed-in user", async () => {
    await createVerifiedUser();
    const browser = t.browser();
    await browser.requestJson("/api/auth/sign-in/email", "POST", {
      email: "bob@example.com",
      password: "bobs-password-123",
    });

    const response = await browser.request("/api/me");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      user: { name: "Bob", email: "bob@example.com", emailVerified: true },
    });
  });
});
