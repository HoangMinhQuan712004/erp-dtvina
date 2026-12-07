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
# The server reads the client's locale files for the words of notices (server/shared/client-words.ts); those files import
# through the `#components/...` and `#extensions/...` specifiers, which Node resolves from the `imports` of the package.json
# next to them. The build leaves `imports` out of dist/package.json, so every such load failed in the image and a notice
# named a catalog by its key ("Lần nhập #66 đã xong: customer"). Copy the field over.
node -e "
const fs = require('fs');
const source = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const dist = JSON.parse(fs.readFileSync('dist/package.json', 'utf8'));
dist.imports = source.imports;
fs.writeFileSync('dist/package.json', JSON.stringify(dist, null, 2) + '\n');
"
docker build --platform linux/amd64 --build-arg DIST=prebuilt -t "superbai/erp:${sha}" .
docker image ls "superbai/erp:${sha}" --format 'built {{.Repository}}:{{.Tag}} {{.Size}}'

# The image must carry no configuration, secret or data.
if docker run --rm --entrypoint sh "superbai/erp:${sha}" -c 'ls -A /app; test ! -e /app/config.yml && test ! -e /app/.env && test ! -e /app/database.sqlite && test -z "$(ls -A /app/storage)"'; then
  echo "image check: no config.yml, .env, database or storage content"
else
  echo "image check FAILED" >&2
  exit 1
fi
