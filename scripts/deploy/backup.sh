#!/bin/sh
# Backs up one environment without stopping it:  scripts/deploy/backup.sh <env>   (env = staging, production, ...)
#
# Writes /srv/erp/<env>/backups/<YYYY-MM-DD_HHMMSS>/ (mode 700) holding
#   db.dump        pg_dump -Fc of the database, one PostgreSQL snapshot (the application keeps running)
#   files.tar      every object of the bucket (restore pushes them back under the same keys)
#   config/        .env, config.yml, admin.txt: without the master key (SECRETS_KEYS) encrypted values cannot be opened
#   summary.txt    rows of every table, ledger debit/credit/rows, bucket objects/bytes, as read at backup time
#   objects.txt    sha256, bytes, key of every object in the bucket
#   SHA256SUMS     sha256 of every file above
# Keeps the 7 newest backups and the newest backup of each of the 4 most recent weeks; deletes the rest after a
# successful run. Stops before writing anything when less than 2 GB is free. A failed run leaves no half backup.
# The result of the run (time, success, size, copied off the machine) is written to the application's database for the
# page System settings › Tình trạng hệ thống.
# Optional /srv/erp/<env>/backup.conf (mode 600): OFFSITE_COMMAND='...' runs after a good backup with the backup
# directory as $1 (off-machine copy; NOT configured yet, see .agents/rules/build-and-deploy.md).
set -eu
LIB_DIR=$(cd "$(dirname "$0")" && pwd)
. "$LIB_DIR/backup-lib.sh"

ENV_NAME=${1:?usage: backup.sh <env>}
ENV_DIR=/srv/erp/$ENV_NAME
ENV_FILE=$ENV_DIR/.env
BACKUPS=$ENV_DIR/backups
MIN_FREE_KB=$((2 * 1024 * 1024))
[ -r "$ENV_FILE" ] || { echo "backup: $ENV_FILE not readable" >&2; exit 1; }

umask 077
mkdir -p "$BACKUPS"; chmod 700 "$BACKUPS"
exec 9>"$BACKUPS/.lock"
flock -n 9 || { echo "backup: another backup of $ENV_NAME is running" >&2; exit 1; }

# From here a run that ends in an error is recorded as a failed backup (not one that only found another running).
WORK=
RECORDED=
on_exit() {
  status=$?
  [ -z "$WORK" ] || rm -rf "$WORK"
  [ "$status" -eq 0 ] || [ -n "$RECORDED" ] || record_backup false null false || true
}
trap on_exit EXIT

free=$(free_kb "$BACKUPS")
if [ "$free" -lt "$MIN_FREE_KB" ]; then
  echo "backup: only $((free / 1024)) MB free on the disk holding $BACKUPS, need 2048 MB; nothing written" >&2
  exit 1
fi

PG_USER=$(value POSTGRES_USER "$ENV_FILE"); PG_USER=${PG_USER:-erp}
PG_DB=$(value POSTGRES_DB "$ENV_FILE"); PG_DB=${PG_DB:-erp}
BUCKET=$(value S3_BUCKET "$ENV_FILE"); BUCKET=${BUCKET:-erp-files}
S3_KEY=$(value S3_ACCESS_KEY_ID "$ENV_FILE"); S3_SECRET=$(value S3_SECRET_ACCESS_KEY "$ENV_FILE")
DB=$(container_of "$ENV_NAME" db); APP=$(container_of "$ENV_NAME" app); STORAGE=$(container_of "$ENV_NAME" storage)
[ -n "$DB" ] && [ -n "$APP" ] && [ -n "$STORAGE" ] || { echo "backup: db, app or storage container of erp-$ENV_NAME is not running" >&2; exit 1; }
IMAGE=$(docker inspect -f '{{.Config.Image}}' "$APP")
NET=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}' "$DB")

STAMP=$(date +%Y-%m-%d_%H%M%S)
TARGET=$BACKUPS/$STAMP
WORK=$BACKUPS/.partial-$STAMP
mkdir -m 700 "$WORK" "$WORK/config" "$WORK/files"
started=$(date +%s)

