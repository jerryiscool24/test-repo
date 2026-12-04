# syntax=docker/dockerfile:1
# Production API image: `docker build -f docker/api.Dockerfile .` (from the repo root).
# Also the migrate image: run it with `node --enable-source-maps dist/migrate.mjs`.
# Multi-arch: CI builds it with `--platform linux/arm64` for the Graviton instances.
# Keep NODE_VERSION equal to .nvmrc (scripts/node-pin.test.ts enforces it).
ARG NODE_VERSION=26.14.0
ARG ALPINE_VERSION=3.24

# --- build: install, bundle with tsdown, collect production dependencies ---
FROM node:${NODE_VERSION}-alpine${ALPINE_VERSION} AS build
ARG PNPM_VERSION=12.25.1
RUN npm install --global "pnpm@${PNPM_VERSION}" && npm cache clean --force
# CI=1: no prompts, no git hooks.
ENV CI=1 LEFTHOOK=0
WORKDIR /repo

# Manifests first so the install layer is cached until dependencies change. The
# frozen lockfile needs every workspace's package.json, even the ones not installed.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/config/package.json packages/config/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY infra/cdk/package.json infra/cdk/
COPY e2e/package.json e2e/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store --filter "@boilerplate/api..."

COPY packages/config packages/config
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY apps/api apps/api

# Source map upload (optional): pass SENTRY_ORG / SENTRY_PROJECT / SENTRY_RELEASE as
# build args and the token as a build secret, so it never lands in a layer:
#   docker build --secret id=sentry_auth_token,env=SENTRY_AUTH_TOKEN ...
ARG SENTRY_ORG
ARG SENTRY_PROJECT
ARG SENTRY_RELEASE
RUN --mount=type=secret,id=sentry_auth_token,env=SENTRY_AUTH_TOKEN \
    pnpm --filter @boilerplate/api build

# Only `dependencies` (externals of the bundle); workspace packages are inlined.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm --filter @boilerplate/api deploy --prod --store-dir /pnpm/store /out

# --- runtime: Node, the bundle, production node_modules, migrations ---
FROM node:${NODE_VERSION}-alpine${ALPINE_VERSION} AS runtime
ARG SENTRY_RELEASE
ENV NODE_ENV=production \
    API_PORT=3000 \
    SENTRY_RELEASE=${SENTRY_RELEASE}
WORKDIR /app

# Owned by root and read-only for the app user.
COPY --from=build /out/package.json ./package.json
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /repo/apps/api/dist ./dist
# dist/migrate.mjs resolves its migrations folder as ../migrations.
COPY packages/db/migrations ./migrations

# The `node` user (uid 1000) ships with the official image.
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--enable-source-maps", "dist/server.mjs"]
