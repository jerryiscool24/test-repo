import { fileURLToPath } from "node:url";
import { EnvValidationError, parseEnv } from "@boilerplate/shared/env";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { z } from "zod";
import { parseWebEnv } from "./src/env-schema.ts";

const envDir = fileURLToPath(new URL("../..", import.meta.url));

// Dev-server-only settings. They never reach the browser.
const devServerEnvSchema = z.object({
  API_PROXY_TARGET: z.url({ protocol: /^https?$/ }),
});

const validateEnv = (mode: string, command: "build" | "serve") => {
  const values = loadEnv(mode, envDir, "");
  const source = { ...values, ...process.env };
  try {
    parseWebEnv(source);
    return command === "serve" ? parseEnv(devServerEnvSchema, source) : undefined;
  } catch (error) {
    if (error instanceof EnvValidationError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
};

// Source map upload to Sentry, for production builds only. Off unless SENTRY_AUTH_TOKEN,
// SENTRY_ORG and SENTRY_PROJECT are all set (CI passes them as secrets). SENTRY_RELEASE
// (the git SHA) names the release; it is injected into the bundle so browser events
// match the uploaded maps. Maps are deleted after upload so they never ship.
const sentryUploadEnvSchema = z.object({
  SENTRY_AUTH_TOKEN: z.string().min(1),
  SENTRY_ORG: z.string().min(1),
  SENTRY_PROJECT: z.string().min(1),
  SENTRY_RELEASE: z.string().min(1).optional(),
  SENTRY_URL: z.url().optional(),
});

const sentryUploadEnv = (command: "build" | "serve") => {
  if (command !== "build") return undefined;
  const result = sentryUploadEnvSchema.safeParse(process.env);
  return result.success ? result.data : undefined;
};

export default defineConfig(({ mode, command }) => {
  const devServerEnv = validateEnv(mode, command);
  const sentry = sentryUploadEnv(command);

  return {
    envDir,
    plugins: [
      // Must come before react(). Generates src/route-tree.gen.ts from src/routes.
      tanstackRouter({
        target: "react",
        autoCodeSplitting: true,
        routesDirectory: fileURLToPath(new URL("./src/routes", import.meta.url)),
        generatedRouteTree: fileURLToPath(new URL("./src/route-tree.gen.ts", import.meta.url)),
        quoteStyle: "double",
      }),
      react(),
      tailwindcss(),
      ...(sentry
        ? [
            sentryVitePlugin({
              authToken: sentry.SENTRY_AUTH_TOKEN,
              org: sentry.SENTRY_ORG,
              project: sentry.SENTRY_PROJECT,
              ...(sentry.SENTRY_URL ? { url: sentry.SENTRY_URL } : {}),
              ...(sentry.SENTRY_RELEASE ? { release: { name: sentry.SENTRY_RELEASE } } : {}),
              sourcemaps: { filesToDeleteAfterUpload: ["./dist/**/*.map"] },
              telemetry: false,
            }),
          ]
        : []),
    ],
    // "hidden": maps are generated for the upload but not referenced from the bundle.
    ...(sentry && { build: { sourcemap: "hidden" as const } }),
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    ...(devServerEnv && {
      server: {
        proxy: {
          // xfwd adds X-Forwarded-For so the API rate-limits per client, as behind Nginx.
          "/api": { target: devServerEnv.API_PROXY_TARGET, changeOrigin: true, xfwd: true },
        },
      },
    }),
  };
});
