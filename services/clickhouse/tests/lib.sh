#!/usr/bin/env bash
# Harness shared by the clickhouse tests. Source it, then:
#   ch_up              build the service Dockerfile, start a throwaway container
#   ch_query "<sql>"   run SQL as the admin user and print the result
#   ch_query_file <f>  run a multi-statement SQL file as the admin user
#   ch_migrate <cmd> [args]  run /opt/clickhouse-migrations/migrate.sh <cmd>
#                      in the container (extra `docker exec` flags such as -e
#                      go first: ch_migrate -e VAR=x apply --to V007)
#   ch_down            remove the container, its volume and image (safe in a trap)
# For upgrade tests, on the same volume:
#   ch_volume                  create the volume only
#   ch_start <image> [initdir] start <image> on the volume; with initdir, mount it
#                              as /docker-entrypoint-initdb.d plus the legacy
#                              config files (what the old image baked in)
#   ch_stop                    remove the container, keep the volume
#   ch_build                   build the service Dockerfile as $CH_IMAGE
# Set CH_TZ before starting to give the server a time zone other than UTC.
# Test passwords below are throwaway literals that never leave this directory.

CH_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CH_RUN_ID="$$-$(date +%s)"
CH_NAME="ch-test-$CH_RUN_ID"
CH_VOLUME="ch-test-vol-$CH_RUN_ID"
CH_IMAGE="ch-test-image:$CH_RUN_ID"
CH_ADMIN_USER=admin
CH_ADMIN_PASSWORD=test-admin-pass
CH_INGEST_PASSWORD=test-ingest-pass
CH_VIEWER_PASSWORD=test-viewer-pass
CH_CONTENT_WRITER_PASSWORD=test-content-writer-pass

ch_build() {
  docker build -q -t "$CH_IMAGE" "$CH_ROOT" >/dev/null
}

ch_volume() {
  docker volume create "$CH_VOLUME" >/dev/null
}

ch_up() {
  ch_build || return 1
  ch_volume || return 1
  ch_start "$CH_IMAGE"
}

ch_start() {
  local image="$1" initdir="${2:-}"
  local mounts=()
  if [ -n "$initdir" ]; then
    mounts+=(-v "$initdir:/docker-entrypoint-initdb.d:ro")
    local f
    for f in logs.xml low-resources.xml; do
      mounts+=(-v "$CH_ROOT/$f:/etc/clickhouse-server/config.d/$f:ro")
    done
    mounts+=(-v "$CH_ROOT/default-profile-low-resources-overrides.xml:/etc/clickhouse-server/users.d/default-profile-low-resources-overrides.xml:ro")
  else
    # An empty tmpfs over the init directory hides any init scripts in the
    # image; the migrations replace them. (Removed with the container.)
    mounts+=(--tmpfs /docker-entrypoint-initdb.d)
  fi
  docker run -d --name "$CH_NAME" ${CH_NETWORK:+--network "$CH_NETWORK"} ${CH_TZ:+-e TZ="$CH_TZ"} \
    -v "$CH_VOLUME:/var/lib/clickhouse" \
    "${mounts[@]}" \
    -e CLICKHOUSE_USER="$CH_ADMIN_USER" \
    -e CLICKHOUSE_PASSWORD="$CH_ADMIN_PASSWORD" \
    -e CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT=1 \
    -e CLICKHOUSE_INGEST_PASSWORD="$CH_INGEST_PASSWORD" \
    -e CLICKHOUSE_VIEWER_PASSWORD="$CH_VIEWER_PASSWORD" \
    -e CLICKHOUSE_CONTENT_WRITER_PASSWORD="$CH_CONTENT_WRITER_PASSWORD" \
    "$image" >/dev/null || return 1
  # The entrypoint may start a temporary server for init scripts, then execs
  # the final server as PID 1; wait until PID 1 is the server and it answers.
  local i
  for i in $(seq 1 180); do
    if docker exec "$CH_NAME" sh -c "tr '\\0' ' ' </proc/1/cmdline | grep -q clickhouse-server" 2>/dev/null \
      && ch_query "SELECT 1" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "clickhouse did not become ready" >&2
  docker logs "$CH_NAME" 2>&1 | tail -20 >&2
  return 1
}

ch_stop() {
  docker stop -t 30 "$CH_NAME" >/dev/null 2>&1 || true
  docker rm -f "$CH_NAME" >/dev/null 2>&1 || true
}

ch_query() {
  docker exec "$CH_NAME" clickhouse-client \
    --user "$CH_ADMIN_USER" --password "$CH_ADMIN_PASSWORD" --query "$1"
}

ch_query_file() {
  docker exec -i "$CH_NAME" clickhouse-client \
    --user "$CH_ADMIN_USER" --password "$CH_ADMIN_PASSWORD" --multiquery <"$1"
}

ch_migrate() {
  local flags=()
  while [ "$#" -gt 0 ]; do
    case "$1" in status | apply | adopt) break ;; esac
    flags+=("$1")
    shift
  done
  docker exec "${flags[@]}" "$CH_NAME" /opt/clickhouse-migrations/migrate.sh "$@"
}

ch_down() {
  docker rm -f "$CH_NAME" >/dev/null 2>&1 || true
  docker volume rm -f "$CH_VOLUME" >/dev/null 2>&1 || true
  docker rmi -f "$CH_IMAGE" >/dev/null 2>&1 || true
  return 0
}

