# Conventional commits (qoomon) with release-please

Commit messages follow the convention in https://gist.github.com/qoomon/5dfcdf8eec66a051ecd85625518cfd13: `<type>(<optional scope>): <description>`, with a fixed set of types (`feat fix refactor perf style test docs build ops chore`) and scopes (`web api db shared config infra docker deps`). That makes history readable and machine-parseable, so versions and the changelog can be generated. release-please keeps a release PR open with the next version (breaking → major, `feat` → minor, otherwise patch) and `CHANGELOG.md`. Merging that PR creates the tag and the GitHub Release.

The convention is enforced, not just written down. commitlint (`packages/config/src/commitlint.ts`) checks every message in a Lefthook `commit-msg` hook and every PR title in CI. `main` takes squash merges only, so the PR title becomes the commit on `main`.

## Considered options

- **Plain Conventional Commits types** (`ci`, `revert`, ...): the qoomon variant splits `ops` (infrastructure, deployment) from `build` (build tools, CI, dependencies), which fits a repo that owns its infrastructure.
- **Free-form messages with hand-written changelogs**: nothing reliably records what shipped. Rejected.
- **semantic-release**: publishes on every merge. release-please batches changes into a release PR that people review.

## Consequences

- Scopes are a closed list. Add new ones to `commitScopes` in `packages/config/src/commitlint.ts`.
- Releases record what shipped; they don't trigger deploys. Every merge to `main` deploys to staging.
- Full guide: [docs/standards/git-workflow.md](../standards/git-workflow.md).
