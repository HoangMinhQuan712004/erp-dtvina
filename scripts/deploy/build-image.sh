#!/usr/bin/env bash
# Builds the application image superbai/erp:<git-sha> from COMMITTED code, never from the working directory, which
# may hold unfinished edits. A separate worktree at the commit gets `pnpm install --frozen-lockfile` and `pnpm build`,
# then `docker build --build-arg DIST=prebuilt` packages its dist/. Heavy: run under the shared lock.
#
#   flock /tmp/erp2-heavy.lock scripts/deploy/build-image.sh [commit]      (default: HEAD)
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
build_dir="${ERP_BUILD_DIR:-/root/jobs/erp-build}"
sha="$(git -C "$root" rev-parse --short=8 "${1:-HEAD}")"
full="$(git -C "$root" rev-parse "${1:-HEAD}")"

if [ -d "$build_dir/.git" ] || [ -f "$build_dir/.git" ]; then
  git -C "$build_dir" checkout --detach --force "$full"
else
  git -C "$root" worktree add --detach "$build_dir" "$full"
fi
cd "$build_dir"
pnpm install --frozen-lockfile
pnpm build --target linux-x64 --node-version 24
docker build --platform linux/amd64 --build-arg DIST=prebuilt -t "superbai/erp:${sha}" .
docker image ls "superbai/erp:${sha}" --format 'built {{.Repository}}:{{.Tag}} {{.Size}}'

# The image must carry no configuration, secret or data.
if docker run --rm --entrypoint sh "superbai/erp:${sha}" -c 'ls -A /app; test ! -e /app/config.yml && test ! -e /app/.env && test ! -e /app/database.sqlite && test -z "$(ls -A /app/storage)"'; then
  echo "image check: no config.yml, .env, database or storage content"
else
  echo "image check FAILED" >&2
  exit 1
fi
