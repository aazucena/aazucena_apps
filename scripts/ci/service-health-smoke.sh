#!/usr/bin/env bash
# Boots one service container from its production Dockerfile and checks /health.
#   scripts/ci/service-health-smoke.sh <websocket|intel-bridge|intel-engine>
# Placeholder secrets only. Every resource is named smoke-*, and the trap removes
# only those. Prints one parseable baseline line (measure-only, nothing gates on it).
set -u

SERVICE="${1:-}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SUFFIX="$$"
IMAGE="smoke-${SERVICE}:${SUFFIX}"
CONTAINER="smoke-${SERVICE}-${SUFFIX}"
NETWORK="smoke-net-${SUFFIX}"
DB_CONTAINER="smoke-db-${SUFFIX}"
HEALTH_TIMEOUT=60
STOP_BUDGET=10
FAIL_LOGS=1

case "$SERVICE" in
  websocket)
    CONTEXT="$REPO_ROOT"; DOCKERFILE="services/websocket/Dockerfile"; PORT=3001
    ENV_ARGS=(-e WS_TOKEN_SECRET="${SMOKE_WS_TOKEN_SECRET-smoke-not-a-secret}" -e WS_INTERNAL_SECRET=smoke-not-a-secret -e PORT=3001)
    ;;
  intel-bridge)
    CONTEXT="$REPO_ROOT/services/intel-bridge"; DOCKERFILE="Dockerfile"; PORT=3001
    ENV_ARGS=(-e BRIDGE_ENV=development)
    ;;
  intel-engine)
    CONTEXT="$REPO_ROOT"; DOCKERFILE="services/intel-engine/Dockerfile"; PORT=3003
    # Port 1 is closed: startup logs the failed database connection and carries on.
    ENV_ARGS=(-e ENGINE_ENV=development -e DATABASE_URL=postgresql://smoke:smoke-not-a-secret@127.0.0.1:1/smoke)
    ;;
  *)
    echo "usage: $0 <websocket|intel-bridge|intel-engine>" >&2
    exit 2
    ;;
esac

cleanup() {
  docker rm -f "$CONTAINER" "$DB_CONTAINER" >/dev/null 2>&1 || true
  docker network rm "$NETWORK" >/dev/null 2>&1 || true
  docker rmi -f "$IMAGE" >/dev/null 2>&1 || true
}
trap cleanup EXIT

fail() {
  echo "smoke-FAIL service=$SERVICE: $1" >&2
  if docker inspect "$CONTAINER" >/dev/null 2>&1; then
    echo "--- docker logs $CONTAINER ---" >&2
    docker logs "$CONTAINER" >&2 2>&1 || true
    echo "--- end logs ---" >&2
  fi
  exit 1
}

echo "smoke: building $SERVICE ($DOCKERFILE, context $CONTEXT)"
build_start=$SECONDS
docker build -q -f "$CONTEXT/$DOCKERFILE" -t "$IMAGE" "$CONTEXT" >/dev/null || fail "image build failed"
build_s=$((SECONDS - build_start))
image_mb=$(docker image inspect -f '{{.Size}}' "$IMAGE" | awk '{printf "%.1f", $1/1048576}')

docker network create "$NETWORK" >/dev/null || fail "could not create network"
run_start=$(date +%s.%N)
docker run -d --name "$CONTAINER" --network "$NETWORK" -p "127.0.0.1::$PORT" "${ENV_ARGS[@]}" "$IMAGE" >/dev/null \
  || fail "container did not start"
HOST_PORT=$(docker port "$CONTAINER" "$PORT/tcp" | head -n1 | sed 's/.*://')
[ -n "$HOST_PORT" ] || fail "no published port"

body=""
healthy=0
deadline=$((SECONDS + HEALTH_TIMEOUT))
while [ "$SECONDS" -lt "$deadline" ]; do
  if [ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER")" != "true" ]; then
    fail "container exited before /health answered"
  fi
  out=$(curl -s -m 2 -w '\n%{http_code}' "http://127.0.0.1:$HOST_PORT/health" 2>/dev/null || true)
  code=${out##*$'\n'}
  if [ "$code" = "200" ]; then
    body=${out%$'\n'*}
    healthy=1
    break
  fi
  sleep 0.5
done
[ "$healthy" = 1 ] || fail "no 200 from /health within ${HEALTH_TIMEOUT}s"
boot_s=$(awk -v s="$run_start" -v e="$(date +%s.%N)" 'BEGIN{printf "%.1f", e-s}')

echo "$body" | python3 -c 'import json,sys; json.load(sys.stdin)' >/dev/null 2>&1 || fail "/health body is not JSON: $body"
echo "smoke: /health 200 $body"

sleep 5
idle_mem=$(docker stats --no-stream --format '{{.MemUsage}}' "$CONTAINER" | awk -F' / ' '{print $1}' | tr -d ' ')

stop_start=$(date +%s.%N)
docker stop -t "$STOP_BUDGET" "$CONTAINER" >/dev/null 2>&1
stop_s=$(awk -v s="$stop_start" -v e="$(date +%s.%N)" 'BEGIN{printf "%.1f", e-s}')
exit_code=$(docker inspect -f '{{.State.ExitCode}}' "$CONTAINER")
# A clean stop exits on SIGTERM well inside the budget. Exit 137 means docker had to
# SIGKILL it at the limit, which is the failure this check exists to catch (e.g. a
# shell in front of the server that doesn't pass SIGTERM on).
if [ "$exit_code" = "137" ]; then
  fail "$SERVICE was killed after ${stop_s}s (exit 137): it ignored SIGTERM"
fi
if awk -v t="$stop_s" -v b="$STOP_BUDGET" 'BEGIN{exit !(t >= b)}'; then
  fail "stop took ${stop_s}s (limit under ${STOP_BUDGET}s)"
fi

echo "smoke: shutdown ${stop_s}s exit=$exit_code build_s=$build_s"
echo "smoke-baseline service=$SERVICE image_mb=$image_mb boot_s=$boot_s idle_mem=$idle_mem"
echo "smoke: $SERVICE ok"
