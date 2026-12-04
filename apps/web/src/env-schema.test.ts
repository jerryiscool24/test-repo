import { describe, expect, it } from "vitest";
import { parseWebEnv } from "@/env-schema";

describe("web environment", () => {
  it("passes only declared VITE_ variables through to the browser", () => {
    const env = parseWebEnv({
      VITE_API_URL: "/",
      VITE_UNDECLARED: "should not leak",
      DATABASE_URL: "postgres://secret",
    });

    expect(env).toEqual({ VITE_API_URL: "/" });
  });

  it("rejects a missing variable with a readable error naming it", () => {
    expect(() => parseWebEnv({})).toThrow(/Invalid environment variables[\s\S]*VITE_API_URL/);
  });

  it("leaves Sentry off when VITE_SENTRY_DSN is missing or empty", () => {
    expect(parseWebEnv({ VITE_API_URL: "/" }).VITE_SENTRY_DSN).toBeUndefined();
    expect(parseWebEnv({ VITE_API_URL: "/", VITE_SENTRY_DSN: "" }).VITE_SENTRY_DSN).toBeUndefined();
  });

  it("accepts a Sentry DSN and rejects a malformed one", () => {
    const dsn = "https://abc@o1.ingest.sentry.io/2";
    expect(parseWebEnv({ VITE_API_URL: "/", VITE_SENTRY_DSN: dsn }).VITE_SENTRY_DSN).toBe(dsn);
    expect(() => parseWebEnv({ VITE_API_URL: "/", VITE_SENTRY_DSN: "nope" })).toThrow(
      /VITE_SENTRY_DSN/,
    );
  });

  it("rejects an api url that is neither absolute nor a path", () => {
    expect(() => parseWebEnv({ VITE_API_URL: "localhost:3000" })).toThrow(/VITE_API_URL/);
  });
});