# As telemetry_ingest, insert one row into each table that feeds a rollup view
# and check that its rollup received it. Prints the failures; non-zero if any.
ch_check_ingest_rollups() {
  local failed=0 src cols vals rollup measure before after
  while IFS='|' read -r src cols vals rollup measure; do
    before="$(ch_query "SELECT sum($measure) FROM analytics.$rollup")"
    if ! docker exec "$CH_NAME" clickhouse-client --user telemetry_ingest --password "$CH_INGEST_PASSWORD" \
      --query "INSERT INTO analytics.$src ($cols) SETTINGS async_insert=1, wait_for_async_insert=1 VALUES ($vals)" 2>&1; then
      echo "telemetry_ingest cannot insert into $src"
      failed=1
      continue
    fi
    after="$(ch_query "SELECT sum($measure) FROM analytics.$rollup")"
    if [ "$after" != "$((before + 1))" ]; then
      echo "$rollup did not receive the $src row (sum($measure) $before -> $after)"
      failed=1
    fi
  done <<'ROWS'
ai_intelligence|trace_id, agent_name, model|'t', 'rin', 'claude'|daily_ai_summary|total_calls
music_playback|track_id, track_title, genre|'tr', 'song', 'lofi'|daily_music_summary|total_plays
form_submissions|sessionId, form_type, source, tags|'s', 'contact_direct', 'direct_form', ['a']|daily_form_summary|total
easter_egg_completions|sessionId, egg_id, egg_name, trigger_type|'s', 'e1', 'Konami', 'konami'|daily_egg_summary|completions
telemetry_events|event, sessionId|'PageView', 's'|daily_event_summary|total_events
ROWS
  return "$failed"
}

# A throwaway MinIO as the S3 bucket for backup tests, on a Docker network that
# the ClickHouse container joins (set CH_NETWORK before ch_up). Throwaway
# credentials, never used anywhere else.
# One exact release, never latest: the release the tests have run against.
# Docker Hub's minio/minio refused pulls when this was pinned (2026-11-28), so
# a machine without the image cached cannot fetch it.
MINIO_IMAGE=minio/minio:RELEASE.2025-09-07T16-13-09Z
MINIO_NAME="ch-test-minio-$CH_RUN_ID"
MINIO_NET="ch-test-net-$CH_RUN_ID"
MINIO_BUCKET=backups
MINIO_ACCESS_KEY=testaccesskey
MINIO_SECRET_KEY=testsecretkey1234

minio_up() {
  docker network create "$MINIO_NET" >/dev/null || return 1
  CH_NETWORK="$MINIO_NET"
  # A directory under /data is a bucket.
  docker run -d --name "$MINIO_NAME" --network "$MINIO_NET" \
    -e MINIO_ROOT_USER="$MINIO_ACCESS_KEY" -e MINIO_ROOT_PASSWORD="$MINIO_SECRET_KEY" \
    --entrypoint sh "$MINIO_IMAGE" \
    -c "mkdir -p /data/$MINIO_BUCKET && exec minio server /data" >/dev/null || return 1
  local i
  for i in $(seq 1 60); do
    docker exec "$MINIO_NAME" curl -fs http://localhost:9000/minio/health/ready >/dev/null 2>&1 && return 0
    docker exec "$MINIO_NAME" sh -c 'wget -q -O- http://localhost:9000/minio/health/ready' >/dev/null 2>&1 && return 0
    sleep 1
  done
  echo "minio did not become ready" >&2
  return 1
}

minio_down() {
  docker rm -f "$MINIO_NAME" >/dev/null 2>&1 || true
  docker network rm "$MINIO_NET" >/dev/null 2>&1 || true
  return 0
}

# Names of the backups that have a given object (default .complete) in the bucket.
minio_markers() {
  docker exec "$MINIO_NAME" sh -c "ls -d /data/$MINIO_BUCKET/clickhouse/analytics-*/${1:-.complete} 2>/dev/null" | sed -e 's#.*/\(analytics-[^/]*\)/.*#\1#'
}

# Run backup.sh / restore.sh inside the ClickHouse container with the bucket's
# settings: ch_backup_script <script> [-e NAME=value ...] [-- script args].
# A later -e overrides the default (an empty value counts as unset).
ch_backup_script() {
  local script="$1" flags=() args=()
  shift
  while [ "$#" -gt 0 ] && [ "$1" != -- ]; do flags+=("$1"); shift; done
  [ "${1:-}" = -- ] && shift
  args=("$@")
  docker exec \
    -e CLICKHOUSE_USER="$CH_ADMIN_USER" -e CLICKHOUSE_PASSWORD="$CH_ADMIN_PASSWORD" \
    -e BACKUP_S3_ENDPOINT="http://$MINIO_NAME:9000" -e BACKUP_S3_BUCKET="$MINIO_BUCKET" \
    -e BACKUP_S3_ACCESS_KEY_ID="$MINIO_ACCESS_KEY" -e BACKUP_S3_SECRET_ACCESS_KEY="$MINIO_SECRET_KEY" \
    "${flags[@]}" "$CH_NAME" "/opt/clickhouse-migrations/$script" "${args[@]}"
}
