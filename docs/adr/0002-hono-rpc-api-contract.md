# Hono RPC as the API contract

The API's route definitions are the contract. `apps/api/src/app.ts` exports `AppType`, and the web app calls the API through Hono's RPC client (`hc<AppType>` in `apps/web/src/lib/api-client.ts`), so request and response types are inferred from the real routes. A backend change that breaks the frontend fails `pnpm typecheck` instead of failing at runtime. Routes validate request bodies, query strings and params with zod schemas from `@boilerplate/shared`, and both apps import those schemas, so validation and types come from one definition.

## Considered options

- **OpenAPI spec with generated clients**: more moving parts (spec generation, client generation, keeping both in sync) and no benefit while our own web app is the only consumer. A public OpenAPI document is out of scope. `@hono/zod-openapi` can add one later without changing the routes' shape.
- **tRPC**: also typed end to end, but not plain HTTP. Its URLs and payloads are tRPC-specific, which makes curl, Nginx rules and non-TypeScript clients awkward. Hono keeps ordinary REST routes and status codes.
- **Hand-written fetch calls with shared types**: the types silently drift away from the actual handlers.

## Consequences

- Routes must be chained (`.route(...)` in `createApp`, `.get(...).post(...)` in a module), or the inferred type loses them.
- Building the app (`createApp`) is separate from starting the server (`src/server.ts`), so tests drive the same app through `app.request` with no network listener.
- Errors aren't part of the RPC types. Every error uses the one `{ error: { code, message, details? } }` body from `@boilerplate/shared/errors`, and the web app reads it with `apiErrorMessage` (`apps/web/src/lib/api-error.ts`).
