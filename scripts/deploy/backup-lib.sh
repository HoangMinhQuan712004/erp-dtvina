#!/bin/sh
# Shared by backup.sh and restore.sh (sourced). POSIX sh; no secret is ever printed or put on a command line.

# value NAME FILE: the value of NAME=... in an env-style file (quotes stripped), empty when absent.
value() {
  grep -E "^$1=" "$2" 2>/dev/null | tail -n 1 | cut -d= -f2- | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
}

# container_of ENV SERVICE: id of the running compose container of the environment.
container_of() {
  docker ps -q --filter "label=com.docker.compose.project=erp-$1" --filter "label=com.docker.compose.service=$2" | head -n 1
}

# summary_sql: the two queries of the summary: `table <name> <rows>` for every public table and
# `ledger <debit> <credit> <rows>`.
summary_sql() {
  cat <<'SQL'
select 'table ' || table_name || ' ' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text
  from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE';
select 'ledger ' || coalesce(sum(debit), 0) || ' ' || coalesce(sum(credit), 0) || ' ' || count(*) from gl_entries;
SQL
}

# db_summary CONTAINER USER DATABASE: the summary read in ONE repeatable-read transaction, sorted bytewise. The password
# comes from the container.
db_summary() {
  { echo 'begin isolation level repeatable read read only;'; summary_sql; echo 'commit;'; } |
    docker exec -i "$1" sh -c "PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -qAt -X -U '$2' -d '$3' -v ON_ERROR_STOP=1" | LC_ALL=C sort
}

# bucket_run IMAGE NETWORK ENDPOINT BUCKET ACCESS_KEY SECRET_KEY MOUNT_DIR ARGS...: runs bucket-copy.mjs in a throwaway
# container of the application image, with MOUNT_DIR at /data. Manifest on stdout.
bucket_run() {
  _image=$1 _net=$2 _endpoint=$3 _bucket=$4
  export S3_ENDPOINT="$_endpoint" S3_BUCKET="$_bucket" S3_ACCESS_KEY_ID="$5" S3_SECRET_ACCESS_KEY="$6"
  _mount=$7
  shift 7
  docker run --rm --user "$(id -u):$(id -g)" --network "$_net" --memory 400m \
    -e S3_ENDPOINT -e S3_BUCKET -e S3_ACCESS_KEY_ID -e S3_SECRET_ACCESS_KEY \
    -e AWS_REQUEST_CHECKSUM_CALCULATION=WHEN_REQUIRED -e AWS_RESPONSE_CHECKSUM_VALIDATION=WHEN_REQUIRED \
    -v "$LIB_DIR/bucket-copy.mjs:/bucket-copy.mjs:ro" -v "$_mount:/data" \
    "$_image" node /bucket-copy.mjs "$@"
}

# free_kb PATH: free space of the filesystem holding PATH, in KiB.
free_kb() { df -Pk "$1" | awk 'NR==2 {print $4}'; }

# record_backup OK BYTES OFFSITE (true|false, a number or null, true|false): the result of this run, for System settings ›
# Tình trạng hệ thống (table of migration 202612121000_system_status). Needs ENV_NAME and ENV_FILE. It never fails the
# backup: without a running database, or with an application that has no such table yet, it records nothing.
record_backup() {
  _db=$(container_of "$ENV_NAME" db 2>/dev/null) || return 0
  [ -n "$_db" ] || return 0
  _user=$(value POSTGRES_USER "$ENV_FILE"); _name=$(value POSTGRES_DB "$ENV_FILE")
  _psql="PGPASSWORD=\"\$POSTGRES_PASSWORD\" psql -qAt -X -U '${_user:-erp}' -d '${_name:-erp}' -v ON_ERROR_STOP=1"
  _has=$(echo "select to_regclass('public.system_backup_runs') is not null;" | timeout 20 docker exec -i "$_db" sh -c "$_psql" 2>/dev/null) || return 0
  [ "$_has" = t ] || return 0
  timeout 20 docker exec -i "$_db" sh -c "$_psql" >/dev/null 2>&1 <<SQL || echo "backup: the result was not recorded in the application (the backup itself is not affected)" >&2
insert into system_backup_runs (id, finished_at, ok, size_bytes, offsite) values ('latest', now(), $1, $2, $3)
on conflict (id) do update set finished_at = excluded.finished_at, ok = excluded.ok, size_bytes = excluded.size_bytes, offsite = excluded.offsite;
SQL
  return 0
}
