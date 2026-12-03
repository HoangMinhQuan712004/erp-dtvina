#!/usr/bin/env bash
# Creates /srv/erp/<env>/ for a new environment: .env with fresh passwords and keys, config.yml from
# deploy/config.example.yml, admin.txt with the first administrator's password. Refuses to touch an existing
# directory. Prints no secret.
#
#   scripts/deploy/new-env.sh staging 13400 [public-origin]
#
# Mail: when the development checkout has a mailer in config.yml and its password in .env.local, the same sender is
# copied (SMTP only); otherwise the MAILERS_SYSTEM_* lines are left empty for you to fill in.
set -euo pipefail

env_name="${1:?usage: new-env.sh <env> <app-port> [public-origin]}"
port="${2:?usage: new-env.sh <env> <app-port> [public-origin]}"
origin="${3:-http://127.0.0.1:${port}}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
dir="/srv/erp/${env_name}"
tag="${ERP_TAG:-$(git -C "$root" rev-parse --short=8 HEAD)}"

if [ -e "$dir/.env" ]; then
  echo "$dir/.env already exists; refusing to overwrite." >&2
  exit 1
fi
umask 077
mkdir -p "$dir"

# A /24 in 10.77.0.0/16 that overlaps no existing Docker network, for this environment's pinned compose network.
used_nets="$(docker network inspect $(docker network ls -q) --format '{{range .IPAM.Config}}{{.Subnet}} {{end}}' 2>/dev/null || true)"
net_subnet="$(USED="$used_nets" python3 - <<'PY'
import ipaddress, os
used = [ipaddress.ip_network(x) for x in os.environ["USED"].split() if ":" not in x]
for n in range(1, 255):
    c = ipaddress.ip_network(f"10.77.{n}.0/24")
    if not any(c.overlaps(u) for u in used):
        print(c); break
PY
)"
[ -n "$net_subnet" ] || { echo "No free Docker subnet found." >&2; exit 1; }

gen() { openssl rand -hex "${1:-24}"; }
admin_password="$(gen 12)"

dev_get() { # value of a top-level mailers.system key from the development config.yml
  awk -v k="$1" '/^mailers:/{m=1;next} m&&/^  system:/{s=1;next} s&&/^[^ ]/{exit} s&&$1==k":"{sub(/^[^:]*: */,"");gsub(/^["'\'']|["'\'']$/,"");print;exit}' "$root/config.yml" 2>/dev/null || true
}
mail_host="$(dev_get host)"
mail_port="$(dev_get port)"
mail_secure="$(dev_get secure)"
mail_from="$(dev_get from)"
mail_user="$(awk '/^mailers:/{m=1;next} m&&/^    auth:/{a=1;next} a&&$1=="user:"{print $2;exit}' "$root/config.yml" 2>/dev/null || true)"
mail_pass="$(grep -E '^MAILERS_SYSTEM_PASSWORD=' "$root/.env.local" 2>/dev/null | head -1 | cut -d= -f2- || true)"

{
  echo "ENV_DIR=$dir"
  echo "ERP_TAG=$tag"
  echo "APP_PORT=$port"
  echo "NET_SUBNET=$net_subnet"
  echo "AUTH_TRUSTED_PROXIES=$net_subnet"
  echo "APP_BASE_PATH=/main"
  echo "APP_PUBLIC_ORIGIN=$origin"
  echo "POSTGRES_DB=erp"
  echo "POSTGRES_USER=erp"
  echo "POSTGRES_PASSWORD=$(gen)"
  echo "REDIS_PASSWORD=$(gen)"
  echo "S3_ACCESS_KEY_ID=$(gen 10)"
  echo "S3_SECRET_ACCESS_KEY=$(gen 24)"
  echo "S3_BUCKET=erp-files"
  echo "SECRETS_KEYS=1:$(gen 32)"
  echo "WEB_PUSH_PRIVATE_KEY=$(gen 32)"
  echo "WEB_PUSH_CONTACT=mailto:${mail_user:-admin@example.com}"
  echo "INITIAL_ADMIN_USERNAME=admin"
  echo "INITIAL_ADMIN_EMAIL=${mail_user:-admin@example.com}"
  echo "INITIAL_ADMIN_PASSWORD=$admin_password"
  if [ -n "$mail_host" ] && [ -n "$mail_pass" ]; then
    echo "MAILERS_SYSTEM_PROVIDER=smtp"
    echo "MAILERS_SYSTEM_HOST=$mail_host"
    echo "MAILERS_SYSTEM_PORT=${mail_port:-465}"
    echo "MAILERS_SYSTEM_SECURE=${mail_secure:-true}"
    echo "MAILERS_SYSTEM_USER=$mail_user"
    echo "MAILERS_SYSTEM_PASSWORD=$mail_pass"
    echo "MAILERS_SYSTEM_FROM=$mail_from"
  fi
} > "$dir/.env"

sed "s/erp-staging/erp-${env_name}/g" "$root/deploy/config.example.yml" > "$dir/config.yml"
printf 'username: admin\npassword: %s\n' "$admin_password" > "$dir/admin.txt"
chmod 600 "$dir/.env" "$dir/config.yml" "$dir/admin.txt"
# The container runs as uid 1000 (node) and reads config.yml through a read-only bind mount.
chown 1000:1000 "$dir/config.yml"
echo "Created $dir (.env, config.yml, admin.txt; mode 600). Image tag ${tag}, port ${port}."
if [ -z "$mail_pass" ] || [ -z "$mail_host" ]; then
  echo "No mailer was found to copy: add the MAILERS_SYSTEM_* lines to $dir/.env." >&2
fi
