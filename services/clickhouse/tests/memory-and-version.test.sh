#!/usr/bin/env bash
# One pinned image tag in Dockerfile and compose.yml, and a 1.5 GB memory ceiling.
set -u
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname "$dir")"
# shellcheck source=lib.sh
source "$dir/lib.sh"

fail() { echo "FAIL: $*"; exit 1; }

df_tag="$(sed -n 's/^FROM clickhouse\/clickhouse-server:\(.*\)$/\1/p' "$root/Dockerfile" | head -1)"
dc_tag="$(sed -n 's/^[[:space:]]*image:[[:space:]]*clickhouse\/clickhouse-server:\(.*\)$/\1/p' "$root/compose.yml" | head -1)"
[ -n "$df_tag" ] || fail "no FROM tag in Dockerfile"
[ -n "$dc_tag" ] || fail "no image tag in compose.yml"
[ "$df_tag" = "$dc_tag" ] || fail "tags differ: Dockerfile=$df_tag compose=$dc_tag"
[ "$df_tag" != "latest" ] || fail "tag is latest"

trap ch_down EXIT
ch_up || fail "container did not start"

got="$(ch_query "SELECT value FROM system.server_settings WHERE name = 'max_server_memory_usage'")"
[ "$got" = "1610612736" ] || fail "max_server_memory_usage=$got"

got="$(ch_query "SELECT getSetting('max_memory_usage')")"
[ "$got" = "1000000000" ] || fail "max_memory_usage=$got"
echo "memory and version ok"
