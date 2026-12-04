#!/bin/sh
# Installs what the api and web dev servers need: both apps and the workspace
# packages they depend on. Skips infra/cdk (aws-cdk-lib is large). pnpm always installs the
# root devDependencies too; LEFTHOOK=0 keeps lefthook from touching the host's git hooks.
set -e
exec pnpm install --frozen-lockfile --prefer-offline --store-dir "${PNPM_STORE_DIR}" \
  --filter "@boilerplate/api..." --filter "@boilerplate/web..."
