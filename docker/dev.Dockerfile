# Development image shared by the api and web Compose services.
# The repo is bind-mounted at /app at runtime; this image only provides Node, pnpm
# and a warm install of the app workspaces' dependencies (not infra/cdk).
# Keep NODE_VERSION equal to .nvmrc (scripts/node-pin.test.ts enforces it).
ARG NODE_VERSION=26.14.0
FROM node:${NODE_VERSION}-trixie-slim

# Node 25+ ships without Corepack. pnpm switches itself to the version in
# package.json#packageManager, so this bootstrap version only needs to be recent.
ARG PNPM_VERSION=12.25.1
RUN npm install --global "pnpm@${PNPM_VERSION}" && npm cache clean --force

ENV PNPM_STORE_DIR=/pnpm/store
# Git hooks belong to the host checkout; never install them from a container.
ENV LEFTHOOK=0
WORKDIR /app

# Manifests first so the install layer is cached until dependencies change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/config/package.json packages/config/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY infra/cdk/package.json infra/cdk/
COPY e2e/package.json e2e/
COPY docker/dev-install.sh /usr/local/bin/dev-install
RUN dev-install

COPY docker/dev-entrypoint.sh /usr/local/bin/dev-entrypoint
ENTRYPOINT ["dev-entrypoint"]