# Database. One psql session opens a repeatable-read transaction and exports its snapshot; pg_dump reads that very
# snapshot and the row counts are read in the same session, so dump and summary describe the same instant while the
# application keeps writing. The password stays inside the container.
mkfifo "$WORK/ctl"
docker exec -i "$DB" sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -qAt -X -U '$PG_USER' -d '$PG_DB' -v ON_ERROR_STOP=1" < "$WORK/ctl" > "$WORK/session.out" 2> "$WORK/session.err" &
SESSION=$!
exec 8> "$WORK/ctl"
printf 'begin isolation level repeatable read read only;\nselect pg_export_snapshot();\n' >&8
wait_for() { # wait_for PATTERN: until the session output has a line equal to it
  n=0; until grep -qx "$1" "$WORK/session.out" 2>/dev/null || [ -s "$WORK/session.err" ]; do
    n=$((n + 1)); [ "$n" -lt 300 ] || { echo "backup: database session timed out" >&2; exit 1; }; sleep 0.1
  done
  [ ! -s "$WORK/session.err" ] || { cat "$WORK/session.err" >&2; exit 1; }
}
n=0; while [ ! -s "$WORK/session.out" ]; do n=$((n + 1)); [ "$n" -lt 300 ] || { echo "backup: no snapshot" >&2; exit 1; }; sleep 0.1; done
SNAPSHOT=$(head -n 1 "$WORK/session.out")
docker exec "$DB" sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" pg_dump -Fc --snapshot='$SNAPSHOT' -U '$PG_USER' -d '$PG_DB'" > "$WORK/db.dump"
[ -s "$WORK/db.dump" ] || { echo "backup: empty database dump" >&2; exit 1; }
{ summary_sql; echo "select 'END-OF-SUMMARY';"; } >&8
wait_for 'END-OF-SUMMARY'
printf 'commit;\n' >&8
exec 8>&-
wait "$SESSION" || true
sed -n '2,$p' "$WORK/session.out" | grep -v '^END-OF-SUMMARY$' | LC_ALL=C sort > "$WORK/summary.db"
rm -f "$WORK/ctl" "$WORK/session.out" "$WORK/session.err"

# Bucket: every object into a directory, then one tar.
bucket_run "$IMAGE" "$NET" http://storage:9000 "$BUCKET" "$S3_KEY" "$S3_SECRET" "$WORK/files" pull /data > "$WORK/objects.txt" 2> "$WORK/pull.err" || { cat "$WORK/pull.err" >&2; exit 1; }
tar -cf "$WORK/files.tar" -C "$WORK/files" .
rm -rf "$WORK/files" "$WORK/pull.err"

# Configuration and keys of the environment.
for f in .env config.yml admin.txt backup.conf; do [ -f "$ENV_DIR/$f" ] && cp -p "$ENV_DIR/$f" "$WORK/config/$f"; done

objects=$(wc -l < "$WORK/objects.txt"); bytes=$(awk '{s += $2} END {print s + 0}' "$WORK/objects.txt")
{ cat "$WORK/summary.db"; echo "bucket $objects $bytes"; } > "$WORK/summary.txt"
rm -f "$WORK/summary.db"
printf 'env=%s\nimage=%s\ntime=%s\n' "$ENV_NAME" "$IMAGE" "$STAMP" > "$WORK/meta.txt"
(cd "$WORK" && find . -type f ! -name SHA256SUMS | sort | xargs sha256sum > SHA256SUMS)

mv "$WORK" "$TARGET"
WORK=
# The backup is good from here, whatever happens to the cleanup and the off-machine copy below.
total_bytes=$(($(du -sk "$TARGET" | cut -f1) * 1024))
RECORDED=yes
record_backup true "$total_bytes" false || true
size=$(du -sh "$TARGET" | cut -f1)
echo "backup: $TARGET done in $(($(date +%s) - started)) s, $size, $(grep -c '^table ' "$TARGET/summary.txt") tables, $objects objects"

# Retention: 7 newest, plus the newest of each of the 4 most recent weeks.
keep=$(mktemp)
ls -1 "$BACKUPS" | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{6}$' | sort -r > "$keep.all"
head -n 7 "$keep.all" > "$keep"
weeks=0; last=
while read -r name; do
  week=$(date -d "$(echo "$name" | cut -c1-10)" +%G-%V)
  if [ "$week" != "$last" ]; then
    last=$week; weeks=$((weeks + 1))
    [ "$weeks" -le 4 ] && echo "$name" >> "$keep"
  fi
done < "$keep.all"
sort -u "$keep" -o "$keep"
while read -r name; do
  grep -qx "$name" "$keep" || { rm -rf "${BACKUPS:?}/$name"; echo "backup: removed old $name"; }
done < "$keep.all"
rm -f "$keep" "$keep.all"
# Partial directories of runs that were killed (older than a day).
find "$BACKUPS" -maxdepth 1 -name '.partial-*' -mmin +1440 -exec rm -rf {} + 2>/dev/null || true

OFFSITE_COMMAND=$(value OFFSITE_COMMAND "$ENV_DIR/backup.conf")
if [ -n "$OFFSITE_COMMAND" ]; then
  sh -c "$OFFSITE_COMMAND" offsite "$TARGET" || { echo "backup: OFF-MACHINE COPY FAILED (the local backup is good)" >&2; exit 3; }
  record_backup true "$total_bytes" true || true
else
  echo "backup: no off-machine copy configured (OFFSITE_COMMAND in $ENV_DIR/backup.conf)"
fi
