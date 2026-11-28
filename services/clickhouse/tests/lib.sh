#!/usr/bin/env bash
# Harness shared by the clickhouse tests. Source it, then:
#   ch_up            build the service Dockerfile, start a throwaway container
#   ch_query "<sql>" run SQL as the admin user and print the result
#   ch_down          remove the container and its volume (safe in a trap)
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

ch_up() {
  docker build -q -t "$CH_IMAGE" "$CH_ROOT" >/dev/null || return 1
  docker volume create "$CH_VOLUME" >/dev/null || return 1
  # An empty tmpfs over the init directory hides the legacy scripts baked
  # into the image; the migrations replace them. (Removed with the container.)
  docker run -d --name "$CH_NAME" \
    -v "$CH_VOLUME:/var/lib/clickhouse" \
    --tmpfs /docker-entrypoint-initdb.d \
    -e CLICKHOUSE_USER="$CH_ADMIN_USER" \
    -e CLICKHOUSE_PASSWORD="$CH_ADMIN_PASSWORD" \
    -e CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT=1 \
    -e CLICKHOUSE_INGEST_PASSWORD="$CH_INGEST_PASSWORD" \
    -e CLICKHOUSE_VIEWER_PASSWORD="$CH_VIEWER_PASSWORD" \
    "$CH_IMAGE" >/dev/null || return 1
  # The entrypoint starts a temporary server for init scripts, then restarts;
  # wait until the final server answers a real query.
  local i
  for i in $(seq 1 120); do
    if docker exec "$CH_NAME" wget -q -O- http://localhost:8123/ping >/dev/null 2>&1 \
      && ch_query "SELECT 1" >/dev/null 2>&1 \
      && ! docker exec "$CH_NAME" pgrep -f 'clickhouse-server.*--daemon' >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "clickhouse did not become ready" >&2
  docker logs "$CH_NAME" 2>&1 | tail -20 >&2
  return 1
}

ch_query() {
  docker exec "$CH_NAME" clickhouse-client \
    --user "$CH_ADMIN_USER" --password "$CH_ADMIN_PASSWORD" --query "$1"
}

ch_down() {
  docker rm -f "$CH_NAME" >/dev/null 2>&1 || true
  docker volume rm -f "$CH_VOLUME" >/dev/null 2>&1 || true
  docker rmi -f "$CH_IMAGE" >/dev/null 2>&1 || true
  return 0
}
