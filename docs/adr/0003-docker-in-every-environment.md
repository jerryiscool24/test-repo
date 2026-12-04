# Docker in every environment

The system runs in containers everywhere:

- Locally, `docker compose up` starts Postgres, MinIO, Mailpit, the API and the web app.
- CI runs the integration tests against a Postgres service container and a MinIO container.
- Staging and production run the production images with Docker Compose on one EC2 instance.

A new teammate needs only Docker to get a working system. Local services behave like the deployed ones (S3 API, SMTP, Postgres 18), and the images that pass CI are the exact images that run in production.

The Node version is pinned once (`.nvmrc`, `engines`). Every Dockerfile repeats it in `ARG NODE_VERSION`, and `scripts/node-pin.test.ts` fails when they drift apart.

## Considered options

- **Installing Postgres and the other services on each laptop**: slow onboarding and "works on my machine" drift. Rejected.
- **A managed container platform (ECS, App Runner, Kubernetes)**: more cost and moving parts than a small team's first deployment needs. Compose on one instance keeps deploys easy to follow (`docker compose pull`, then `up`). Moving to a load balancer is a documented upgrade path ([docs/upgrade-paths.md](../upgrade-paths.md)).

## Consequences

- For faster feedback, developers can stop the `api` and `web` containers and run `pnpm dev` on the host while the infrastructure stays in Docker. This trades some consistency for speed. It is a supported mode, not a workaround.
- The dev containers bind-mount the repo and keep their Linux `node_modules` in volumes. A new workspace needs its `package.json` copied in `docker/dev.Dockerfile` and a volume in `compose.yaml`.
- Production images run as non-root and contain no secrets ([ADR-0007](0007-ssm-parameter-store-for-secrets.md)).
