#!/bin/sh
# Syncs node_modules (container volumes, never the host's macOS binaries) with the
# bind-mounted lockfile, then runs the service command. A no-op when nothing changed.
set -e
dev-install
exec "$@"
