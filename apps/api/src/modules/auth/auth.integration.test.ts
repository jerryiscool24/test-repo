import { describe, expect, it } from "vitest";
import { TEST_APP_URL, type TestBrowser, useTestApp } from "@/testing/test-app";

const alice = { name: "Alice", email: "alice@example.com", password: "correct-horse-battery" };

/** The first link in an email's text that points at `pathPart`. */
const linkIn = (text: string, pathPart: string) => {
  const url = text.match(/https?:\/\/\S+/g)?.find((candidate) => candidate.includes(pathPart));
  if (!url) throw new Error(`no ${pathPart} link in email:\n${text}`);
  return url;
};

describe("sign-up and email verification", () => {
  const t = useTestApp();

  it("emails a verification link on sign-up", async () => {
    const browser = t.browser();

    const response = await browser.requestJson("/api/auth/sign-up/email", "POST", alice);

    expect(response.status).toBe(200);
    expect(t.emails).toHaveLength(1);
    const [email] = t.emails;
    expect(email?.to).toBe(alice.email);
    expect(linkIn(email?.text ?? "", "/api/auth/verify-email")).toMatch(
      new RegExp(`^${TEST_APP_URL}/api/auth/verify-email\\?token=`),
    );
  });

  it("refuses to log in until the email is verified", async () => {
    const browser = t.browser();
    await browser.requestJson("/api/auth/sign-up/email", "POST", alice);

    const response = await browser.requestJson("/api/auth/sign-in/email", "POST", {
      email: alice.email,
      password: alice.password,
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
    const session = await browser.request("/api/auth/get-session");
    expect(await session.json()).toBeNull();
  });

  it("verifies the email from the link, signs the user in and redirects to the app", async () => {
    const browser = t.browser();
    await browser.requestJson("/api/auth/sign-up/email", "POST", {
      ...alice,
      callbackURL: "/verify-email?verified=1",
    });
    const link = linkIn(t.emails[0]?.text ?? "", "/api/auth/verify-email");

    const response = await browser.request(link);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/verify-email?verified=1");
    const session = await browser.request("/api/auth/get-session");
    expect(await session.json()).toMatchObject({
      user: { email: alice.email, emailVerified: true },
    });
  });
});

/** Signs up and verifies through the emailed link, in a browser that is then discarded. */
const registerVerifiedUser = async (t: ReturnType<typeof useTestApp>) => {
  const browser = t.browser();
  await browser.requestJson("/api/auth/sign-up/email", "POST", alice);
  await browser.request(linkIn(t.emails.at(-1)?.text ?? "", "/api/auth/verify-email"));
};

const signIn = (browser: TestBrowser, password = alice.password) =>
  browser.requestJson("/api/auth/sign-in/email", "POST", { email: alice.email, password });

const sessionOf = async (browser: TestBrowser) =>
  (await browser.request("/api/auth/get-session")).json();

describe("login, session and logout", () => {
  const t = useTestApp();

  it("logs a verified user in with an httpOnly session cookie that later requests reuse", async () => {
    await registerVerifiedUser(t);
    const browser = t.browser();

    const response = await signIn(browser);

    expect(response.status).toBe(200);
    const cookie = response.headers.getSetCookie().find((c) => c.includes("session_token"));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(await sessionOf(browser)).toMatchObject({ user: { email: alice.email } });
  });

  it("rejects a wrong password", async () => {
    await registerVerifiedUser(t);

    const response = await signIn(t.browser(), "not-the-password");

    expect(response.status).toBe(401);
  });

  it("logs out: the session cookie is cleared and the old session no longer works", async () => {
    await registerVerifiedUser(t);
    const browser = t.browser();
    await signIn(browser);
    const oldCookies = browser.cookieHeader();

    const response = await browser.requestJson("/api/auth/sign-out", "POST", {});

    expect(response.status).toBe(200);
    expect(await sessionOf(browser)).toBeNull();
    const replayed = await t.request("/api/auth/get-session", { headers: { cookie: oldCookies } });
    expect(await replayed.json()).toBeNull();
  });
});

describe("forgotten password", () => {
  const t = useTestApp();
  const newPassword = "a-brand-new-password";

  /** Requests a reset email, follows its link and returns the token the web page receives. */
  const resetTokenFromEmail = async (browser: TestBrowser) => {
    await browser.requestJson("/api/auth/request-password-reset", "POST", {
      email: alice.email,
      redirectTo: "/reset-password",
    });
    const email = t.emails.at(-1);
    expect(email?.subject).toBe("Reset your password");
    const redirect = await browser.request(linkIn(email?.text ?? "", "/api/auth/reset-password/"));
    expect(redirect.status).toBe(302);
    const location = new URL(redirect.headers.get("location") ?? "", TEST_APP_URL);
    expect(location.pathname).toBe("/reset-password");
    return location.searchParams.get("token") ?? "";
  };

  it("resets the password from the emailed link and logs out every existing session", async () => {
    await registerVerifiedUser(t);
    const loggedIn = t.browser();
    await signIn(loggedIn);
    const browser = t.browser();
    const token = await resetTokenFromEmail(browser);

    const response = await browser.requestJson("/api/auth/reset-password", "POST", {
      token,
      newPassword,
    });

    expect(response.status).toBe(200);
    expect(await sessionOf(loggedIn)).toBeNull();
    expect((await signIn(t.browser())).status).toBe(401);
    expect((await signIn(t.browser(), newPassword)).status).toBe(200);
  });

  it("doesn't reveal whether an email has an account", async () => {
    const response = await t.requestJson("/api/auth/request-password-reset", "POST", {
      email: "nobody@example.com",
      redirectTo: "/reset-password",
    });

    expect(response.status).toBe(200);
    expect(t.emails).toHaveLength(0);
  });

  it("rejects a used reset token", async () => {
    await registerVerifiedUser(t);
    const browser = t.browser();
    const token = await resetTokenFromEmail(browser);
    await browser.requestJson("/api/auth/reset-password", "POST", { token, newPassword });

    const reused = await browser.requestJson("/api/auth/reset-password", "POST", {
      token,
      newPassword: "yet-another-password",
    });

    expect(reused.status).toBe(400);
  });
});

describe("rate limiting", () => {
  const t = useTestApp();

  const signInFrom = (ip: string) =>
    t.requestJson(
      "/api/auth/sign-in/email",
      "POST",
      { email: alice.email, password: "guessing" },
      { headers: { "x-forwarded-for": ip } },
    );

  it("blocks repeated sign-in attempts from one client with 429 and Retry-After", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      statuses.push((await signInFrom("203.0.113.7")).status);
    }

    expect(statuses).toEqual([401, 401, 401, 429]);
    const blocked = await signInFrom("203.0.113.7");
    expect(blocked.headers.get("x-retry-after")).toMatch(/^\d+$/);
  });

  it("counts each client separately", async () => {
    for (let attempt = 0; attempt < 3; attempt++) await signInFrom("203.0.113.7");

    expect((await signInFrom("198.51.100.20")).status).toBe(401);
  });

  // A client can send its own X-Forwarded-For; the proxy in front of the API then
  // adds the address it saw. The limit must key on that address, not the spoofed one.
  it("keys on the address the proxy saw when the client sends its own X-Forwarded-For", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      statuses.push((await signInFrom(`192.0.2.${attempt + 1}, 203.0.113.7`)).status);
    }

    expect(statuses).toEqual([401, 401, 401, 429]);
    expect((await signInFrom("192.0.2.1, 198.51.100.20")).status).toBe(401);
  });

  it("limits password reset emails", async () => {
    const request = () =>
      t.requestJson(
        "/api/auth/request-password-reset",
        "POST",
        { email: alice.email, redirectTo: "/reset-password" },
        { headers: { "x-forwarded-for": "203.0.113.7" } },
      );
    for (let attempt = 0; attempt < 3; attempt++) await request();

    expect((await request()).status).toBe(429);
  });
});
