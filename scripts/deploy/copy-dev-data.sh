#!/usr/bin/env bash
# Copies the development data (SQLite + stored files) into the running stack of one environment.
#
#   scripts/deploy/copy-dev-data.sh <env> [extra copy-dev-data.mjs options]
#
# The stack (db, storage) must be up and the application must have started once (it made the schema). Stop the
# application first (`docker compose ... stop app`): it must not write while the tables are emptied and refilled.
# Reads the environment's secrets from /srv/erp/<env>/.env without printing them; also makes the environment use the
# development server's master keys and web-push key, so what is encrypted in the copied rows still opens and the
# browsers already subscribed keep receiving pushes (`--adopt-keys`, once, before the first start with real data).
set -euo pipefail

env_name="${1:?usage: copy-dev-data.sh <env> [options]}"
shift || true
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
envfile="/srv/erp/${env_name}/.env"
[ -r "$envfile" ] || { echo "$envfile not found" >&2; exit 1; }

get() { grep -E "^$1=" "$envfile" | head -1 | cut -d= -f2-; }

if [ "${1:-}" = "--adopt-keys" ]; then
  shift
  # The development keys: config.yml `secrets.keys[0]` and `push.privateKey`.
  python3 - "$root/config.yml" "$envfile" <<'PY'
import re, sys
cfg = open(sys.argv[1]).read()
version = re.search(r"secrets:\s*\n\s*keys:\s*\n\s*- version: (\d+)\s*\n\s*key: (\S+)", cfg)
push = re.search(r"^push:\s*\n\s*privateKey: (\S+)", cfg, re.M)
if not version or not push:
    sys.exit("development keys not found in config.yml")
env = open(sys.argv[2]).read().splitlines()
def put(lines, name, value):
    out = [l for l in lines if not l.startswith(name + "=")]
    out.append(f"{name}={value}")
    return out
env = put(env, "SECRETS_KEYS", f"{version.group(1)}:{version.group(2)}")
env = put(env, "WEB_PUSH_PRIVATE_KEY", push.group(1))
open(sys.argv[2], "w").write("\n".join(env) + "\n")
print("The environment now uses the development master key and web-push key.")
PY
  exit 0
fi

project="erp-${env_name}"
ip_of() { docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "${project}-$1-1"; }
db_ip="$(ip_of db)"
storage_ip="$(ip_of storage)"
[ -n "$db_ip" ] && [ -n "$storage_ip" ] || { echo "db or storage of $project is not running" >&2; exit 1; }

cd "$root"
PG_URL="postgres://$(get POSTGRES_USER):$(get POSTGRES_PASSWORD)@${db_ip}:5432/$(get POSTGRES_DB)" \
S3_ENDPOINT="http://${storage_ip}:9000" \
S3_BUCKET="$(get S3_BUCKET)" \
S3_ACCESS_KEY_ID="$(get S3_ACCESS_KEY_ID)" \
S3_SECRET_ACCESS_KEY="$(get S3_SECRET_ACCESS_KEY)" \
  node scripts/deploy/copy-dev-data.mjs --yes "$@"
