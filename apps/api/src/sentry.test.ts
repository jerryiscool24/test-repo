import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import * as Sentry from "@sentry/node";
import { afterEach, describe, expect, it } from "vitest";
import { initSentry } from "@/sentry";

/** A local stand-in for Sentry's ingest endpoint that records envelope bodies. */
const startFakeIngest = async () => {
  const envelopes: string[] = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    envelopes.push(Buffer.concat(chunks).toString("utf8"));
    response.end("{}");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    dsn: `http://publickey@127.0.0.1:${port}/1`,
    envelopes,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

describe("initSentry", () => {
  afterEach(async () => {
    await Sentry.close();
  });

  it("stays inactive without a DSN", () => {
    const reporter = initSentry({ environment: "test" });

    reporter.captureException(new Error("ignored"), {
      requestId: "req-1",
      method: "GET",
      path: "/api/x",
    });
    expect(Sentry.isInitialized()).toBe(false);
  });

  it("sends reported errors with request context to the DSN", async () => {
    const ingest = await startFakeIngest();
    try {
      const reporter = initSentry({ dsn: ingest.dsn, environment: "staging", release: "abc123" });

      reporter.captureException(new Error("boom"), {
        requestId: "req-1",
        method: "GET",
        path: "/api/x",
      });
      await Sentry.flush(2000);

      const envelope = ingest.envelopes.join("\n");
      expect(envelope).toContain('"value":"boom"');
      expect(envelope).toContain('"environment":"staging"');
      expect(envelope).toContain('"release":"abc123"');
      expect(envelope).toContain('"requestId":"req-1"');
    } finally {
      await ingest.close();
    }
  });
});
