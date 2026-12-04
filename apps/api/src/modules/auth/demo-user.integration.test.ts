import { demoUser, seed } from "@boilerplate/db/seed";
import { describe, expect, it } from "vitest";
import { useTestApp } from "@/testing/test-app";

describe("seeded demo user", () => {
  const t = useTestApp();

  it("can log in straight away (already verified), even after seeding twice", async () => {
    await seed(t.db);
    await seed(t.db);
    const browser = t.browser();

    const response = await browser.requestJson("/api/auth/sign-in/email", "POST", {
      email: demoUser.email,
      password: demoUser.password,
    });

    expect(response.status).toBe(200);
    const me = await browser.request("/api/me");
    expect(await me.json()).toMatchObject({
      user: { email: demoUser.email, name: demoUser.name, emailVerified: true },
    });
  });
});
