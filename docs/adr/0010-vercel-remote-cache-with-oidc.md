# Vercel Remote Cache, signed in with OIDC

Turborepo's remote cache is part of the setup, not optional: tasks that already ran in CI or on a teammate's machine replay instead of running again. The provider is Vercel Remote Cache, which is free on all plans and doesn't require hosting on Vercel. CI signs in with GitHub OIDC through `vercel/setup-turborepo-remote-cache-action`, so no long-lived Turborepo token is stored, the same keyless approach as for AWS. Artifacts are signed with an HMAC key (`remoteCache.signature` in `turbo.json`, key in `TURBO_REMOTE_CACHE_SIGNATURE_KEY`). An artifact that fails verification counts as a cache miss, so a tampered artifact is never restored.

## Considered options

- **No remote cache**: every PR rebuilds and retests every affected workspace from scratch. Rejected.
- **Vercel with a stored `TURBO_TOKEN`**: a long-lived credential in GitHub secrets. OIDC avoids it.
- **Self-hosting a server that implements the Remote Cache API** (for example in the project's AWS account): full control, but one more service to run. Documented as an alternative ([docs/upgrade-paths.md](../upgrade-paths.md)), not built.

## Consequences

- The cache only makes runs faster and never decides whether they pass. Fork PRs (no secrets, no OIDC token) run without it, and a failed sign-in doesn't fail the job.
- Turborepo stores task logs in cache artifacts and replays them elsewhere, so tasks must never print secrets ([docs/standards/ci.md](../standards/ci.md)).
- Developers join with `turbo login` and `turbo link` and export the signature key. `pnpm run doctor` warns when either is missing.
