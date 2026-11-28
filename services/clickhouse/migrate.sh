#!/usr/bin/env bash
# Owner-triggered schema migrations for the analytics ClickHouse database.
#
#   migrate.sh status   list applied, pending and changed files
#                       (exit 0 = up to date, 2 = pending or changed)
#   migrate.sh apply [--to Vnnn]
#                       ensure the service users (passwords from the
#                       environment) and the view definer, re-apply grants.sql,
#                       then apply pending files in version order (exit 1 on
#                       any failure). With --to, stop after that version (an
#                       existing file) and list what is still pending.
#   migrate.sh adopt    record the baseline files that a volume made by the old
#                       init scripts already has (exit 1 on a different shape)
#
# Connection: CLICKHOUSE_USER, CLICKHOUSE_PASSWORD (read by clickhouse-client
# from the environment, never put on the command line), CLICKHOUSE_HOST
# (default localhost). User passwords: CLICKHOUSE_INGEST_PASSWORD,
# CLICKHOUSE_VIEWER_PASSWORD, CLICKHOUSE_CONTENT_WRITER_PASSWORD. The server
# never runs this on its own; a mismatch here never blocks startup.
set -euo pipefail
# A failed query inside $(...) stops the run instead of reading as empty.
shopt -s inherit_errexit

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIGRATIONS_DIR="${MIGRATIONS_DIR:-$here/migrations}"
# The last file of the baseline that the old init scripts produced; adopt only
# considers files up to here.
BASELINE_LAST=V005
CH_HOST="${CLICKHOUSE_HOST:-localhost}"

die() { echo "migrate: $*" >&2; exit 1; }

# Any failed query stops the run with exit 1.
q() { clickhouse-client --host "$CH_HOST" --query "$1" || die "query failed: $(echo "$1" | cut -c1-60)"; }
# A migration file may build an index or rewrite a large table; the client's
# default receive_timeout (300 s) would cut it off while the server works on.
run_file() { clickhouse-client --host "$CH_HOST" --receive_timeout 3600 --multiquery <"$1"; }

