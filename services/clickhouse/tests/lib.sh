#!/usr/bin/env bash
# Harness shared by the clickhouse tests. Source it, then:
#   ch_up              build the service Dockerfile, start a throwaway container
#   ch_query "<sql>"   run SQL as the admin user and print the result
#   ch_query_file <f>  run a multi-statement SQL file as the admin user
#   ch_migrate <cmd>   run /opt/clickhouse-migrations/migrate.sh <cmd> in the
#                      container (extra `docker exec` flags such as -e go first:
#                      ch_migrate -e VAR=x apply)
#   ch_down            remove the container, its volume and image (safe in a trap)
# For upgrade tests, on the same volume:
#   ch_volume                  create the volume only
#   ch_start <image> [initdir] start <image> on the volume; with initdir, mount it
#                              as /docker-entrypoint-initdb.d plus the legacy
#                              config files (what the old image baked in)
#   ch_stop                    remove the container, keep the volume
#   ch_build                   build the service Dockerfile as $CH_IMAGE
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
  docker run -d --name "$CH_NAME" \
    -v "$CH_VOLUME:/var/lib/clickhouse" \
    "${mounts[@]}" \
    -e CLICKHOUSE_USER="$CH_ADMIN_USER" \
    -e CLICKHOUSE_PASSWORD="$CH_ADMIN_PASSWORD" \
    -e CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT=1 \
    -e CLICKHOUSE_INGEST_PASSWORD="$CH_INGEST_PASSWORD" \
    -e CLICKHOUSE_VIEWER_PASSWORD="$CH_VIEWER_PASSWORD" \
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
  while [ "$#" -gt 1 ]; do
    flags+=("$1")
    shift
  done
  docker exec "${flags[@]}" "$CH_NAME" /opt/clickhouse-migrations/migrate.sh "$1"
}

ch_down() {
  docker rm -f "$CH_NAME" >/dev/null 2>&1 || true
  docker volume rm -f "$CH_VOLUME" >/dev/null 2>&1 || true
  docker rmi -f "$CH_IMAGE" >/dev/null 2>&1 || true
  return 0
}
