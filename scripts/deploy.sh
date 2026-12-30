#!/usr/bin/env bash
# Sets up Second Wind on Fly.io Sprites, or updates it. Safe to run again.
#   ORG=personal ACCESS_CODE=... ./scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
FLY="${FLY:-fly}"; ORG="${ORG:-personal}"; KEEPER="${KEEPER:-sw-keeper}"; LAB="${LAB:-sw-lab}"
s() { "$FLY" sprites "$@"; }
s --help >/dev/null 2>&1 || { echo "This needs flyctl 0.5.34 or later. Run: fly version upgrade"; exit 1; }
have() { s info -o "$ORG" -s "$1" >/dev/null 2>&1; }

echo "== Sprites"
have "$KEEPER" || s create -o "$ORG" "$KEEPER" --skip-console --label sw-keeper --idle-timeout 10m
if ! have "$LAB"; then
  s create -o "$ORG" "$LAB" --skip-console --label sw-lab --idle-timeout 5m
  s checkpoint create -o "$ORG" -s "$LAB" --comment blank >/dev/null   # flyctl names the first one v1
fi