# SQL string literal: escape backslashes, then single quotes.
sql_literal() {
  local v=${1//\\/\\\\}
  v=${v//\'/\\\'}
  printf "'%s'" "$v"
}

# Every .sql file in the directory except grants.sql is a migration; a name
# the runner would not pick up, or two files with one version, stops the run
# (exit 1) instead of being skipped. Callers capture the list in a variable so
# that stop reaches them.
migration_files() {
  local f base seen=" " out=""
  for f in "$MIGRATIONS_DIR"/*.sql; do
    [ -e "$f" ] || continue
    base="$(basename "$f")"
    [ "$base" != grants.sql ] || continue
    [[ "$base" =~ ^V[0-9]{3}__[a-z0-9_]+\.sql$ ]] \
      || die "bad migration file name: $base (want Vnnn__lower_snake_name.sql)"
    case "$seen" in *" ${base%%__*} "*) die "two migration files have version ${base%%__*} ($base)" ;; esac
    seen+="${base%%__*} "
    out+="$f"$'\n'
  done
  printf '%s' "$out" | sort
}
version_of() { local b; b="$(basename "$1")"; echo "${b%%__*}"; }
name_of() { local b; b="$(basename "$1" .sql)"; echo "${b#*__}"; }
checksum_of() { sha256sum "$1" | cut -d' ' -f1; }

table_exists() {
  local n
  n="$(q "SELECT count() FROM system.tables WHERE database = 'analytics' AND name = '$1'")" \
    || die "query failed while checking analytics.$1"
  [ "$n" = 1 ]
}

# A lost connection or a wrong password is an error (exit 1), never read as
# an empty database (which would list every file as pending, exit 2).
connect() {
  clickhouse-client --host "$CH_HOST" --query "SELECT 1" >/dev/null \
    || die "cannot query ClickHouse at $CH_HOST as ${CLICKHOUSE_USER:-default}"
}

ensure_table() {
  q "CREATE DATABASE IF NOT EXISTS analytics"
  q "CREATE TABLE IF NOT EXISTS analytics.schema_migrations (version String, name String, checksum String, applied_at DateTime) ENGINE = MergeTree ORDER BY version"
}

# version<TAB>checksum for every recorded file (empty when untracked).
recorded() {
  table_exists schema_migrations || return 0
  q "SELECT version, any(checksum) FROM analytics.schema_migrations GROUP BY version ORDER BY version FORMAT TSV"
}

record() {
  q "INSERT INTO analytics.schema_migrations (version, name, checksum, applied_at) VALUES ('$(version_of "$1")', '$(name_of "$1")', '$(checksum_of "$1")', now())"
}

# Prints one line per file: applied|pending|changed|missing <version> <name>.
plan() {
  local rec files f v sum
  rec="$(recorded)"
  files="$(migration_files)"
  for f in $files; do
    v="$(version_of "$f")"
    sum="$(printf '%s\n' "$rec" | awk -F'\t' -v v="$v" '$1 == v { print $2 }')"
    if [ -z "$sum" ]; then
      echo "pending $v $(name_of "$f")"
    elif [ "$sum" = "$(checksum_of "$f")" ]; then
      echo "applied $v $(name_of "$f")"
    else
      echo "changed $v $(name_of "$f") (file differs from the applied checksum)"
    fi
  done
  # Recorded versions whose file is gone.
  printf '%s\n' "$rec" | while IFS=$'\t' read -r v sum; do
    [ -n "$v" ] || continue
    ls "$MIGRATIONS_DIR/${v}__"*.sql >/dev/null 2>&1 || echo "missing $v (recorded, file not found)"
  done
}

cmd_status() {
  local p
  p="$(plan)"
  [ -n "$p" ] && echo "$p"
  if grep -qE '^(pending|changed|missing) ' <<<"$p"; then
    exit 2
  fi
}

# Hook for checks that must pass before a given version runs; exit non-zero
# from here to stop the run before that file is applied.
precheck() {
  local n
  case "$1" in
    V010)
      # A Buffer table holds rows in memory until it flushes; dropping it
      # discards them. Nothing to check when it is already gone.
      table_exists telemetry_events_buffer || return 0
      # Something still writing the buffer (the analytics app from before the
      # merge) would lose every insert once it is gone, and the app does not
      # wait for async inserts, so nobody would see the errors. Refuse until
      # the query log shows no insert into it for 10 minutes.
      q "SYSTEM FLUSH LOGS" >/dev/null
      n="$(q "SELECT uniqExact(query_id), toString(max(event_time), 'UTC') FROM system.query_log WHERE event_time >= now() - INTERVAL 10 MINUTE AND query_kind = 'Insert' AND has(tables, 'analytics.telemetry_events_buffer') FORMAT TSV")"
      if [ "${n%%$'\t'*}" != 0 ]; then
        echo "analytics.telemetry_events_buffer received ${n%%$'\t'*} inserts in the last 10 minutes (last at ${n#*$'\t'} UTC); something still writes it. Deploy the analytics app that writes telemetry_events, wait until 10 minutes pass without a buffer insert, run OPTIMIZE TABLE analytics.telemetry_events_buffer and re-run apply" >&2
        return 1
      fi
      # count() and system.tables.total_rows on a Buffer table both include
      # the destination's rows. StorageBufferRows is what every Buffer table on
      # the server holds unflushed; this is the only one.
      n="$(q "SELECT value FROM system.metrics WHERE metric = 'StorageBufferRows'")"
      if [ "$n" != 0 ]; then
        echo "analytics.telemetry_events_buffer has $n unflushed rows; run OPTIMIZE TABLE analytics.telemetry_events_buffer and re-run apply" >&2
        return 1
      fi
      ;;
    *) return 0 ;;
  esac
}

ensure_users() {
  local ingest viewer writer
  ingest="$(sql_literal "$CLICKHOUSE_INGEST_PASSWORD")"
  viewer="$(sql_literal "$CLICKHOUSE_VIEWER_PASSWORD")"
  writer="$(sql_literal "$CLICKHOUSE_CONTENT_WRITER_PASSWORD")"
  # Sent on stdin so the passwords never appear in the process list.
  # CREATE ... IF NOT EXISTS keeps an existing user; ALTER sets the password,
  # so changing a variable and re-running apply rotates it.
  clickhouse-client --host "$CH_HOST" --multiquery <<SQL
CREATE USER IF NOT EXISTS telemetry_ingest IDENTIFIED WITH sha256_password BY ${ingest};
ALTER USER telemetry_ingest IDENTIFIED WITH sha256_password BY ${ingest};
CREATE USER IF NOT EXISTS dashboard_viewer IDENTIFIED WITH sha256_password BY ${viewer};
ALTER USER dashboard_viewer IDENTIFIED WITH sha256_password BY ${viewer};
CREATE USER IF NOT EXISTS content_writer IDENTIFIED WITH sha256_password BY ${writer};
ALTER USER content_writer IDENTIFIED WITH sha256_password BY ${writer};
SQL
}

# The user every materialized view runs as (SQL SECURITY DEFINER). It cannot
# log in (HOST NONE) and its password is random and never stored; it exists
# only so views carry their own rights (grants.sql) instead of the inserting
# user's. A dedicated user rather than the admin: its rights are only what the
# views need, and its name is the same in every environment.
ensure_definer() {
  local pw
  pw="$(sql_literal "$(head -c 32 /dev/urandom | sha256sum | cut -d' ' -f1)")"
  clickhouse-client --host "$CH_HOST" --multiquery <<SQL
CREATE USER IF NOT EXISTS mv_definer IDENTIFIED WITH sha256_password BY ${pw} HOST NONE;
SQL
}

baseline_tables() { cut -f1 "$MIGRATIONS_DIR/baseline-columns.tsv" | sort -u; }

# apply's arguments, checked before connecting or changing anything. Sets TO.
TO=""
parse_apply_args() {
  local to_given=0
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --to)
        [ "$#" -ge 2 ] || die "--to needs a version (like V009)"
        TO="$2"
        to_given=1
        shift 2
        ;;
      *) die "unknown argument for apply: $1 (usage: migrate.sh apply [--to Vnnn])" ;;
    esac
  done
  if [ "$to_given" = 1 ]; then
    [[ "$TO" =~ ^V[0-9]{3}$ ]] || die "--to wants a version like V009, got '$TO'"
    local files
    files="$(migration_files)"
    grep -q "/${TO}__" <<<"$files" || die "--to $TO: no migration file has that version"
  fi
}

cmd_apply() {
  : "${CLICKHOUSE_INGEST_PASSWORD:?CLICKHOUSE_INGEST_PASSWORD must be set}"
  : "${CLICKHOUSE_VIEWER_PASSWORD:?CLICKHOUSE_VIEWER_PASSWORD must be set}"
  : "${CLICKHOUSE_CONTENT_WRITER_PASSWORD:?CLICKHOUSE_CONTENT_WRITER_PASSWORD must be set}"
  local files p f v t applied=0
  files="$(migration_files)"
  ensure_table
  p="$(plan)"
  if grep -qE '^(changed|missing) ' <<<"$p"; then
    grep -E '^(changed|missing) ' >&2 <<<"$p"
    die "applied migrations changed; refusing to apply"
  fi
  # A volume made by the old init scripts must be adopted first, so its
  # shapes are checked instead of silently recorded.
  if ! grep -q '^applied ' <<<"$p"; then
    for t in $(baseline_tables); do
      if table_exists "$t"; then
        die "analytics.$t exists but no migration is recorded: run 'migrate.sh adopt' first"
      fi
    done
  fi
  # Users and grants first: the views a migration creates name mv_definer,
  # and a grant may precede its table.
  ensure_users || die "could not ensure users"
  ensure_definer || die "could not ensure mv_definer"
  run_file "$MIGRATIONS_DIR/grants.sql" || die "grants.sql failed"
  echo "users and grants ensured"
  for f in $files; do
    v="$(version_of "$f")"
    grep -q "^pending $v " <<<"$p" || continue
    if [ -n "$TO" ] && [[ "$v" > "$TO" ]]; then
      echo "still pending $v $(name_of "$f")"
      continue
    fi
    precheck "$v" || die "precheck failed for $v; nothing applied from it"
    echo "applying $(basename "$f")"
    run_file "$f" || die "$(basename "$f") failed; it is not recorded (fix and re-run)"
    record "$f"
    echo "applied $(basename "$f")"
    applied=$((applied + 1))
  done
  [ "$applied" -gt 0 ] || echo "nothing to apply"
}

# Tables a file defines; for a file that only alters, the tables it alters.
file_tables() {
  local created
  created="$(grep -oE 'CREATE (TABLE|MATERIALIZED VIEW) IF NOT EXISTS analytics\.[A-Za-z0-9_]+' "$1" | sed 's/.*analytics\.//' | sort -u || true)"
  if [ -n "$created" ]; then
    echo "$created"
  else
    grep -oE 'ALTER TABLE analytics\.[A-Za-z0-9_]+' "$1" | sed 's/.*analytics\.//' | sort -u || true
  fi
}

# name<TAB>type lines for a table from a table<TAB>name<TAB>type file.
columns_of() { awk -F'\t' -v t="$1" '$1 == t { print $2 "\t" $3 }' "$2"; }

# Column-level differences: "<table> <column> expected=<type> found=<type>".
report_mismatch() {
  local table="$1" expected="$2" found="$3"
  awk -F'\t' -v t="$table" '
    NR == FNR { want[$1] = $2; order[++n] = $1; next }
    { got[$1] = $2; if (!($1 in want)) extra[++m] = $1 }
    END {
      for (i = 1; i <= n; i++) {
        c = order[i]
        if (!(c in got)) printf "%s %s expected=%s found=<none>\n", t, c, want[c]
        else if (got[c] != want[c]) printf "%s %s expected=%s found=%s\n", t, c, want[c], got[c]
      }
      for (i = 1; i <= m; i++) printf "%s %s expected=<none> found=%s\n", t, extra[i], got[extra[i]]
    }' <(echo "$expected") <(echo "$found")
}

cmd_adopt() {
  local files
  files="$(migration_files)"
  ensure_table
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  q "SELECT table, name, type FROM system.columns WHERE database = 'analytics' ORDER BY table, position FORMAT TSV" >"$tmp/actual.tsv"
  local legacy="$MIGRATIONS_DIR/legacy-columns.tsv" baseline="$MIGRATIONS_DIR/baseline-columns.tsv"
  local rec f v t expected found mismatches="" adopt_list="" notes=""
  rec="$(recorded)"
  for f in $files; do
    v="$(version_of "$f")"
    [[ "$v" > "$BASELINE_LAST" ]] && continue
    printf '%s\n' "$rec" | grep -q "^$v"$'\t' && continue
    local present=0 missing=0 defines=0
    grep -qE 'CREATE (TABLE|MATERIALIZED VIEW)' "$f" && defines=1
    for t in $(file_tables "$f"); do
      found="$(columns_of "$t" "$tmp/actual.tsv")"
      if [ -z "$found" ]; then
        missing=$((missing + 1))
        continue
      fi
      present=$((present + 1))
      # A file that only alters tables needs them to exist; their shapes are
      # checked against the file that defines them.
      [ "$defines" = 1 ] || continue
      expected="$(columns_of "$t" "$baseline")"
      [ "$found" = "$expected" ] && continue
      if [ -n "$(columns_of "$t" "$legacy")" ] && [ "$found" = "$(columns_of "$t" "$legacy")" ]; then
        notes+="legacy shape kept: $t ($v)"$'\n'
        continue
      fi
      mismatches+="$(report_mismatch "$t" "$expected" "$found")"$'\n'
    done
    if [ "$missing" -eq 0 ] && [ "$present" -gt 0 ]; then
      adopt_list+="$f"$'\n'
    elif [ "$present" -gt 0 ]; then
      notes+="pending $v $(name_of "$f") (some tables missing; apply creates them)"$'\n'
    else
      notes+="pending $v $(name_of "$f") (tables missing; apply creates them)"$'\n'
    fi
  done
  if [ -n "$mismatches" ]; then
    echo "adopt stopped: tables exist with a different shape (table column expected found):" >&2
    printf '%s' "$mismatches" | sort -u >&2
    echo "nothing recorded" >&2
    exit 1
  fi
  printf '%s' "$notes" | sort -u
  for f in $adopt_list; do
    record "$f"
    echo "adopted $(basename "$f")"
  done
  [ -n "$adopt_list" ] || echo "nothing to adopt"
}

case "${1:-}" in
  status) connect; cmd_status ;;
  apply) shift; parse_apply_args "$@"; connect; cmd_apply ;;
  adopt) connect; cmd_adopt ;;
  *) echo "usage: migrate.sh <status|apply [--to Vnnn]|adopt>" >&2; exit 1 ;;
esac
