# Monorepo with source-consumed internal packages

Everything a project needs lives in one pnpm + Turborepo workspace: two apps (`apps/web`, `apps/api`), three packages (`packages/db`, `packages/shared`, `packages/config`) and the infrastructure (`infra/cdk`). With one repository, a single PR can change the API, its shared schemas, the database and the UI together. Every project also starts with the same layout, so people can move between projects without relearning where things go.

Internal packages are consumed as TypeScript source. Their `exports` point at `.ts` files and they have no build step, so there is nothing to rebuild or watch when a package changes, and editors jump straight to the real code. For production, tsdown bundles the API and inlines the workspace packages, and the runtime image installs only the API's production dependencies (`pnpm deploy --prod`). The web app builds to static files.

## Considered options

- **Separate repositories per app and package**: rejected. Cross-cutting changes would need coordinated releases, and the typed API contract ([ADR-0002](0002-hono-rpc-api-contract.md)) needs the web app to see the API's source types.
- **Building each package to `dist/`** (the usual library setup): rejected. It adds a build graph, watch processes and stale-output bugs for packages that are never published.

## Consequences

- Anything listed in `apps/api` `dependencies` ships in the runtime image. Workspace packages and anything tsdown bundles go in `devDependencies`.
- The web app typechecks the API's source through a TypeScript project reference (`apps/web/tsconfig.json` references `../api`, and both run `tsc -b`). This way the API's own `@/` alias resolves with the API's paths, not the web app's.
- There is no shared UI package until a second frontend exists.
- Packages use subpath exports (`@boilerplate/shared/notes`) and no index files, so each import names exactly what it uses.
