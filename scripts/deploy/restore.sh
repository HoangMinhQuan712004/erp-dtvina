#!/bin/sh
# Restores a backup made by backup.sh and checks the result against the backup's summary.txt and objects.txt.
#
#   restore.sh <env> <backup dir> --into <name> [--keep]
#       Restore test: starts a throwaway PostgreSQL and RustFS (containers erp-restoretest-<name>-db / -storage, own
#       network), restores into them, compares, then removes containers and volumes (unless --keep). The running
#       environment is not touched.
#   restore.sh <env> <backup dir> --confirm-overwrite <env>
#       Restores INTO the environment's own db and storage services, replacing database content and putting the
#       objects back. Refused unless the confirmation names the same <env> and its `app` container is stopped
#       (docker compose -p erp-<env> -f deploy/compose.yml --env-file /srv/erp/<env>/.env stop app).
#       Configuration is not copied back: the backup's config/ holds the files to put in /srv/erp/<env>/ by hand.
set -eu
LIB_DIR=$(cd "$(dirname "$0")" && pwd)
. "$LIB_DIR/backup-lib.sh"

ENV_NAME=${1:?usage: restore.sh <env> <backup dir> (--into <name> | --confirm-overwrite <env>)}
DIR=${2:?backup directory missing}
shift 2
MODE= ARG= KEEP=
while [ $# -gt 0 ]; do
  case "$1" in
    --into) MODE=into; ARG=${2:?--into needs a name}; shift 2 ;;
    --confirm-overwrite) MODE=live; ARG=${2:?--confirm-overwrite needs the environment name}; shift 2 ;;
    --keep) KEEP=1; shift ;;
    *) echo "restore: unknown argument $1" >&2; exit 2 ;;
  esac
done
[ -n "$MODE" ] || { echo "restore: choose --into <name> (throwaway) or --confirm-overwrite $ENV_NAME" >&2; exit 2; }
DIR=$(cd "$DIR" && pwd)
for f in db.dump files.tar summary.txt objects.txt SHA256SUMS config/.env meta.txt; do
  [ -f "$DIR/$f" ] || { echo "restore: $DIR/$f missing, not a complete backup" >&2; exit 1; }
done
(cd "$DIR" && sha256sum -c --quiet SHA256SUMS) || { echo "restore: checksum mismatch, the backup is damaged" >&2; exit 1; }

CONF=$DIR/config/.env
PG_USER=$(value POSTGRES_USER "$CONF"); PG_USER=${PG_USER:-erp}
PG_DB=$(value POSTGRES_DB "$CONF"); PG_DB=${PG_DB:-erp}
PG_PASS=$(value POSTGRES_PASSWORD "$CONF")
BUCKET=$(value S3_BUCKET "$CONF"); BUCKET=${BUCKET:-erp-files}
S3_KEY=$(value S3_ACCESS_KEY_ID "$CONF"); S3_SECRET=$(value S3_SECRET_ACCESS_KEY "$CONF")
IMAGE=$(value image "$DIR/meta.txt")
SCRATCH=$(mktemp -d "${TMPDIR:-/var/tmp}/erp-restore.XXXXXX")
started=$(date +%s)

