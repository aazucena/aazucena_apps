#!/usr/bin/env bash
# Usage: service-changed.sh <base-ref> <path>...
# Exit 0: a path changed between <base-ref>...HEAD, or the answer is unknown (run the tests).
# Exit 1: nothing changed (a CI job may skip). Fails open on any git error.
set -u

if [ "$#" -lt 2 ]; then
  echo "service-changed: usage: service-changed.sh <base-ref> <path>..." >&2
  echo "service-changed: bad arguments, running (fail open)"
  exit 0
fi

base="$1"
shift

if ! git rev-parse --verify --quiet "${base}^{commit}" >/dev/null 2>&1; then
  echo "service-changed: base ref '${base}' not found, running (fail open)"
  exit 0
fi

git diff --quiet "${base}...HEAD" -- "$@" 2>/dev/null
status=$?

if [ "$status" -eq 0 ]; then
  echo "service-changed: unchanged, skipping"
  exit 1
elif [ "$status" -eq 1 ]; then
  echo "service-changed: changed ($*)"
  exit 0
fi
echo "service-changed: git diff failed (status ${status}), running (fail open)"
exit 0
