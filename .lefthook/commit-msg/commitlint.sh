#!/bin/sh
# $1 is the path of the commit message file. A script (not `run: ... {1}`) keeps it one
# argument: lefthook's {1} template splits paths that contain spaces.
exec pnpm exec commitlint --edit "$1"