cleanup() {
  rm -rf "$SCRATCH"
  if [ "$MODE" = into ] && [ -z "$KEEP" ]; then
    docker rm -f -v "erp-restoretest-$ARG-db" "erp-restoretest-$ARG-storage" >/dev/null 2>&1 || true
    docker network rm "erp-restoretest-$ARG" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

if [ "$MODE" = into ]; then
  NET=erp-restoretest-$ARG
  DB=erp-restoretest-$ARG-db
  docker network create "$NET" >/dev/null
  docker run -d --name "$DB" --network "$NET" --network-alias db --memory 512m -e POSTGRES_USER="$PG_USER" -e POSTGRES_PASSWORD="$PG_PASS" -e POSTGRES_DB="$PG_DB" postgres:17-alpine >/dev/null
  docker run -d --name "erp-restoretest-$ARG-storage" --network "$NET" --network-alias storage --memory 256m -e RUSTFS_ACCESS_KEY="$S3_KEY" -e RUSTFS_SECRET_KEY="$S3_SECRET" -e RUSTFS_VOLUMES=/data -e RUSTFS_ADDRESS=:9000 -e RUSTFS_CONSOLE_ENABLE=false rustfs/rustfs:1.0.7 >/dev/null
  # The postgres image restarts once after initialising; wait until a real connection works twice in a row.
  n=0; ok=0
  until [ "$ok" -ge 2 ]; do
    if docker exec "$DB" pg_isready -q -U "$PG_USER" -d "$PG_DB" 2>/dev/null; then ok=$((ok + 1)); else ok=0; fi
    n=$((n + 1)); [ "$n" -lt 60 ] || { echo "restore: temporary PostgreSQL did not start" >&2; exit 1; }
    sleep 1
  done
  ENDPOINT=http://storage:9000
else
  [ "$ARG" = "$ENV_NAME" ] || { echo "restore: refusing to overwrite erp-$ENV_NAME: the confirmation must name it ('--confirm-overwrite $ENV_NAME')" >&2; exit 1; }
  if [ -n "$(docker ps -q --filter "label=com.docker.compose.project=erp-$ENV_NAME" --filter label=com.docker.compose.service=app)" ]; then
    echo "restore: the app of erp-$ENV_NAME is running; stop it first (compose stop app)" >&2; exit 1
  fi
  DB=$(container_of "$ENV_NAME" db)
  [ -n "$DB" ] && [ -n "$(container_of "$ENV_NAME" storage)" ] || { echo "restore: db or storage of erp-$ENV_NAME is not running" >&2; exit 1; }
  NET=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}' "$DB")
  ENDPOINT=http://storage:9000
fi

echo "restore: database"
docker exec -i "$DB" sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" pg_restore -U '$PG_USER' -d '$PG_DB' --no-owner --clean --if-exists --single-transaction -x" < "$DIR/db.dump"

echo "restore: bucket"
mkdir -m 700 "$SCRATCH/files" "$SCRATCH/check"
tar -xf "$DIR/files.tar" -C "$SCRATCH/files"
bucket_run "$IMAGE" "$NET" "$ENDPOINT" "$BUCKET" "$S3_KEY" "$S3_SECRET" "$SCRATCH/files" push /data > /dev/null

echo "restore: comparing with the summary of the backup"
status=0
db_summary "$DB" "$PG_USER" "$PG_DB" > "$SCRATCH/db.now"
grep -v '^bucket ' "$DIR/summary.txt" | LC_ALL=C sort > "$SCRATCH/db.then"
if diff "$SCRATCH/db.then" "$SCRATCH/db.now" > "$SCRATCH/db.diff"; then
  echo "  database: $(grep -c '^table ' "$SCRATCH/db.now") tables, every row count equal; $(grep "^ledger " "$SCRATCH/db.now")"
else
  echo "  database: DIFFERENT"; cat "$SCRATCH/db.diff"; status=1
fi
bucket_run "$IMAGE" "$NET" "$ENDPOINT" "$BUCKET" "$S3_KEY" "$S3_SECRET" "$SCRATCH/check" list > "$SCRATCH/objects.now" 2>/dev/null
if [ "$MODE" = live ]; then
  # Objects the backup does not name may exist in the live bucket (restore only adds); compare what the backup has.
  grep -Fxf "$DIR/objects.txt" "$SCRATCH/objects.now" | LC_ALL=C sort > "$SCRATCH/objects.same"
  cmp -s "$SCRATCH/objects.same" "$DIR/objects.txt" && echo "  bucket: all $(wc -l < "$DIR/objects.txt") objects equal (sha256)" || { echo "  bucket: DIFFERENT"; status=1; }
else
  cmp -s "$SCRATCH/objects.now" "$DIR/objects.txt" && echo "  bucket: $(wc -l < "$DIR/objects.txt") objects, $(awk '{s += $2} END {print s + 0}' "$DIR/objects.txt") bytes, every sha256 equal" || { echo "  bucket: DIFFERENT"; diff "$DIR/objects.txt" "$SCRATCH/objects.now" | head -20; status=1; }
fi
echo "restore: $([ "$status" = 0 ] && echo OK || echo FAILED) in $(($(date +%s) - started)) s"
exit $status
