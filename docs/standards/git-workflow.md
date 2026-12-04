# Git workflow

Background: [ADR-0009, conventional commits with release-please](../adr/0009-commit-convention-and-release-please.md).

## Trunk-based development

- `main` is always deployable: every merge deploys to staging ([docs/deploy.md](../deploy.md)).
- Work on short-lived branches off `main` and open a PR early. Keep PRs small enough to review in one sitting; split large features behind small, safe steps (see the expand/contract policy in [database.md](database.md#expand-then-contract)).
- PRs are **squash-merged**, so the PR title becomes the one commit on `main`. That's why CI checks the PR title against the commit convention (`.github/workflows/pr-title.yml`). Commits on your branch should follow it too (the hook checks them), but only the title lands on `main`.
- Fill in the PR template (`.github/pull_request_template.md`). CODEOWNERS (`.github/CODEOWNERS`) requests reviewers by path; replace its placeholder owners with your team.

### Repository settings (once per project)

These are GitHub settings, not files, so set them when the repository is created (Settings > General and Settings > Rules):

- **Pull requests:** allow squash merging only; turn off merge commits and rebase merging. Default the squash commit message to the PR title.
- **Ruleset (or branch protection) for `main`:** require a pull request with one approval, require the status checks "Lint, typecheck, test, build", "Dependency audit" and "Conventional PR title" to pass, and block force pushes and deletion.
- **Security:** turn on Dependabot alerts and secret scanning (with push protection).

## Git hooks

`pnpm install` installs [Lefthook](https://lefthook.dev) hooks from `lefthook.yml`:

| Hook | What it runs |
| ---- | ------------ |
| pre-commit | Biome fixes and checks the staged files, and re-stages the fixes |
| commit-msg | commitlint checks the message |
| pre-push | `pnpm typecheck` |

Don't skip the hooks. If one fails, fix the cause. CI runs the same checks, so skipping only moves the failure later.

## Commit messages

The convention follows https://gist.github.com/qoomon/5dfcdf8eec66a051ecd85625518cfd13 and is enforced by commitlint with the config in `packages/config/src/commitlint.ts`.

```
<type>(<optional scope>)<optional !>: <description>

<optional body>

<optional footer>
```

### Types

| Type | Use it for |
| ---- | ---------- |
| `feat` | Adding, changing or removing a feature of the API or the UI |
| `fix` | Fixing a bug in a feature |
| `refactor` | Restructuring code without changing behavior |
| `perf` | A refactor that makes things faster |
| `style` | Formatting and whitespace only, no change in behavior |
| `test` | Adding or correcting tests |
| `docs` | Documentation only |
| `build` | Build tools, dependencies, project version |
| `ops` | Infrastructure as code, deployment, CI/CD, backups, monitoring, recovery |
| `chore` | Anything else, such as `.gitignore` |

### Scope

Optional. When used, it must be one of `web`, `api`, `db`, `shared`, `config`, `infra`, `docker`, `deps`. Add a project scope to `commitScopes` in `packages/config/src/commitlint.ts`. Never put an issue number in the scope: issue references go in the footer.

### Description

- Imperative, present tense: "add", not "added", "adds" or "adding". commitlint rejects a first word ending in `-ed`, `-ing` or `-s` (with exceptions for words like "embed" or "address").
- Starts with a lowercase letter and has no trailing period.
- The whole header is at most 100 characters.
- Say what changes from the reader's point of view: `feat(api): let users attach files to notes`, not `feat(api): new endpoint`.

### Body

Optional. Explain the motivation for the change and how it differs from the previous behavior, also in the imperative. Wrap lines at 100 characters.

### Footer

Optional, except for breaking changes. Reference issues here (`Closes #123`, `Refs #45`) and add trailers such as `Co-Authored-By:`.

### Breaking changes

Put `!` before the colon: `feat(api)!: remove the v1 routes`. When the header alone doesn't explain what breaks or how to migrate, add a footer that starts exactly with `BREAKING CHANGE: ` (commitlint rejects variants such as `Breaking change:`). A multi-line note is followed by a blank line.

A breaking change is anything that forces others to change: an API response shape, a removed route, a required new env variable, a migration the running version can't handle.

### Examples

```
feat(web): show attachment size in the notes list

fix(api): return 404 instead of 500 for a malformed note id

refactor(db): move timestamp columns into a helper

ops(infra): add a free-storage alarm for the database

build(deps): update drizzle-orm to 0.45.4

feat(api)!: paginate GET /api/notes

BREAKING CHANGE: the response is now { items, nextCursor } instead of an array.

Closes #42
```

Git's default merge (`Merge branch '...'`) and revert (`Revert "..."`) messages are accepted as they are.

## Releases

release-please (`.github/workflows/release-please.yml`, config `release-please-config.json`) reads the commits on `main` and keeps a release PR titled `chore: release x.y.z` up to date. A breaking change bumps the major version, `feat` the minor version, anything else the patch version. The PR updates `package.json`, `.release-please-manifest.json` and `CHANGELOG.md` (features, fixes, performance, refactoring and docs get changelog sections; the other types are hidden). Merging it tags `vX.Y.Z` and creates the GitHub Release. Releases don't deploy anything. See [docs/deploy.md](../deploy.md#releases).

## Dependency updates

Renovate (`renovate.json`) opens grouped PRs weekly: all non-major updates together, majors separately, and Node (`.nvmrc`, `engines`, Docker base images) as one group. It waits until a version is 3 days old and commits as `build(deps): ...`. Review and merge them like any PR.
