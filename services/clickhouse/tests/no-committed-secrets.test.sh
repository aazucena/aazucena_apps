#!/usr/bin/env bash
# Fails if any file under services/clickhouse (outside tests/) holds a literal
# password in an IDENTIFIED clause (a quoted string after BY). Prints file names, never values.
set -u
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root" || exit 1

hits="$(grep -rlE --exclude=*.md --exclude-dir=tests --exclude-dir=data --exclude-dir=logs --exclude-dir=backups \
  "IDENTIFIED[^;]*BY[[:space:]]*'" . 2>/dev/null | sed 's|^\./||')"

if [ -n "$hits" ]; then
  echo "literal password found in:"
  echo "$hits"
  exit 1
fi
