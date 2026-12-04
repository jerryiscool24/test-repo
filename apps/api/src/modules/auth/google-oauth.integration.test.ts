import { describe, expect, it } from "vitest";
import { testAuthConfig, useTestApp } from "@/testing/test-app";

const startGoogleSignIn = (t: ReturnType<typeof useTestApp>) =>
  t.browser().requestJson("/api/auth/sign-in/social", "POST", {
    provider: "google",
    callbackURL: "/",
  });

describe("Google sign-in when GOOGLE_CLIENT_ID/SECRET are not set", () => {
  const t = useTestApp();

  it("is off", async () => {
    const response = await startGoogleSignIn(t);

    expect(response.status).toBe(404);
  });

  it("tells the web app not to offer it", async () => {
    const response = await t.request("/api/auth-config");

    expect(await response.json()).toEqual({ providers: { google: false } });
  });
});

describe("Google sign-in when configured", () => {
  const t = useTestApp({
    deps: () => ({
      authConfig: {
        ...testAuthConfig,
        google: { clientId: "test-client-id", clientSecret: "test-client-secret" },
      },
    }),
  });

  it("redirects to Google's consent screen", async () => {
    const response = await startGoogleSignIn(t);

    expect(response.status).toBe(200);
    const { url } = (await response.json()) as { url: string };
    const consent = new URL(url);
    expect(consent.origin).toBe("https://accounts.google.com");
    expect(consent.searchParams.get("client_id")).toBe("test-client-id");
    expect(consent.searchParams.get("redirect_uri")).toBe(
      "http://app.test/api/auth/callback/google",
    );
  });

  it("tells the web app to offer it", async () => {
    const response = await t.request("/api/auth-config");

    expect(await response.json()).toEqual({ providers: { google: true } });
  });
});
