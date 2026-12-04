import * as Sentry from "@sentry/react";
import { afterEach, describe, expect, it } from "vitest";
import { initSentry } from "@/lib/sentry";

describe("initSentry", () => {
  afterEach(async () => {
    await Sentry.close();
  });

  it("stays inactive without a DSN", async () => {
    await initSentry({ dsn: undefined, environment: "localhost" });

    expect(Sentry.isInitialized()).toBe(false);
  });

  it("starts Sentry for the given environment when a DSN is set", async () => {
    await initSentry({
      dsn: "https://abc@o1.ingest.sentry.io/2",
      environment: "staging.example.com",
    });

    expect(Sentry.isInitialized()).toBe(true);
    expect(Sentry.getClient()?.getOptions().environment).toBe("staging.example.com");
  });
});
