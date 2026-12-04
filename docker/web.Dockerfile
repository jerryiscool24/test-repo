# syntax=docker/dockerfile:1
# Production web image: the static build served by Nginx, which also proxies /api to
# the API container and terminates TLS (certificates from the certbot container).
# `docker build -f docker/web.Dockerfile .` from the repo root. Nginx config: infra/nginx.
# Keep NODE_VERSION equal to .nvmrc (scripts/node-pin.test.ts enforces it).
ARG NODE_VERSION=26.14.0
ARG ALPINE_VERSION=3.24
ARG NGINX_VERSION=1.30.6

# --- build: static files with Vite ---
FROM node:${NODE_VERSION}-alpine${ALPINE_VERSION} AS build
ARG PNPM_VERSION=12.25.1
RUN npm install --global "pnpm@${PNPM_VERSION}" && npm cache clean --force
ENV CI=1 LEFTHOOK=0
WORKDIR /repo

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/config/package.json packages/config/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
COPY infra/cdk/package.json infra/cdk/
COPY e2e/package.json e2e/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store --filter "@boilerplate/web..."

COPY packages/config packages/config
COPY packages/shared packages/shared
COPY apps/web apps/web
# apps/web/tsconfig.json references the API project (typed RPC client); Vite's transform
# reads that reference, so the API's tsconfig must exist. No API source is bundled.
COPY apps/api/tsconfig.json apps/api/

# Public build-time settings (baked into the bundle; never put secrets here).
# Same origin by default: Nginx proxies /api.
ARG VITE_API_URL=/
ARG VITE_SENTRY_DSN=
# Source map upload (optional): build args plus the token as a build secret:
#   docker build --secret id=sentry_auth_token,env=SENTRY_AUTH_TOKEN ...
ARG SENTRY_ORG
ARG SENTRY_PROJECT
ARG SENTRY_RELEASE
RUN --mount=type=secret,id=sentry_auth_token,env=SENTRY_AUTH_TOKEN \
    pnpm --filter @boilerplate/web build

# --- runtime: unprivileged Nginx (uid 101, listens on 8080/8443) ---
FROM nginxinc/nginx-unprivileged:${NGINX_VERSION}-alpine${ALPINE_VERSION} AS runtime

# Fills NGINX_LOCAL_RESOLVERS from /etc/resolv.conf for templates/resolver.conf.template.
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
# Extra CSP connect-src sources (templates/csp.conf.template), e.g. the S3 bucket origin.
# Defined (empty) here so envsubst always replaces it.
ENV CSP_CONNECT_SRC=""

COPY infra/nginx/nginx.conf /etc/nginx/nginx.conf
COPY infra/nginx/conf.d/ /etc/nginx/conf.d/
COPY infra/nginx/snippets/ /etc/nginx/snippets/
COPY infra/nginx/site/ /etc/nginx/site/
COPY infra/nginx/templates/ /etc/nginx/templates/
COPY --chmod=755 infra/nginx/nginx-site.sh /docker-entrypoint.d/40-nginx-site.sh
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html

# Shared with the certbot container through named volumes. Created here, owned by the
# nginx user, so fresh volumes inherit that ownership and certbot (also uid 101) can
# write certificates and challenges without root.
USER root
RUN mkdir -p /etc/letsencrypt /var/www/certbot \
    && chown 101:101 /etc/letsencrypt /var/www/certbot \
    && rm -f /etc/nginx/conf.d/default.conf
USER 101

EXPOSE 8080 8443
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/nginx-health"]
