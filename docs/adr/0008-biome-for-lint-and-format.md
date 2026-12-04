# Biome for linting and formatting

Biome is the only linter and formatter. One fast tool with one config (`packages/config/biome.json`, extended by the root `biome.json`) means style is never debated in review, the pre-commit hook stays quick, and there are no plugin version conflicts. The config is strict: the recommended rules plus kebab-case file names, no default exports (except in `*.config.ts`), no barrel files, `import type` for types, and no `any`.

## Considered options

- **ESLint + Prettier**: a larger rule ecosystem (React hooks, import plugins), but not worth two tools, two configs, the friction between them and slower runs. Where a rule Biome lacks matters, a test enforces it instead. For example, `apps/api/src/modules/module-layers.test.ts` checks the module layering.

## Consequences

- `pnpm format` applies fixes; `pnpm lint` checks without writing. Lefthook runs Biome on staged files before each commit.
- The shared config excludes generated files (`**/*.gen.ts`, `**/migrations/meta`).
