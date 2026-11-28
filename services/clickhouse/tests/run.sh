#!/usr/bin/env bash
# Runs every tests/*.test.sh; exits non-zero if any fails.
set -u
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
failed=0
for t in "$dir"/*.test.sh; do
  [ -e "$t" ] || continue
  name="$(basename "$t")"
  if bash "$t"; then
    echo "PASS $name"
  else
    echo "FAIL $name"
    failed=$((failed + 1))
  fi
done
if [ "$failed" -gt 0 ]; then
  echo "$failed test file(s) failed"
  exit 1
fi
echo "all tests passed"
