import { sentryRollupPlugin } from "@sentry/rollup-plugin";
import { defineConfig } from "tsdown";

// Source map upload to Sentry: off unless SENTRY_AUTH_TOKEN, SENTRY_ORG and
// SENTRY_PROJECT are all set (CI). SENTRY_RELEASE (the git SHA) names the release; the
// runtime sets the same value as SENTRY_RELEASE so events match. The maps also stay in
// the image (node --enable-source-maps), so local stack traces point at the source too.
const sentryPlugins = () => {
  const { SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT, SENTRY_RELEASE, SENTRY_URL } = process.env;
  if (!(SENTRY_AUTH_TOKEN && SENTRY_ORG && SENTRY_PROJECT)) return [];
  return [
    sentryRollupPlugin({
      authToken: SENTRY_AUTH_TOKEN,
      org: SENTRY_ORG,
      project: SENTRY_PROJECT,
      ...(SENTRY_URL ? { url: SENTRY_URL } : {}),
      ...(SENTRY_RELEASE ? { release: { name: SENTRY_RELEASE } } : {}),
      telemetry: false,
    }),
  ];
};

export default defineConfig({
  entry: ["src/server.ts", "src/migrate.ts"],
  format: "esm",
  platform: "node",
  target: "node26",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  dts: false,
  tsconfig: "tsconfig.json",
  // Internal workspace packages ship as TypeScript source, so they are inlined into the
  // bundle (they are devDependencies for that reason). Everything in `dependencies` stays
  // external and is installed in the runtime image by `pnpm deploy --prod`.
  deps: {
    alwaysBundle: [/^@boilerplate\//],
  },
  plugins: sentryPlugins(),
});
