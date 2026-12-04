import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Where the Compose stack (compose.yaml) is reachable from the host. The ports come from
// the same variables Compose publishes them with, read from the environment or the root
// .env. The app must be opened on exactly APP_URL's origin (http://localhost:<WEB_PORT>):
// the API rejects state-changing requests from any other origin.

const rootEnvFile = fileURLToPath(new URL("../../.env", import.meta.url));
// Values already in the environment win over the file.
if (existsSync(rootEnvFile)) process.loadEnvFile(rootEnvFile);

const port = (name: string, fallback: number) => {
  const value = process.env[name] || String(fallback);
  if (!/^\d+$/.test(value)) throw new Error(`${name} must be a port number, got "${value}"`);
  return value;
};

export const stack = {
  /** The web app (Vite dev server, which proxies /api to the API). */
  appUrl: `http://localhost:${port("WEB_PORT", 5173)}`,
  /** Mailpit's web UI and HTTP API, where every email the API sends ends up. */
  mailpitUrl: `http://localhost:${port("MAILPIT_UI_PORT", 8025)}`,
};
