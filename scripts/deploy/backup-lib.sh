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
