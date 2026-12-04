import { test as setup } from "@playwright/test";
import { stack } from "../src/stack.ts";

// Runs before the browser tests (the "stack" project). `docker compose up -d` returns
// while the containers are still installing, migrating and compiling, so wait until the
// app answers through the web container: the page, /api/health (which also checks the
// database) and Mailpit.

const startupTimeoutMs = 180_000;

const answers = async (url: string) => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    return response.ok;
  } catch {
    return false;
  }
};

setup("the Compose stack is up", async () => {
  setup.setTimeout(startupTimeoutMs + 10_000);
  const deadline = Date.now() + startupTimeoutMs;
  const urls = [stack.appUrl, `${stack.appUrl}/api/health`, `${stack.mailpitUrl}/api/v1/info`];
  for (const url of urls) {
    while (!(await answers(url))) {
      if (Date.now() > deadline) {
        throw new Error(
          `${url} did not answer within ${startupTimeoutMs / 1000}s. Start the stack: docker compose up -d`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
});
