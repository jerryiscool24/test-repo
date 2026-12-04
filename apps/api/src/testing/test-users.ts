import { schema } from "@boilerplate/db/schema";
import { hashPassword } from "better-auth/crypto";
import type { TestApp, TestBrowser } from "@/testing/test-app";

const TEST_PASSWORD = "test-password-123";

/**
 * Creates a verified user with an email + password account and signs them in, for
 * tests of protected routes:
 *
 *   const { browser } = await signInAsNewUser(t, { email: "alice@example.com" });
 *   const response = await browser.request("/api/me");
 */
export const signInAsNewUser = async (
  t: TestApp,
  { email, name = "Test User" }: { email: string; name?: string },
): Promise<{ browser: TestBrowser; userId: string }> => {
  const [user] = await t.db
    .insert(schema.user)
    .values({ name, email, emailVerified: true })
    .returning({ id: schema.user.id });
  if (!user) throw new Error("signInAsNewUser: user not created");
  await t.db.insert(schema.account).values({
    userId: user.id,
    accountId: user.id,
    providerId: "credential",
    password: await hashPassword(TEST_PASSWORD),
  });

  const browser = t.browser();
  const response = await browser.requestJson("/api/auth/sign-in/email", "POST", {
    email,
    password: TEST_PASSWORD,
  });
  if (response.status !== 200) {
    throw new Error(`signInAsNewUser: sign-in failed with status ${response.status}`);
  }
  return { browser, userId: user.id };
};
