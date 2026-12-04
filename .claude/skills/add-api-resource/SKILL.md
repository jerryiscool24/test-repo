---
name: add-api-resource
description: Add a new API resource as a full slice (shared schema, table, migration, API module, query hooks, UI, integration tests) following the notes example. Use when adding a new entity, resource, CRUD feature or endpoint group.
---

# Add an API resource

Build the resource as one **slice** through every layer, shaped exactly like the notes example. For each layer, open the notes file named in the step, mirror its structure and comments, and rename `note`/`notes` to the new resource. The rules behind each layer live in `docs/standards/api.md`, `web.md`, `database.md` and `testing.md`; read the one for a layer before writing it.
<!-- no-example: -->
<!-- no-example: This project was created without the example feature, so the notes files named below aren't in it: read them in the template repository ({{templateUrl}}), at the same paths. Wire the new resource where the notes example was wired (`apps/api/src/app.ts`, `packages/db/src/schema.ts`, `apps/web/src/features/auth/user-menu.tsx`). -->

Pick the names first and use them everywhere: singular `<name>` and plural `<names>` in kebab-case for files and URLs (`time-entry`, `/api/time-entries`), camelCase in TypeScript, snake_case for the table. Resources belong to the signed-in user (an `ownerId`) unless the request says otherwise.

## 1. Shared schema

Mirror `packages/shared/src/notes.ts` in `packages/shared/src/<names>.ts`: the resource schema (dates as `z.iso.datetime()`), the page schema, the list query (`paginationQuerySchema` with a `z.uuid()` cursor), the params schema, create and update schemas with input **and** output types, and max-length constants the UI can reuse. Add the subpath export `"./<names>": "./src/<names>.ts"` to `packages/shared/package.json`.

Done when `pnpm --filter @boilerplate/shared typecheck` passes.

## 2. Table

Mirror `packages/db/src/schema/notes.ts` in `packages/db/src/schema/<names>.ts`: `id()`, `ownerId` referencing `user.id` with cascade, the columns, `...timestamps()`, and an `(owner_id, id desc)` index for the list query. Spread the module into `schema` in `packages/db/src/schema.ts`.

Done when `pnpm --filter @boilerplate/db typecheck` passes.

## 3. Migration

Call the Skill tool with `add-migration` and run it for the new table, naming the migration `add_<names>`. A new table is an expand migration.

Done when the add-migration skill's own steps are done.

## 4. API module

Mirror `apps/api/src/modules/notes/` in `apps/api/src/modules/<names>/`:

- `<names>-repo.ts`: Drizzle only, every query scoped by `ownerId`, exports the row type.
- `<names>-service.ts`: maps rows to the shared schema (ISO dates), throws `NotFoundError("<Name> not found")` for missing and foreign records alike, imports the repo as `import * as <names>Repo`.
- `<names>-routes.ts`: `requireAuth`, `validate(...)` with the shared schemas, 201 on create, 204 on delete.

Mount it in `apps/api/src/app.ts` by adding `.route("/<names>", <names>Routes({ auth, db: deps.db }))` to the existing chain. Keep the file names exactly `<names>-routes/-service/-repo.ts`: `apps/api/src/modules/module-layers.test.ts` checks the layer rules by those suffixes.

Done when `pnpm --filter @boilerplate/api typecheck` and `pnpm --filter @boilerplate/api test` pass.

## 5. Typed query hooks

Mirror `apps/web/src/features/notes/notes-queries.ts` in `apps/web/src/features/<names>/<names>-queries.ts`: a `<names>Keys` object, list `infiniteQueryOptions`, detail `queryOptions`, and create/update/delete mutations that set the detail cache and invalidate the list. Every request goes through `parseResponse(apiClient.api.<names>...)`, so the types come from the API.

Done when `pnpm --filter @boilerplate/web typecheck` passes.

## 6. UI

Mirror the rest of `apps/web/src/features/notes/` (list, detail, form validated with the shared create schema, new/edit forms, not-found) and the thin routes in `apps/web/src/routes/_authenticated/notes/` (`index`, `new`, `$<name>Id/index`, `$<name>Id/edit`, each loader prefetching). Leave out the attachments panel in `note-detail.tsx`: it belongs to notes. Add a link next to "Notes" in `apps/web/src/features/auth/user-menu.tsx`. Then regenerate the route tree:

```sh
pnpm --filter @boilerplate/web build
```

Done when the build passes and `apps/web/src/route-tree.gen.ts` contains the new routes.

## 7. Integration tests

Mirror `apps/api/src/modules/notes/notes.integration.test.ts` in `apps/api/src/modules/<names>/<names>.integration.test.ts`. Cover every route through HTTP: 401 for anonymous requests to each route, create/read/update/delete, pagination across pages, another user's records answering 404, and validation errors with their `details.issues` paths. Leave out the notes seed test unless you added a seed step. Arrange data with `signInAsNewUser` and the API itself; assert through responses parsed with the shared schemas.

Done when this passes (needs Postgres and MinIO: `docker compose up -d postgres minio minio-init`):

```sh
pnpm --filter @boilerplate/api test:integration <names>
```

## 8. Finish

Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration` and `pnpm build`. Done when all five pass. Commit layer by layer or as one slice, for example `feat(api): let users track time entries`.
